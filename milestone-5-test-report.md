# ICEBOUND — Milestone 5 Test Report
## Verification Results (TypeScript, Vitest, Production Build, Playwright E2E)

**Date:** 2026-12-27  
**Environment:** Windows 11, Node `v24.14.0`, Playwright Chrome (`ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` — integrated GPU).  
**Important Hardware Note:** Primary reference target is `1920×1080 @ 60 FPS` on `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (16 GB RAM). Automated headless Chrome selected the integrated `Intel(R) UHD Graphics` adapter; discrete RTX 3050 6 GB benchmarking remains pending and no 60 FPS claim is made on that hardware.

---

## 1. Automated Verification Summary

| Suite / Gate | Command | Result | Duration |
|---|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) | — |
| Vitest unit tests (incl. live Rapier WASM) | `npm run test` | **PASS** (12/12 files, 45/45 tests) | `1.08s` |
| Production build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** (82 modules; `rapier-vendor` chunk advisory expected) | `387ms` (`1.01s` after side-window tweak) |
| Playwright E2E (all 6 suites) | `npm run test:e2e` | **PASS** (6/6 passed, 0 console/page errors) | `1.9m` |
| Post-polish M5 re-verification (side window offset) | `tsc --noEmit` + `vite build` + `icebound-m5.spec.ts` | **PASS** (1/1 passed, 0 console/page errors) | `49.3s` |

### Build Bundle Sizes (Final Run)
- `dist/index.html`: `1.03 kB` (`0.58 kB` gzip)
- `dist/assets/index-*.css`: `10.88 kB` (`2.67 kB` gzip)
- `dist/assets/index-*.js`: `199.84 kB` (`59.68 kB` gzip)
- `dist/assets/three-vendor-*.js`: `852.84 kB` (`228.75 kB` gzip)
- `dist/assets/rapier-vendor-*.js`: `4,334.93 kB` (`1,669.80 kB` gzip) — expected WASM payload chunk warning
- `dist/assets/basis_transcoder-*.wasm`: `527.33 kB` (`248.94 kB` gzip)

---

## 2. M5 Unit & Rapier 3D Physics Suite (`tests/unit/vehiclePhysicsAndSurfaces.test.ts`)

All **7/7 tests passed** in `510ms` against live `@dimforge/rapier3d-compat` WASM + `AlpineTerrain` + `TrackSpline` + `buildWorldColliderBundle`:

1. `SurfaceClassifier` classifies `compacted-snow`, `polished-ice`, and `powder-snow` consistently with ordered grip (`compacted-snow > powder-snow > rough-ice > polished-ice`).
2. `LapTracker` rejects premature start/finish crossing, tracks sequential checkpoints (`0 → 1 → 2 → 3 → 0`), completes timed laps, and updates `bestLapSeconds`.
3. `InputController` safely clamps synthetic override inputs (`throttle`, `brake`, `steer`, `handbrake`).
4. **Spawn & Suspension:** Truck spawns cleanly on the start deck with all 4 wheels in contact (`[true, true, true, true]`), surface `compacted-snow`, positive gravity-compressed suspension travel on all 4 corners, and finite physics state.
5. **Controls & Drivetrain:** Accelerates forward (`> 10 m/s`), shifts RPM (`> 1,800 RPM`), steers left with positive angle and chassis yaw rotation, brakes smoothly, resets cleanly to start line, and reverses (`< -2 m/s`, `gear === -1`, `reversing === true`).
6. **Ice vs Snow Handling & Drift:** Identical 2.5s full-throttle launch yields lower speed on `polished-ice` (`9.72 m/s` measured during tuning) than `compacted-snow` (`14.30 m/s`), and handbrake turn on `polished-ice` produces high slip angle (`22.2°`), lateral velocity (`-3.15 m/s`), `45.6°` yaw sweep, and active drift state with all 4 wheels grounded.
7. **Boundary Collision Stability:** Sideways full-throttle impact into the track barrier remains finite and contained inside the track corridor.

---

## 3. Playwright E2E Results (All 6 Suites — Integrated Intel UHD Graphics)

### Full `npm run test:all` Run Telemetry

| Suite | Key Verified Metrics | Result |
|---|---|---|
| `icebound-display.spec.ts` | `1280×720 disp / 1920×1080 render`; 60% scale → `1152×648 render`; 4K → `1920×1080 render (cap=true)`; 4:3 letterbox `960×540` inside `960×720` | **PASS** (`14.2s`) |
| `icebound-m1.spec.ts` | WebGL2 backend, half-float HDR pipeline, `LOW` `64,216` tris vs `ULTRA` `699,802` tris, atmosphere switch, resize `960×540` | **PASS** (`27.4s`) |
| `icebound-m2.spec.ts` | `1022m` track, `280` boundaries, `148` obstacles, `9,409` heightfield samples; `LOW` `37.0 FPS` / `MEDIUM` `37.2 FPS` / `HIGH` `24.0 FPS` / `ULTRA` `29.9 FPS` | **PASS** (`15.9s`) |
| `icebound-m3.spec.ts` | Shader variants `0 / 3 / 6` parallax steps, branching cracks, 15 lake renders; `LOW` `16.5 FPS` / `MEDIUM` `17.8 FPS` / `HIGH` `18.0 FPS` *(run-to-run iGPU variance)* | **PASS** (`22.4s`) |
| `icebound-m4.spec.ts` | God-ray taps `0 / 6 / 10 / 16`, mist sheets `0 / 1 / 8 / 9`, snow `1800 / 3200`; `LOW` `36.7` / `MEDIUM` `37.5` / `HIGH` `31.8` / `ULTRA` `27.6 FPS`; 1080p `24.9 FPS`; 4K capped `1920×1080` | **PASS** (`15.6s`) |
| `icebound-m5.spec.ts` | `startContacts: [true,true,true,true]`, `startSurface: compacted-snow`, `debugOverlapGapPx: 41`, `accelSpeedKmh: 59.3` (G3, `1957 RPM`), `steeredDeg: 16.6`, `reverseSpeedMps: -4.61` (G `-1` latched), lake drift `23.3 km/h` / `21°` slip / `0.36` latSlip / `isDrifting: true`, `33.5 FPS` (`162,382 tris`, `297 draws` on `MEDIUM`) | **PASS** (`14.5s`) |

### Post-Polish `icebound-m5.spec.ts` Run (Side Window Offset Fix)
- **Result:** **PASS** (`44.0s` test, `49.3s` total), 0 console/page errors.
- Telemetry: `accelSpeedKmh: 59.7` (G3, `2019 RPM`), `steeredDeg: 19.4`, `reverseSpeedMps: -4.65`, `lakeDrift: { surface: "polished-ice", speedKmh: 22.1, slipAngleDeg: 21.3, latSlip: 0.36, isDrifting: true }`, `debugOverlapGapPx: 41`, `highFps: 17.3` (note: snapshot field name is `highFps` in test log even though auto-governor selected `MEDIUM` on integrated GPU; `162,382 tris`, `297 draws`).

---

## 4. Defects Discovered & Fixed During Verification

1. **TS2322 literal inference (`lastRpm`):** Widened field annotation to `number` in `VehiclePhysics.ts`.
2. **Accumulated Rapier drag forces:** Added `body.resetForces(true)` and `body.resetTorques(true)` each fixed tick and in `teleport()`.
3. **Heightfield bridge & inverted `trackDeck` winding:** Bumped `colliderGridResolution` to `96`, sank heightfield vertices near the track spline, and flipped `trackDeck` indices to CCW `+UP`.
4. **Unrealistic handbrake impulse & missing surface traction cap:** Lowered `maxBrakeImpulse`/`handbrakeRearImpulse` (`185/340 → 48/52`), scaled engine/brake delivery by surface traction, and layered controllable yaw/slip drift torque.
5. **Reverse gear unlatching while coasting backward:** Updated gear selection condition to `this.isReversing || forwardSpeed < -0.5`.
6. **UI overlap risk at `1280×720`:** Reduced `.debug-dock` `max-height` to `calc(100vh - 196px)` (`41px` clear gap above speedometer).
7. **Occluded side windows on `APEX-X`:** Shifted side glass boxes outward from `±0.88` to `±0.958` flush with the beveled cab flank.

---

## 5. Known Test Gaps

- Manual discrete-GPU playthrough and `1920×1080 @ 60 FPS` profiling on the `RTX 3050 6GB Laptop GPU` has not been executed in this automated environment.
- Full end-to-end automated lap traversal (driving all `1022m` sequentially via steering AI) was not run in Playwright; lap progression logic is verified in unit tests (`LapTracker`), while real driving, cornering, braking, reversing, drifting, reset, camera switching, headlights, physics wireframe, and pause are verified interactively in Chrome.
