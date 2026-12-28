# ICEBOUND — RTX 3050 6GB Thermal Optimization Visual Regression Report

**Date:** 2026-12-28  
**Resolution:** `1920×1200` (`1536×960` CSS × `1.25` DPR), `ULTRA`, `golden-sunset`  
**Automated Regression:** **`12/12` Playwright E2E suites passed** (`3.0 m`, `0` retries, `0` unexpected console/page errors)

---

## 1. Side-by-Side Visual Comparison (`before-clean` vs `after-rtx-h` & `after-clean`)

All five capture pairs were inspected directly at full high resolution:

| Scene | Before Baseline | After Optimization | Findings |
|---|---|---|---|
| **Main Menu** | `thermal-before-clean-menu.png` | `thermal-after-rtx-h-menu.png` & `thermal-after-clean-menu.png` | **Pass — identical.** Distant golden-lit mountain silhouettes, `outerTerrainMaterial` horizon skirt, sastrugi ridges, pine trees, contact shadows, headlights, and bloom match baseline seamlessly with zero banding or fog seam. |
| **Garage** | `thermal-before-clean-garage.png` | `thermal-after-rtx-h-garage.png` | **Pass — identical.** Vehicle paint/livery, customization UI, rim & headlight glow, warm shadows, and track corridor surface match baseline. |
| **Heavy Snow Racing (5 AI)** | `thermal-before-clean-ai5-heavy.png` | `thermal-after-rtx-h-ai5-heavy.png` | **Pass — identical.** Wheel snow spray, persistent tire tracks, AI vehicle shadows, glacier subsurface translucency, mountain depth haze, and heavy snowfall match baseline. No artifacts from branch-gated terrain normals or `alpMedUv` matching. |
| **Blizzard Nitro + Drift (5 AI)** | `thermal-before-clean-blizzard-nitro.png` | `thermal-after-rtx-h-blizzard-nitro.png` | **Pass — identical.** Planar frozen lake reflections of mountains/pines/beacons, ice crack parallax depth, blizzard visibility haze, and vehicle lighting match baseline. |
| **Frozen Lake Reflection** | `thermal-before-clean-lake.png` | `thermal-after-rtx-h-lake.png` | **Pass — identical.** Multi-depth Voronoi cracks, sharp reflected peaks & shoreline trees, sunset sun glare, and ridge track beacons show zero regression from distance-capped parallax (`≤ 4` steps) or 3-tier reflection cadence. |

*(Artifacts saved in conversation scratch directory `C:/Users/Acer/.gemini/antigravity/brain/f586e9bd-449e-4f16-b537-20739df8ff35/scratch/`.)*

---

## 2. Shader Correctness & Regression Checks

- **Domain-matched Layer 2 snow normals:** Fixed the mid-investigation mismatch where `dC = alpMedium` used an offset domain while `ib_snowDeformMed` did not. Both now evaluate `alpMedUv = vAlpWorldPos.xz * 0.052 + vec2(alpMacro * 0.7, -alpMacro * 0.5)` with `2` octaves, eliminating slope bias with zero extra center tap.
- **No black pixels, NaN artifacts, or shader compile warnings** across `LOW / MEDIUM / HIGH / ULTRA` and `Golden Sunset / Crisp Sunrise / Polar Twilight`.
- **Full 12-suite Playwright E2E regression (`npx playwright test --reporter=list`, single run, `Intel(R) UHD Graphics`):**
  - `icebound-display.spec.ts` — PASS (`8.9 s`)
  - `icebound-m1.spec.ts` — PASS (`24.0 s`)
  - `icebound-m10.spec.ts` — PASS (`38.5 s`)
  - `icebound-m2.spec.ts` — PASS (`11.5 s`)
  - `icebound-m3.spec.ts` — PASS (`11.7 s`)
  - `icebound-m4.spec.ts` — PASS (`12.9 s`)
  - `icebound-m5.spec.ts` — PASS (`13.9 s`)
  - `icebound-m6.spec.ts` — PASS (`9.6 s`)
  - `icebound-m7.spec.ts` — PASS (`10.8 s`)
  - `icebound-m8.spec.ts` — PASS (`16.9 s`)
  - `icebound-m9.spec.ts` — PASS (`10.2 s`)
  - `icebound-recovery.spec.ts` — PASS (`5.9 s`, `upY: 1.0`, `clearance: 0.57 → 0.55 m`, `contacts: [true, true, true, true]`)

**Verdict:** Visual identity of `ULTRA` is fully preserved with **zero regressions**.
