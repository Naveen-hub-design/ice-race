# ICEBOUND — Final Regression & Validation Report

**Date:** 2026-12-28  
**Scope:** GPU optimization final validation, `45 FPS` accumulator pacing fix, vehicle recovery re-verification, and single-run full regression.

## 1. Build, Type Check & Unit Test Summary

| Check | Result | Details |
|---|---|---|
| TypeScript (`npx tsc --noEmit`) | **PASS** | `0` errors |
| Vitest (`npx vitest run`) | **PASS** | **18/18 files, 78/78 tests** (`10.25s`, includes `gameLoop.test.ts` `3/3` verifying `60 / 90 / 120 / 144 / 165 Hz` `45 FPS` pacing + `vehicleRecovery.test.ts` `3/3` + `m81VehiclePhysics.test.ts` `3/3`) |
| Production build (`npm run build`) | **PASS** | Clean in `815ms` (`100` modules; expected `rapier-vendor` `4.33 MB` chunk warning) |

## 2. Single-Run Full 12-Suite Playwright Regression (`npx playwright test --reporter=list`)

**Result: `12 passed (5.7m)` · `retries: 0` · `workers: 1` · `0` console errors · `0` page errors.**  
*(Automated Playwright ran on `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` at `1280×720` default — kept distinct from RTX 3050 measurements in [gpu-benchmark-before-after.md](file:///d:/projects/race%20game/gpu-benchmark-before-after.md).)*

| # | Suite | Duration | Result | Key Telemetry |
|---:|---|---:|---|---|
| 1 | `icebound-display.spec.ts` | `30.5s` | **PASS** | `720p/1080p/1440p/4K` presets, render scale `1152x648`, 4K cap `1920x1080`, `960x540` letterbox |
| 2 | `icebound-m1.spec.ts` | `51.7s` | **PASS** | WebGL2 half-float bloom/grading, `LOW 68,932` / `ULTRA 469,147` tris |
| 3 | `icebound-m10.spec.ts` | `1.1m` | **PASS** | Corrupt save + context-loss recovery, `weatherVisibleInPanel: true` (`+20px` bottom, `+53px` gap) |
| 4 | `icebound-m2.spec.ts` | `22.1s` | **PASS** | `1022m` track, CSM (`2/3/4`, `ULTRA 3072`), planar lake (`461/666/768`), `9409` heightfield samples |
| 5 | `icebound-m3.spec.ts` | `25.1s` | **PASS** | Parallax `0/3/6`, branching cracks, `5` lake renders, 3 lighting presets |
| 6 | `icebound-m4.spec.ts` | `27.2s` | **PASS** | Height fog, lake mist (`0/1/8/9`), god rays (`0/6/10/12`), snow (`1800/3200`) |
| 7 | `icebound-m5.spec.ts` | `27.7s` | **PASS** | `4/4` contacts, `61.5 km/h`, gear `3`, `-4.69 m/s` reverse, ice drift `23.9°` |
| 8 | `icebound-m6.spec.ts` | `17.7s` | **PASS** | Nitro `72%` / `53.6 km/h`, `52/780` spray, `108` track segments (`345 KB`), clean reset (`0/0`) |
| 9 | `icebound-m7.spec.ts` | `19.4s` | **PASS** | False-start lock `< 3 km/h`, `ai1/ai3/ai5: 19.1 / 19.3 / 18.8 FPS` (`159 / 233 / 307 draws`), Time Trial `0 AI`, `pos 1` |
| 10 | `icebound-m8.spec.ts` | `25.3s` | **PASS** | Main Menu, Garage persistence, Achievements, Export/Import, `ai1/ai3/ai5: 16.8 / 16.3 / 16.2 FPS` (`155 / 229 / 302 draws`) |
| 11 | `icebound-m9.spec.ts` | `15.1s` | **PASS** | All weather states & transitions, `heavy-snow` (`grip 0.92`, `powderDrag 1.16`), `19.2 FPS` |
| 12 | `icebound-recovery.spec.ts` | `11.7s` | **PASS** | Side/roof flips, pause-menu `R` guard, `KeyR`, wireframe, `2s` stability, drive-away, 5-AI pack, Time Trial blizzard HUD `RESET (R)`, auto-recovery |

*(Note: Evening Intel UHD frame rates ran lower — `12–22 FPS` vs `24–50 FPS` earlier — matching the same Windows power-throttling session that capped browser `rAF` to `~40 Hz` during `bench-final`.)*

## 3. Vehicle Recovery Verification (`RECOVERY_E2E_DIAGS`)

```json
{
  "overturned": { "upY": -0.007, "groundHitY": 0.48, "bottomY": 0.94 },
  "immed":      { "upY": 1, "clearance": 0.56, "contacts": [true,true,true,true], "linvel": {"x":-0.02,"y":-0.16,"z":-0.02} },
  "after2s":    { "upY": 1, "clearance": 0.55, "contacts": [true,true,true,true] },
  "pack":       { "upY": 0.999, "clearance": 0.55, "contacts": [true,true,true,true] }
}
```
- **Upside-down & side recovery:** Confirmed upright (`upY: 1.000`, `0.56m` clearance above raycasted track surface).
- **2-second upright stability:** Confirmed `upY: 1.000`, `0.55m` clearance, `4/4` wheel contacts after `120` idle ticks (visually inspected in `test-results/recovery-after-2s.png`).
- **Successful driving after recovery:** Accelerated cleanly past `28 km/h` (`32 km/h`, Gear `2`, dual tire tracks verified in `test-results/recovery-driving.png`).
- **Preserved race progress:** `currentLap`, `checkpointsPassed`, `raceTimeSeconds`, `aiCount: 5`, and `weather: 'heavy-snow'` preserved intact.
- **Pause guard, HUD `RESET (R)` button & auto-recovery:** Verified cleanly.

## 4. Remaining Manual Checks & Git Status

- **Manual live-play verification still recommended:** Interactive driving in a visible Chrome window on the user's `60 Hz` / `165 Hz` panel (to feel `45 FPS` `3:2` cadence vs `30/60/Uncapped` and manually test vehicle recovery across flips/barriers/AI collisions).
- **Git:** No commits or pushes made.

