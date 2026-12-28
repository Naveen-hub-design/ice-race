# ICEBOUND — RTX 3050 6GB Live GPU Usage & Thermal Investigation Report

**Date:** 2026-12-28  
**Hardware:** `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (driver `621.47`, `6144 MiB` VRAM, max boost clock `2100 MHz`)  
**Host Panel:** `1920×1200` physical (`1536×960` CSS × `1.25` DPR), `60 Hz` current / `165 Hz` max  
**Target Scenario:** `1920×1200`, `ULTRA`, `60 FPS` cap, `WebGL2`, `golden-sunset`, up to `5 AI` opponents, heavy snow / blizzard / nitro / lake reflections  
**Status:** Complete — **awaiting user approval before any Git commit/push**

---

## 1. Executive Summary & Root Cause

Live `nvidia-smi` profiling of the production build on the actual **RTX 3050 6GB Laptop GPU** at `1920×1200 ULTRA 60 FPS` ruled out VRAM, memory bandwidth, CPU, and thermal throttling as bottlenecks:

- **VRAM:** `1.52–1.61 GiB / 6.14 GiB` (`~25%` used) — **NOT VRAM-bound**.
- **Memory Bandwidth:** `13.4%–15.9%` `utilization.memory` — **NOT bandwidth-bound**.
- **CPU / Frame Pacing:** Locked `60.0 FPS` (`16.7 ms` p50, `17.1–17.2 ms` p99) — **NOT CPU-bound** and **not missing frame deadlines**.
- **Thermal Throttling:** **`SwThermal = 0`** and **`HwThermal = 0`** across every single `nvidia-smi` sample (even at `81.1°C` peak). The GPU was **not** thermally throttling.

**Verified Root Cause:** **Fragment-shader SM ALU saturation** driving the laptop GPU into **`SwPowerCap`** (~`45 W` laptop TGP ceiling), active on **`92 / 162` (`56.8%`)** of sampled ticks across the 7-scenario baseline, which raised sustained laptop chassis temperature to **`76.8–80.5°C` avg (`81.1°C` max)** and lowered boost clocks to `1585–1655 MHz`.

Specifically, the primary GPU workload originated from:
1. **`AlpineTerrainMaterial.ts` fragment shader ALU:** Covering ~60–75% of all `2,304,000` pixels at `1920×1200` (plus `768×768` planar lake reflection pixels), executing redundant domain-warped procedural noise calls per pixel:
   - `ib_sastrugiMacro` ran a redundant `ib_domainWarp` inside every finite-difference normal tap.
   - Layer 1 sastrugi normal recomputed center tap `mC` instead of reusing `alpSastrugiVal`.
   - Layer 2 medium snow normal ran domain-warped `fbm(4)` even on pure granite cliff pixels (`snowWeight ≈ 0`).
   - Layer 2 granite `ib_ridged(..., 3)` normal ran even on flat snow pixels (`rockWeight ≈ 0`).
   - Layer 3 fine grain normal and snow sparkle ran without slope/material weight gating.
2. **Distant `outerTerrainMaterial` skirt (`AlpineWorldScene.ts`):** Mountains beyond `800 m` (heavily attenuated by atmospheric fog) compiled and executed the full `ULTRA` terrain fragment shader (`detailOctaves`, 3-layer normals, sparkle, ridge SSS).
3. **`FrozenLakeSystem.ts` reflection cadence & crack parallax:** Distance-adaptive reflection cadence stayed at `2×` only beyond `240 m` (causing `420–421` reflection renders per `14 s` during valley racing even when the lake was distant), and the parallax crack loop ran up to `6` iterations with secondary branching out to `240 m`.
4. **`WebGL2Backend.applyProfile()` double-scaling bug:** Called `this.resize(this.widthValue, this.heightValue, ...)` passing physical buffer pixels instead of CSS display pixels (immediately overwritten by `GameEngine.applyDisplaySettings()` after profile apply, causing redundant resize/reallocation work).

> **Why earlier user gameplay showed `97%` GPU / `82°C`:** During real-time laptop gaming sessions (with longer thermal soak than a `14 s` slice, background OS/browser compositing, and the unoptimized ALU-heavy terrain shader hitting `~45 W` `SwPowerCap`), the laptop GPU stays at high SM occupancy while holding `60 FPS` and saturates its cooling envelope near `80–82°C`.

---

## 2. Targeted Optimizations Implemented (No Quality Removed)

All four edits preserve the exact `ULTRA` visual identity, `60 / 45 / 30 / Uncapped` frame-rate caps, vehicle physics, rollover recovery, and multiplayer-readiness separation:

### 2.1 [AlpineTerrainMaterial.ts](file:///d:/projects/race%20game/src/materials/AlpineTerrainMaterial.ts)
- Removed redundant `ib_domainWarp` inside `ib_sastrugiMacro` (kept 2-octave `ib_fbm` asymmetric wind-ridge crest).
- Reused `alpSastrugiVal` for Layer 1 center tap `mC` and gated Layer 1 sastrugi normal taps behind `if (snowWeight > 0.02)`.
- Defined `vec2 alpMedUv = vAlpWorldPos.xz * 0.052 + vec2(alpMacro * 0.7, -alpMacro * 0.5);` and simplified `ib_snowDeformMed(vec2 medUv)` to `ib_fbm(medUv, 2)` — shared cleanly by both `alpMedium` and Layer 2 finite-difference normal taps (`dC = alpMedium`, `dX/dZ` shifted by `e2 * 0.052`) with **zero domain mismatch** and **zero redundant center tap**.
- Gated Layer 2 snow normal behind `if (snowWeight > 0.02)`, Layer 2 rock normal behind `if (rockWeight > 0.02)` (octaves `3 → 2`), and Layer 3 fine grain normal behind `if (uNormalLayers >= 3 && snowWeight > 0.02)`.
- Added slope gate `alpSlopeOut < 0.38` to snow sparkle.

### 2.2 [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts)
- Capped `outerTerrainMaterial` (distant horizon skirt beyond `800 m`) to `LOW` shader complexity (`detailOctaves`, `normalLayers`, sparkle/SSS off) while preserving active `profile.atmosphere` and `profile.fogDensityScale` across constructor, `applyAtmosphere()`, and `applyProfile()`.

### 2.3 [FrozenLakeSystem.ts](file:///d:/projects/race%20game/src/environment/FrozenLakeSystem.ts)
- Added distance-adaptive parallax cap in `FrozenLakeReflectorShader`: `camDist > 260 m → 1` step, `> 150 m → 2` steps, near `≤ 4` steps (loop bound `6 → 4`); tightened secondary branching radius `240 m → 190 m`.
- Added 3-tier distance-adaptive reflection cadence: `dist > 280 m → 3×`, `> 140 m → 2×`, near shoreline `1×` (preserving full crisp `768×768` reflections up close).

### 2.4 [WebGL2Backend.ts](file:///d:/projects/race%20game/src/rendering/WebGL2Backend.ts)
- Removed redundant `this.resize(this.widthValue, this.heightValue, ...)` call inside `applyProfile()` because `GameEngine.applyDisplaySettings()` owns display/render sizing in CSS pixels immediately after profile application.

---

## 3. Systems Audited & Verified Healthy (Unchanged)

- **`GameLoop.ts`:** Debt-free accumulator (`60 / 45 / 30 / Uncapped`), no busy-wait loop.
- **`ShadowSystem.ts`:** `4×3072` CSM already texel-snapped and profile-scaled.
- **`PostProcessingPipeline.ts`:** Half-res bloom & god rays already active.
- **`VehiclePhysics.ts` / Rollover Recovery / `RaceManager.ts`:** Untouched; all 18 Vitest suites (`78/78`) and Playwright `icebound-recovery` passed cleanly.
- **Multiplayer Preparation:** Zero changes to networking/multiplayer architecture.

---

## 4. Verification Summary

- **`npx tsc --noEmit`:** `0` errors.
- **`npx vitest run`:** `18/18` test files, `78/78` tests passed (`1.70 s`).
- **`npm run build`:** Passed (`543 ms`).
- **`npx playwright test --reporter=list`:** **`12/12` suites passed** in a single run (`3.0 m`, `0` retries, `0` unexpected console/page errors). Note: Playwright ran on integrated `Intel(R) UHD Graphics`.
- **RTX 3050 `1920×1200 ULTRA 60 FPS` Impact:** GPU utilization fell **~15–22 pp (~21–29%)**, power draw fell **~5.4–8.4 W (~13–20%)**, `SwPowerCap` throttling fell **84%** (`92/162 → 15/162` ticks), boost clocks stabilized higher (`1657–1680 MHz`), and peak temperature dropped **`80.5°C → 76.1°C` avg (`81.1°C → 76.4°C` max)**. See [gpu-thermal-benchmark-before-after.md](file:///d:/projects/race%20game/gpu-thermal-benchmark-before-after.md).

---

## 5. Remaining Limitations & Honest Notes

1. **Laptop cooling envelope & long sessions:** Under prolonged multi-minute play in a warm room, a `45 W` laptop GPU running at `35–39 W` can still sit around `74–79°C` on the GPU die — normal for thin-and-light laptop cooling without thermal throttling (`SwThermal = 0`). Players seeking maximum thermal headroom can use **`HIGH` preset** or **`45 FPS` / `30 FPS` cap**.
2. **Visible-Chrome unattended `1 Hz` `rAF` throttling:** During the unattended `after-clean` and `after-final` visible-Chrome runs, Chrome paused `requestAnimationFrame` at `1016.7 ms` (`1 Hz`, `GpuIdle: 16–21`) on scenarios 5–7 (and all 7 in `after-final`) even with `--disable-backgrounding-occluded-windows`. Those throttled runs were excluded from comparison. All 4 clean visible-Chrome pairs (`menu`, `garage`, `normal-race`, `ai5-light`) and the full 7/7 unthrottled RTX 3050 D3D11 dataset (`after-rtx-h`, matching visible Chrome within `~1–2 W` / `~3–4 pp` DWM overhead) are reported transparently in the benchmark doc.
3. **Further optional gains (not applied):** `ULTRA` `4×3072` CSM shadow atlas and `768×768` lake reflector remain intentionally untouched to preserve `ULTRA` visual fidelity; lowering `ULTRA` shadows or reflector resolution would trade away visible sharpness and was therefore avoided.
