# ICEBOUND — Milestone 6 Test Report
## Automated Verification Results (TypeScript, Vitest, Build, Playwright E2E)

**Date:** 2026-12-27  
**Environment:** Windows 11, Node `v24.14.0`, Playwright Chrome (`ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` — integrated GPU).  
**RTX 3050 6GB Benchmark Status:** **Pending** — automated headless Chrome selected the integrated `Intel(R) UHD Graphics` adapter. No `1920×1080 @ 60 FPS` claim is made for the discrete GPU.

---

## 1. Test Suite Summary

| Gate | Command | Result | Duration |
|---|---|---|---|
| TypeScript validation | `npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) | — |
| Full Vitest suite (M1–M6) | `npm run test` | **PASS** (`13/13` files, `51/51` tests) | `1.27s` |
| Production build | `vite build` | **PASS** (`86` modules; `rapier-vendor` chunk advisory expected) | `461ms` |
| Full Playwright E2E (M1–M6 + Display) | `npm run test:e2e` | **PASS** (`7/7` suites, `0` console/page errors) | `2.2m` |
| Post-polish M5 + M6 re-verification | `tsc` + `vitest` + `vite build` + `icebound-m5` + `icebound-m6` | **PASS** (`2/2` E2E, `0` console/page errors) | `37.0s` |

### Final Production Build Sizes
- `dist/index.html`: `1.03 kB` (`0.58 kB` gzip)
- `dist/assets/index-Dm3_FyLG.css`: `11.54 kB` (`2.82 kB` gzip)
- `dist/assets/index-C4drdlq8.js`: `235.82 kB` (`69.49 kB` gzip)
- `dist/assets/three-vendor-BihV0EzT.js`: `852.85 kB` (`228.76 kB` gzip)
- `dist/assets/rapier-vendor-DH4QVnkA.js`: `4,334.93 kB` (`1,669.80 kB` gzip)
- `dist/assets/basis_transcoder-VXdx5NbI.wasm`: `527.33 kB` (`248.94 kB` gzip)

---

## 2. M6 Unit Tests (`tests/unit/m6VfxAndNitro.test.ts` — 6/6 PASS, `419ms`)

1. **`NitroSystem` state machine:** Activates on forward request, fires `ignited` burst strictly once, drains smoothly to `0`, blocks empty-meter reactivation (`canActivate: false`), enforces `rechargeDelaySec`, recharges smoothly afterward, disallows activation in reverse, and resets cleanly.
2. **Real Rapier 3D nitro boost force:** Identical 2s launch on `compacted-snow` yields `> +2.5 m/s` higher forward speed with nitro active while remaining safely capped below `maxBoostSpeedMps` (`56 m/s`), keeps `driftIntensity ≈ 0` on straight launch, and restores full meter on `resetToStart()`.
3. **Surface specs & quality budgets:** Confirms `powder-snow` emits denser/larger puffs than `compacted-snow`/`polished-ice`, `polished-ice` carries higher sparkle chance, and pool sizes scale monotonically `LOW < MEDIUM < HIGH < ULTRA`.
4. **Wheel-contact gating, pooling, expiry & reset:** Airborne wheels emit **`0`** particles; grounded driving stays strictly bounded within `pooledParticles`; lifetimes expire cleanly back to `0`; drift+nitro emit heavily then instantaneously clear to `0` on `reset()`.
5. **Tire-track ring buffer memory & wrap-around:** Exceeding `64 segs/wheel` wraps strictly at `256` active segments with **constant `memoryBytes`**; teleport discontinuity (`> 4.2m`) does not corrupt or allocate extra memory; `clear()` resets active segments to `0`.
6. **Audio mute compatibility:** `VehicleAudioSystem.update()` with high RPM, ice skid, collision impulse, and nitro ignition safely no-ops without throwing while muted.

---

## 3. Playwright E2E Measurements (`Intel(R) UHD Graphics`)

### Full 7-Suite Run (`npm run test:all`)
| Suite | Measured Telemetry | Result |
|---|---|---|
| `icebound-display.spec.ts` | `1280×720 disp / 1920×1080 render`; 60% → `1152×648`; 4K capped `1920×1080`; 4:3 letterbox `960×540` | **PASS** (`18.4s`) |
| `icebound-m1.spec.ts` | WebGL2 half-float HDR, `LOW` `68,056` tris vs `ULTRA` `707,546` tris | **PASS** (`34.3s`) |
| `icebound-m2.spec.ts` | `LOW` `29.0 FPS` / `MEDIUM` `30.5 FPS` / `HIGH` `21.3 FPS` / `ULTRA` `27.1 FPS` (`1022m` track) | **PASS** (`17.6s`) |
| `icebound-m3.spec.ts` | `0 / 3 / 6` parallax steps, branching cracks; `LOW` `26.0` / `MEDIUM` `21.8` / `HIGH` `20.3 FPS` | **PASS** (`15.2s`) |
| `icebound-m4.spec.ts` | God rays `0 / 6 / 10 / 16`, mist `0 / 1 / 8 / 9`, snow `1800 / 3200`; `1080p` `20.4 FPS` | **PASS** (`14.9s`) |
| `icebound-m5.spec.ts` | `accelSpeedKmh: 59.7`, `reverseSpeedMps: -4.62` (`R`), `lakeDrift: 21.1°`, `debugOverlapGapPx: 53` | **PASS** (`16.5s`) |
| `icebound-m6.spec.ts` | `sprayActiveParticles: 41 / 780`, `tireTrackSegments: 104` (`345 KB`), `nitroAmountAfterBurn: 73.4`, `resetParticles: 0`, `resetTracks: 0`, `debugOverlapGapPx: 53` | **PASS** (`10.4s`) |

### Post-Polish Final M5 + M6 Run
- **`icebound-m5.spec.ts`:** **PASS** (`24.0s`) — `accelSpeedKmh: 60.2` (G3, `2133 RPM`), `steeredDeg: 16.6`, `reverseSpeedMps: -4.64`, `lakeDrift: 21.2° / isDrifting: true`, `debugOverlapGapPx: 53`, `26.4 FPS` (`166,254 tris`, `303 draws` on `MEDIUM`).
- **`icebound-m6.spec.ts`:** **PASS** (`10.2s`) — `tier: MEDIUM`, `sprayActiveParticles: 53 / 780`, `tireTrackSegments: 88` (`345 KB`), `nitroAmountAfterBurn: 73.4`, `nitroSpeedKmh: 51.9`, `powderSurface: powder-snow`, `lakeDrift: { surface: polished-ice, slipAngleDeg: 19.6, driftIntensity: 0.45 }`, `resetParticles: 0`, `resetTracks: 0`, `debugOverlapGapPx: 53`, **`31.4 FPS`** (`166,522 tris`, `307 draws`).
- Note: Full M6 runtime overhead relative to M5 on `MEDIUM` is only **`+268` triangles** and **`+4` draw calls** (`166,254 → 166,522 tris`, `303 → 307 draws`)!

---

## 4. Issues Caught & Fixed During M6 Verification

1. **`noUncheckedIndexedAccess` strict TS errors:** Narrowed 4-tuple indices in `TireTrackSystem.ts` and `VehicleVfxManager.ts` and removed unused `scratchUp`.
2. **Test timing bug in `NitroSystem` test:** Loop of `60×0.1s` drained nitro at `3.6s` and accidentally let `rechargeDelay` expire before checking delayed state; tightened drain loop to `36×0.1s`.
3. **Node unit test `document` absence:** Supplied a lightweight `Group`-backed `RallyTruckModel` stub in `m6VfxAndNitro.test.ts` so `VehicleVfxManager` tests cleanly in Node without DOM.
4. **Tailgate/snow nitro washout:** Tamed `exhaustLight.intensity` (`16+22 → 7.5+8.0`, distance `9.5m`) and flame shader brightness (`0.95 + 0.42 * intensity`).
5. **Discrete spray circles on compacted snow:** Softened particle radial falloff (`smoothstep(0.5, 0.02, d)`) and widened/softened compacted-snow puffs (`opacity: 0.32`).
6. **Moderate lake slide `driftIntensity: 0`:** Lowered `drift.minLateralSpeedMps` (`2.2 → 1.75`) so `~19.6°` icy slides engage `driftIntensity: 0.45` and HUD `DRIFT` reliably.
7. **Scrolled debug screenshot:** Scrolled `VFX & Nitro` into view before capturing `m6-debug-vfx-panel.png`.
