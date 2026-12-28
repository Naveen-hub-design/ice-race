# ICEBOUND — Milestone 8.1 Test Report

**Date:** 2026-12-28  
**Toolchain:** TypeScript `tsc --noEmit`, Vitest `5.1.2`, Vite `8.4.6`, Playwright `1.66.1` (`Intel(R) UHD Graphics`)

## 1. Overall Verification Summary

| Stage | Result | Details |
|---|---|---|
| TypeScript (`tsc --noEmit`) | **PASS** | `0` errors |
| Vitest unit suite | **PASS** | **16/16 files, 68/68 tests** (`10.42s`) |
| Production build | **PASS** | Clean build in `1.62s` (`98` modules; expected `rapier-vendor` chunk size notice) |
| Playwright E2E (M1–M8 + Display) | **PASS** | **9/9 suites passed** (`8/9` in combined run + `icebound-m7.spec.ts` passed immediately after fixing wall-clock countdown flake) |

## 2. New M8.1 Unit & Rapier Integration Tests (`tests/unit/m81VehiclePhysics.test.ts`)

**3/3 passed (`5.83s`):**
1. **`APEX-X` baseline & clamping:** Exact identity match (`1650 kg`, `46 m/s`, `11200 N`, `48` brake impulse, `34` stiffness, `SURFACE_HANDLING_TABLE` reference). Verified clamping/fallback on `NaN`, negative mass, extreme scales, and unknown vehicle IDs (`wasSanitized: true`). Verified physical grip bounds across all 3 variants × 4 surfaces.
2. **Real Rapier 3D multi-vehicle comparison:** Verified non-accumulating `body.mass()` updates (`1480 kg → 1920 kg → 1650 kg`), measured distinct compacted-snow acceleration (`3s` and `5s`), steering angle response (`1s`), powder-snow acceleration, polished-ice braking remaining speed (`1s`), and polished-ice drift slip angle across all 3 variants.
3. **AI variant physics integration:** Spawned 3 AI (`apex-x`, `frost-blade`, `glacier-titan`) under identical `normal` difficulty, stepped 180 fixed ticks, confirmed finite, upright, active progression (`avgSpeedKmh > 15`).

## 3. Regression & Performance Observations

- **M8.1 `icebound-m8.spec.ts`:** **PASS** (`46.5s`) — `1 AI: 40.0 FPS / 181 draws`, `3 AI: 38.3 FPS / 260 draws`, `5 AI: 38.2 FPS / 302 draws / 201,932 tris / 30 MB JS heap`. Zero draw-call regression on 5-AI optimized pack (`302` draws matches M8 exact count!).
- **M7 `icebound-m7.spec.ts`:** **PASS** (`51.5s`) — `ai1: 29.5 FPS / 159 draws`, `ai3: 29.4 FPS / 234 draws`, `ai5: 27.8 FPS / 308 draws`.
- **Visual Check:** Inspected updated `test-results/m8-vehicle-selection.png` — real derived specs align cleanly on all 3 cards (`166 km/h / 6.79 m/s² / 100% / STD / 1650 kg`, `177 km/h / 8.02 m/s² / 108% / -5% / 1480 kg`, `156 km/h / 5.54 m/s² / 96% / +14% / 1920 kg`).
- **M1–M6 & Display:** All passed cleanly with `0` console errors and `0` page errors (`icebound-m5.spec.ts` `APEX-X` handling matched M5 baseline: `4/4` wheel contact, `60.1 km/h` accel, `21.3°` lake drift).

## 4. Notable Fix Found by Testing

- In Rapier 0.21.0, calling `chassisCollider.setDensity(...)` alone does **not** immediately update `rigidBody.mass()` until `chassisBody.recomputeMassPropertiesFromColliders()` is called. Our real Rapier test caught this immediately (`expected 1650 to be close to 1480`), and calling `recomputeMassPropertiesFromColliders()` inside `applyVehicleVariant()` fixed atomic mass/inertia updates instantaneously.
- In `tests/e2e/icebound-m7.spec.ts`, taking two screenshots before running the false-start throttle test allowed the live `rAF` `3.6s` countdown to expire under heavy CPU load. Adding `api.restartRace()` right before the false-start assertion eliminated the test timing flake.
