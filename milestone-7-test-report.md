# ICEBOUND — Milestone 7 Test Report
## Verification Results (TypeScript, Vitest, Production Build, Playwright E2E)

**Date:** 2026-12-27  
**Environment:** Windows 11, Node `v24.14.0`, Playwright Chrome (`ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` — integrated GPU).  
**RTX 3050 6GB Benchmark Status:** **Pending** — automated headless Chrome selected `Intel(R) UHD Graphics`; no `1920×1080 @ 60 FPS` discrete-GPU claim is made.

---

## 1. Automated Verification Summary

| Gate | Command | Result | Duration |
|---|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) | `13s` |
| Full Vitest suite (M1–M7) | `npm run test` | **PASS** (`14/14` files, `58/58` tests) | `9.66s` |
| Production build | `vite build` | **PASS** (`93` modules; `rapier-vendor` chunk advisory expected) | `451ms` (`1.29s` full) |
| M1–M6 + Display E2E regressions | `playwright test` | **PASS** (`7/7` suites, `0` console/page errors) | `3.8m` (full run) |
| Final M7 E2E suite (after countdown lock fix) | `npx playwright test tests/e2e/icebound-m7.spec.ts` | **PASS** (`1/1`, `0` console/page errors) | `54.0s` |

### Production Build Bundle Sizes (Final Run)
- `dist/index.html`: `1.03 kB` (`0.58 kB` gzip)
- `dist/assets/index-DM5upUgR.css`: `15.20 kB` (`3.47 kB` gzip)
- `dist/assets/index-B43iyqzy.js`: `274.94 kB` (`80.43 kB` gzip)
- `dist/assets/three-vendor-D5bznKX_.js`: `852.86 kB` (`228.76 kB` gzip)
- `dist/assets/rapier-vendor-DH4QVnkA.js`: `4,334.93 kB` (`1,669.80 kB` gzip)
- `dist/assets/basis_transcoder-VXdx5NbI.wasm`: `527.33 kB` (`248.94 kB` gzip)

---

## 2. M7 Unit & Rapier Integration Suite (`tests/unit/m7RaceAndAi.test.ts` — 7/7 PASS, `4.34s`)

1. `RaceManager` valid/invalid transitions, double-start prevention, countdown `3 → 2 → 1 → GO!` cues, false-start control locking, race timer start on `GO!`, pause/resume, and restart.
2. Progress-based ranking by `(lapsCompleted, checkpointsPassed, splineProgress)` (verified player ahead on laps beats AI closer to line on wrapped progress), finish detection, real results snapshot, and `FINISHED → RESULTS` delay.
3. `LapTracker` sustained wrong-way detection (`dot < -0.45`), recovery clearing, and sequential anti-checkpoint-skip protection.
4. `AIDifficulty` monotonic scaling across `easy < normal < hard` (speed, braking anticipation, overtake aggression, recovery delay).
5. `AIRacingLine` curvature/surface-grip speed modulation and staggered 6-slot starting grid spacing (`> 4.5m` clearance).
6. `AIDriver` overtaking lane shift around slower vehicle ahead + stuck-recovery reverse trigger.
7. Live Rapier 3D `AIRacingManager` spawning **1, 3, and 5 opponents** with collision bodies, driving forward (`avgSpeedKmh > 20`) and advancing spline progress from their actual grid slots.

---

## 3. Playwright E2E Telemetry (`Intel(R) UHD Graphics`)

### M1–M6 + Display Regression Results
| Suite | Key Verified Metrics | Result |
|---|---|---|
| `icebound-display.spec.ts` | `1280×720 disp / 1920×1080 render`; 60% → `1152×648`; 4K capped `1920×1080`; 4:3 letterbox `960×540` | **PASS** (`21.6s`) |
| `icebound-m1.spec.ts` | WebGL2 half-float HDR, `LOW` `68,068` tris vs `ULTRA` `707,558` tris | **PASS** (`28.8s`) |
| `icebound-m2.spec.ts` | `LOW` `28.1` / `MEDIUM` `29.7` / `HIGH` `29.2` / `ULTRA` `28.4 FPS` (`1022m` track) | **PASS** (`14.7s`) |
| `icebound-m3.spec.ts` | `0 / 3 / 6` parallax steps, branching cracks; `LOW` `23.8` / `MEDIUM` `19.8` / `HIGH` `19.5 FPS` | **PASS** (`13.7s`) |
| `icebound-m4.spec.ts` | God rays `0 / 6 / 10 / 16`, mist `0 / 1 / 8 / 9`, snow `1800 / 3200`; `1080p` `20.4 FPS` | **PASS** (`14.7s`) |
| `icebound-m5.spec.ts` | `accelSpeedKmh: 62.1`, `reverseSpeedMps: -4.61`, `lakeDrift: 21° / true`, `debugOverlapGapPx: 53` | **PASS** (`14.6s`) |
| `icebound-m6.spec.ts` | `sprayActiveParticles: 52 / 780`, `tireTrackSegments: 100` (`345 KB`), `lakeDrift: 20.5° / 0.50`, `resetParticles: 0`, `resetTracks: 0` | **PASS** (`11.0s`) |

### M7 Performance by AI Opponent Count (`MEDIUM` auto-tier, `1280×720`)
| AI Opponents | Total Racers | Measured FPS (iGPU) | Triangles | Draw Calls |
|---|---|---|---|---|
| `0 AI` (Time Trial / M6) | `1` | `22.2–31.4 FPS` | `166,522` | `307` |
| `1 AI` | `2` | **`27.6 FPS`** | `174,684` | `545` |
| `3 AI` | `4` | **`26.1 FPS`** | `191,508` | `1,021` |
| `5 AI` | `6` | **`26.0 FPS`** | `208,332` | `1,497` |

### M7 Race Flow Verification
- `gridRacers`: `4` (`P1–P3` AI staggered ahead, player `P4/4`)
- `racingAiAvgKmh`: `41.3 km/h` shortly after `GO!` launch
- `timeTrialAiCount`: `0`
- `resultsPos`: `1`, `resultsTimeSec`: `1.3` *(synthetic sequential checkpoint traversal via `getCheckpoints()` inside E2E test to validate `1→2→3→0` checkpoint rules + `FINISHED → RESULTS` screen without waiting ~90s of real-time lap driving)*.
- `Restart Race` and `Race Menu` transitions verified cleanly via real DOM button clicks.

---

## 4. Defects Caught & Fixed During M7 Verification

1. **Node `document` crash in `RallyTruckModel.ts`:** Guarded `createChassisAoTexture()` with a `1×1` `DataTexture` fallback when `document` is undefined so `AIRacingManager` runs cleanly in Vitest.
2. **Pre-race AI `progress` initialized to `0`:** Called `lapTracker.update(slot.x, slot.z, 0, false)` inside `spawnOpponents()` so pre-race spline `t` reflects the true grid slot.
3. **Unclickable `RACE` HUD button:** `.lap-card` lacked `pointer-events: auto;` under `.ui-root { pointer-events: none; }`, causing `<canvas>` to intercept clicks. Fixed in `src/ui/styles.css`.
4. **Reverse gear during `COUNTDOWN` lock:** Passing `brake: 1` while locked at `0 km/h` engaged reverse gear (`15.7 km/h` backward during `3-2-1`!). Changed locked input to `{ throttle: 0, brake: 0, steer: 0, handbrake: true, nitroRequested: false }`.
