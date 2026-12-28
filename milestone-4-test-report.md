# ICEBOUND — Extreme Ice Racing
## Milestone 4 (M4): Test & Verification Report

**Date:** 2026-12-27
**Command Suite:** `npm run test:all` (`tsc --noEmit && vitest run && vite build && playwright test`)
**Overall Result:** **PASS** (0 type errors, 38/38 unit tests in `2.68s`, clean production build in `1.23s`, 5/5 Playwright E2E suites in `1.5m`, **0 console errors**, **0 page errors**)

---

## 1. TypeScript Static Analysis (`npm run typecheck`)

- **Command:** `tsc --noEmit`
- **Result:** **PASS** (0 errors, 0 warnings)

---

## 2. Unit Tests (`npm run test` — Vitest v5.1.2)

- **Result:** **11/11 test files passed — 38/38 tests passed** (`2.68s`)

| Test File | Tests | Focus | Status |
| --- | :---: | --- | :---: |
| `tests/unit/m4AtmosphereAndLighting.test.ts` | 3 | Monotonic fog/rays/mist/AO/CSM distance scaling across `LOW`→`ULTRA`, complete atmosphere preset parameters, NaN-safe `GLSL_HEIGHT_FOG` | PASS |
| `tests/unit/displayConfig.test.ts` | 5 | `720p`/`1080p`/`1440p`/`4K`, GPU-aware 4K cap, display vs render separation, 16:9 letterbox/pillarbox | PASS |
| `tests/unit/materialQuality.test.ts` | 4 | Roughness anchors, dielectric `F0`, shader variant scaling, GLSL safety, showcase presets | PASS |
| `tests/unit/alpineWorldAndTrack.test.ts` | 4 | Deterministic terrain, closed-loop spline, LOD geometries, collider bundle | PASS |
| `tests/unit/graphicsProfiles.test.ts` | 5 | Profile ordering, monotonic scaling, RTX 3050 `HIGH` defaults, DPR clamping | PASS |
| `tests/unit/capabilityDetector.test.ts` | 4 | GPU classification & honest masked-GPU handling | PASS |
| `tests/unit/qualityManager.test.ts` | 3 | Warmup guard, hysteresis, dynamic resolution scaling | PASS |
| `tests/unit/performanceMonitor.test.ts` | 3 | FPS, avg/min/max/p99/1% low accuracy | PASS |
| `tests/unit/gameLoop.test.ts` | 1 | Fixed-timestep accumulation & sub-step clamping | PASS |
| `tests/unit/terrainAndNoise.test.ts` | 3 | Seeded noise determinism & M1 terrain | PASS |
| `tests/unit/coreUtilities.test.ts` | 3 | `EventBus`, `DisposableRegistry`, math helpers | PASS |

---

## 3. Production Build (`npm run build` — Vite v8.4.6)

- **Result:** **PASS** (`1.23s`)
- `dist/assets/index-*.js`: `153.78 kB` (`45.49 kB` gzip) — +`15.4 kB` raw (+`4.5 kB` gzip) vs display-enabled M3 build.
- `dist/assets/three-vendor-*.js`: `827.15 kB` (`220.84 kB` gzip) — unchanged.
- `dist/assets/rapier-vendor-*.js`: `4,334.93 kB` (`1,669.80 kB` gzip) — lazy-loaded, unchanged.

---

## 4. Playwright Browser E2E (`npm run test:e2e` — Chrome ANGLE D3D11)

- **Detected GPU:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`recommendedTier: MEDIUM`)
- **Result:** **5/5 passed** (`1.5m` total)
  - `icebound-display.spec.ts` — **PASS** (`20.1s`) — `720p`/`1080p`/`1440p`/`4K`, GPU cap, render scale, 4:3 letterbox
  - `icebound-m1.spec.ts` — **PASS** (`24.0s`) — Zero M1 regressions
  - `icebound-m2.spec.ts` — **PASS** (`13.7s`) — Zero M2 regressions
  - `icebound-m3.spec.ts` — **PASS** (`12.7s`) — Zero M3 regressions
  - `icebound-m4.spec.ts` — **PASS** (`13.4s`) — All 4 profiles, all 3 atmospheres, 4 camera viewpoints, `1080p` & `4K` configs

### Measured M4 Telemetry (Automated Chrome, Intel UHD iGPU)

| Profile / Config | FPS (iGPU) | Triangles | Draw Calls | God Rays | Mist Sheets | Snow Particles | Notes |
| --- | ---: | ---: | ---: | :---: | :---: | :---: | --- |
| `LOW` | `36.5` | `58,674` | `29` | OFF (`0`) | `0` | `320` | Direct output, CSM OFF, planar OFF |
| `MEDIUM` | `31.9` | `256,776` | `97` | `6` taps | `1` | `900` | `2×1024px` CSM, `461px` lake |
| `HIGH` | `28.3` | `274,976` | `87` | `10` taps | `8` (`2` lake + `6` glacier) | `1800` | `3×2048px` CSM, `666px` lake, contact AO ON |
| `ULTRA` | `25.6` | `688,780` | `139` | `16` taps | `9` (`3` lake + `6` glacier) | `3200` | `4×4096px` CSM, `1024px` lake, contact AO ON |
| `1080p` (`HIGH`) | `23.7` | — | — | `10` taps | `8` | `1800` | Internal `1920×1080` |
| `4K` (`HIGH`) | — | — | — | `10` taps | `8` | `1800` | Target `3840×2160` → safely capped to `1920×1080` (`capped=true`) |

### Optimization Measured During M4
- Reducing god-ray taps (`LOW: 0`, `MEDIUM: 8→6`, `HIGH: 14→10`, `ULTRA: 20→16`) and raising the HDR luminance gate (`0.82..2.35 → 1.35..2.85`) raised measured iGPU FPS from `19.6 → 31.9 FPS` (`MEDIUM`), `20.9 → 28.3 FPS` (`HIGH`), and `19.4 → 23.7 FPS` (`1080p HIGH`) with cleaner highlight control.
- *Reminder:* Locked `1080p @ 60 FPS` on the discrete **RTX 3050 6GB Laptop GPU** has **not** yet been measured interactively and is not claimed.

### Verified Safety Checks
- [x] Zero GLSL shader compilation errors
- [x] Zero console errors or uncaught page errors
- [x] M1, M2, M3, and Display/Resolution E2E suites pass with zero regressions
- [x] `1080p` and `4K` display configurations verified cleanly (`4K` safely capped on iGPU)
