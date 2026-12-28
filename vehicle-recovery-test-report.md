# ICEBOUND — Vehicle Recovery Test Report (Revised Root-Cause Fix)

**Date:** 2026-12-28  
**Environment:** Windows, TypeScript `tsc --noEmit`, Vitest `5.1.2`, Vite `8.4.6`, Playwright `1.66.1` (`ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`)

## 1. Automated Verification Summary

| Stage | Result | Details |
|---|---|---|
| TypeScript (`npx tsc --noEmit`) | **PASS** | `0` errors |
| Vitest (`npx vitest run`) | **PASS** | **18/18 files, 76/76 tests** (`1.51s`, includes expanded `vehicleRecovery.test.ts` `3/3`) |
| Production build (`npm run build`) | **PASS** | Clean in `289ms` (`100` modules; expected `rapier-vendor` `4.33 MB` chunk warning) |
| Full Playwright E2E (`npx playwright test --reporter=list`) | **PASS** | **12/12 suites passed** (`3.9m`, `retries: 0`, `workers: 1`), `0` console errors, `0` page errors |
| Recovery E2E re-capture (`icebound-recovery.spec.ts`) | **PASS** | Passed strictly (`32.5s`) after tightening overturned shutter timing and cooldown settle window |

> Note: Source files were NOT modified after the full 12/12 Playwright run — only [icebound-recovery.spec.ts](file:///d:/projects/race%20game/tests/e2e/icebound-recovery.spec.ts) was tightened to capture `recovery-overturned.png` before live auto-recovery fired and to wait cleanly past the `0.85s` cooldown before asserting `recoveryCount === countBeforeManualR + 1`.

## 2. Full 12-Suite Playwright Results (Single Run)

| # | Suite | Duration | Result | Key Telemetry |
|---:|---|---:|---|---|
| 1 | `icebound-display.spec.ts` | `9.9s` | **PASS** | `720p/1080p/1440p/4K`, scale `1152x648`, 4K cap `1920x1080`, `960x540` letterbox |
| 2 | `icebound-m1.spec.ts` | `18.1s` | **PASS** | WebGL2 half-float bloom/grading, `LOW 68,932` / `ULTRA 714,310` tris |
| 3 | `icebound-m10.spec.ts` | `31.5s` | **PASS** | Corrupt save + context-loss recovery, `weatherVisibleInPanel: true` (`+20px` bottom, `+53px` gap) |
| 4 | `icebound-m2.spec.ts` | `15.8s` | **PASS** | `1022m` track, CSM (`2/3/4`), planar lake (`461/666/1024`), `9409` heightfield samples |
| 5 | `icebound-m3.spec.ts` | `14.1s` | **PASS** | Parallax `0/3/6`, branching cracks, `15` lake renders, 3 lighting presets |
| 6 | `icebound-m4.spec.ts` | `15.5s` | **PASS** | Height fog, lake mist (`0/1/8/9`), god rays (`0/6/10/16`), snow (`1800/3200`) |
| 7 | `icebound-m5.spec.ts` | `15.1s` | **PASS** | 4/4 contacts, `59.9 km/h`, gear `3`, `-4.7 m/s` reverse, ice drift `23.7°` |
| 8 | `icebound-m6.spec.ts` | `14.0s` | **PASS** | Nitro `73.9%` / `51.7 km/h`, `55/780` spray, `128` track segments, clean reset (`0/0`) |
| 9 | `icebound-m7.spec.ts` | `26.4s` | **PASS** | False-start lock `< 3 km/h`, `ai1/ai3/ai5: 24.2 / 25.4 / 25.0 FPS` (`161 / 233 / 307 draws`) |
| 10 | `icebound-m8.spec.ts` | `32.0s` | **PASS** | Menu, Garage persistence, Achievements, Export/Import, `ai1/ai3/ai5: 19.3 / 21.0 / 21.1 FPS` |
| 11 | `icebound-m9.spec.ts` | `19.2s` | **PASS** | Weather transitions, `heavy-snow` (`grip 0.92`, `powderDrag 1.16`), `27.6 FPS` |
| 12 | `icebound-recovery.spec.ts` | `16.8s` | **PASS** | Full 5-AI heavy-snow flip, pause guard, wireframe, 2s stability, drive-away, pack, Time Trial blizzard HUD `RESET (R)`, auto-recovery |

## 3. Recovery Physics & Diagnostics Verification

### Unit Tests (`tests/unit/vehicleRecovery.test.ts` — 3/3 PASS, `1024ms`)
- **Track visual winding:** Verified `TrackBuilder` normals point strictly upward (`up > 0`, `down === 0`), matching `ColliderBuilder` (`deckUpCount: 560`).
- **All 3 vehicles (`apex-x`, `frost-blade`, `glacier-titan`):**
  - Left side (`-π/2`), right side (`+π/2`), upside down (`π`) with a **real dynamic AI obstacle collider** at Checkpoint 1 centerline.
  - Verified post-recovery `chassisUpY > 0.98`, `|linvel| < 0.05 m/s`, `|angvel| < 0.05 rad/s`, `clearanceAboveGround > 0.45m`, `4/4` wheel contacts, `distFromAi >= 5.25m`, **zero false collision spike (`isColliding === false`)** on next step, stabilization active then naturally expiring.
  - Banked alpine hairpin (`sample 172, lat = +6.0m`, `heavy-snow`) verified upright with `clearance > 0.32m` and `4/4` contacts **after 120 ticks (`2.0s`)**.
  - Rough ice + `blizzard` **5 repeated recoveries** against outer barrier (`lat = +8.1m`) all stayed upright and above ground (`clearance > 0.40m`).
  - Verified post-recovery acceleration (`> 22 km/h`), steering (`> 5°`), braking, and `LapTracker` preservation (`checkpointsPassed`, `currentLap`, monotonic `lapTimeSeconds`).
- **Airborne rejection & blizzard auto-recovery:** Verified high-altitude tilted launch does not falsely trigger rollover timer, while grounded inverted vehicle in `blizzard` triggers auto-recovery threshold (`2.2s`).

### Browser `RECOVERY_E2E_DIAGS` (Verified Re-Run)
```json
{
  "overturned": { "upY": -0.008, "groundHitY": 0.48, "bottomY": 0.94 },
  "immed":      { "upY": 1, "clearance": 0.57, "contacts": [true,true,true,true], "linvel": {"x":-0.03,"y":-0.24,"z":-0.01} },
  "after2s":    { "upY": 1, "clearance": 0.55, "contacts": [true,true,true,true] },
  "pack":       { "upY": 0.999, "clearance": 0.55, "contacts": [true,true,true,true] }
}
```

## 4. Issues Caught & Fixed During Verification

1. **Suspension settling query added `0.095 m/s` upward residual velocity:** Zeroed `linvel`/`angvel`/`forces`/`torques` again right after the 2 zero-input `controller.updateVehicle()` passes inside `recoverToSafePose()`.
2. **Stabilization window prevented immediate re-flip in test loop:** Confirmed `0.9s` stabilization window genuinely resisted re-overturning; waited `65` ticks naturally before each subsequent test flip.
3. **E2E overturned capture & cooldown race:** Slow headless PNG encoding (~`14–16 FPS`) allowed `auto-recovery` to beat `page.screenshot()` and `KeyR`; updated `icebound-recovery.spec.ts` to assert `chassisUpY < 0.25` immediately after `recovery-overturned.png` and settle `120` ticks before the fresh manual `KeyR` flip test (`toBe(countBeforeManualR + 1)`).

## 5. Remaining Manual Checks Required

- **Do not treat automated tests alone as final sign-off.** Manually test all three vehicles in a visible browser window (`npm run dev` or `npm run preview`) across left/right roll, roof flip, barrier/AI pin, compacted snow, rough ice, heavy snow, and blizzard, plus verify discrete **RTX 3050 6GB (`1080p @ 60 FPS`)** performance directly.
