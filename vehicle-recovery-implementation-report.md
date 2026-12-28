# ICEBOUND — Vehicle Rollover & Recovery Implementation Report

**Fix Scope:** Critical Bug Fix — Vehicle Rollover Detection & Safe Race-Preserving Recovery  
**Status:** Complete & Verified (awaiting user approval)  
**Git Actions:** None (no commits, no pushes; no unrelated milestones modified)

## 1. Root Cause Analysis

Inspection of `VehiclePhysics.ts`, `GameEngine.ts`, `InputController.ts`, `LapTracker.ts`, and `main.ts` identified three root causes behind the stuck overturned vehicle bug:

1. **Destructive Reset Binding:** Both keyboard `KeyR` (`InputController` → `engine.resetVehicle()`) and the HUD `RESET (R)` button (`main.ts` → `engine.resetVehicle(true)`) defaulted to `toStart = true`, calling `vehiclePhysics.resetToStart()` and `lapTracker.reset()` — teleporting the player back to the starting line and wiping lap progress, timer, checkpoints, and nitro instead of recovering on track.
2. **Incomplete Physical Recovery & Missing Safety Checks:** `resetToNearestTrackPoint()` ignored terrain height and frozen-lake elevation, always placed the car at the exact track centerline without avoiding obstacles or AI opponents, did not reset wheel forces/brakes/steering/angular-velocity/slip/drift/rollover flags, and did not re-settle Rapier wheel contacts.
3. **No Rollover Detection, Auto-Recovery, or Pause Guard:** No sustained tilt/inverted detection existed to warn the player or auto-recover stuck vehicles, and pressing `R` while paused or outside active racing could trigger a reset behind the pause overlay.
4. **Secondary Catch — Starting-Grid Downhill Creep:** During `COUNTDOWN`, only rear handbrake was applied while front wheels remained unbraked, allowing slight slope creep (`3.21 km/h`) during launch lock tests. Fixed via `holdGridBrake()`.

## 2. Solution Architecture

Implemented centralized **`GameEngine.recoverPlayerVehicle(source: 'manual' | 'hud' | 'auto')`**:

- **Unified entry points:** Keyboard `R`, HUD `RESET (R)` button, and automatic rollover detection all invoke the exact same `recoverPlayerVehicle()` method.
- **State & pause guard:** Blocks execution unless `!this.paused && raceManager.getState() === 'RACING'`.
- **Cooldown:** `1.2s` input cooldown prevents spam/repeated overlapping recovery triggers.
- **Safe placement (`VehiclePhysics.recoverToSafePose()`):**
  - Searches candidate slots around the closest track point across lateral lane offsets first, then steps upstream (`-8m` to `-48m`).
  - Rejects positions overlapping static obstacles (`obs.radius + 3.2m`) or active AI opponents (`5.4m` radius).
  - Falls back to the tracked `lastValidTrackPos` (recorded whenever upright `up.y >= 0.78`, `≥2` grounded wheels, on track) or a lifted fallback clearance if completely crowded.
  - Computes safe ground height as `max(trackY, terrainY, lakeSurfaceY) + 1.14m` so wheels land directly in contact without dropping/bouncing.
- **Full physical reset:** Aligns strictly upright along `sample.tangent`, zeroes linear/angular velocity, resets residual forces/torques, clears wheel engine/brake/steering/spin/slip/drift/collision/rollover states, wakes the Rapier body, and runs 2 zero-input controller updates to restore wheel contact immediately.
- **Race preservation:** Never touches `lapTracker`, `raceManager`, AI opponents, weather, selected vehicle, nitro meter, or progression/rewards.
- **Automatic rollover detection:** Tracks `chassisUpY < 0.38` (`~68°` tilt or inverted) while speed `< 14 m/s`, ignoring high-speed vertical launches (`contactCount === 0 && |vy| > 4.8 m/s`). Shows `OVERTURNED — PRESS R TO RESET (AUTO Xs)` after `0.45s` and auto-recovers after `2.2s` sustained rollover.
- **Feedback & Camera:** Snaps `CameraController` immediately behind the upright vehicle and emits `vehicleRecovered` to show a crisp HUD toast (`VEHICLE RECOVERED`, `AUTO-RECOVERED ON TRACK`, or `RECOVERED (CROWDED TRACK — CLEAR ZONE)`).

## 3. Exact Files Changed / Created

| File | Changes |
|---|---|
| `src/config/vehicleConfig.ts` | Added centralized `VEHICLE_CONFIG.recovery` parameters (`tiltDotThreshold`, `maxStuckSpeedMps`, `autoRecoverDelaySeconds`, `promptDelaySeconds`, `cooldownSeconds`, `minSafeClearanceY: 1.14`, `obstacleClearancePadding`, `vehicleClearanceRadius`). |
| `src/physics/VehiclePhysics.ts` | Added `RecoveryResult`, rollover telemetry fields (`chassisUpY`, `isOverturned`, `rolloverTimerSec`, `autoRecoveryCountdownSec`, `recoveryCount`), `lastValidTrackPos` tracking, `recoverToSafePose()`, `clearWheelAndMotionState()`, `setChassisOrientation()`, and `holdGridBrake()`. |
| `src/ai/AIRacingManager.ts` | Added zero-allocation `getOpponentPositionsXZ()` helper for AI overlap avoidance during recovery. |
| `src/engine/GameEngine.ts` | Added centralized `recoverPlayerVehicle()`, `recoveryCooldownSec`, `vehicleRecovered` event, pause/state guard, auto-rollover trigger in `stepSimulation()`, `setVehicleOrientation()`, and `holdGridBrake()` call while `locked`. |
| `src/ui/DrivingHud.ts` | Added `.rollover-banner` with live auto-recovery countdown display. |
| `src/ui/styles.css` | Styled `.rollover-banner` and `[hidden]` rule. |
| `src/main.ts` | Routed HUD `RESET (R)` button to `engine.recoverPlayerVehicle('hud')`, wired `vehicleRecovered` toast, exposed `setVehicleOrientation` and `recoverPlayerVehicle` on `window.__ICEBOUND__`. |
| `tests/unit/m6VfxAndNitro.test.ts` | Added 5 new `VehicleTelemetry` fields to fake fixture helper. |
| `tests/unit/vehicleRecovery.test.ts` | New Rapier unit suite verifying all 3 vehicles across upside-down, side, barrier, crowded AI, airborne, blizzard, and lap-preservation cases. |
| `tests/e2e/icebound-recovery.spec.ts` | New E2E suite testing 5-AI heavy-snow race rollover, pause `R` guard, manual `R`, HUD `RESET (R)`, Time Trial blizzard, auto-recovery, and capturing 5 visual audit screenshots. |
| `tests/e2e/icebound-m7.spec.ts` | Added 25 idle settle ticks before countdown false-start throttle hold. |

## 4. Remaining Limitations

- Static `trackDeck` trimesh and `terrain` heightfield geometry remain unchanged; in extremely cramped multi-car pileups where every upstream slot within `48m` is occupied, recovery falls back to `crowded-fallback` with extra `+0.55m` vertical lift and notifies the player.
- Visual wheel roll/pitch transitions snap immediately upon recovery rather than animating a flip cinematic (prioritizing instant gameplay resumption).
