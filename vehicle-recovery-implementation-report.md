# ICEBOUND — Vehicle Recovery Implementation Report (Revised Root-Cause Fix)

**Date:** 2026-12-28  
**Scope:** Critical fix for vehicle overturning, sinking below the visible driving surface, and unreliable post-recovery physics stability.

## 1. Why the Previous Implementation Failed (Verified Root Causes)

1. **Inverted Track Triangle Winding — Entire Visible Track Ribbon Was Backface-Culled (`src/track/TrackBuilder.ts`):**
   - Previous diagnostic audit proved `ColliderBuilder.ts` wound all `560` physics `trackDeck` triangles **upward** (`deckUpCount: 560, deckDownCount: 0`), while `TrackBuilder.ts` (`indices.push(a, c, b); indices.push(b, c, d);`) wound all **`3,360` visual track triangles downward** (`visUp: 0, visDown: 1967`).
   - With `FrontSide` rendering, the entire snow/ice track ribbon was **invisible** from above. On land, players drove on an invisible `trackDeck` (`spline.y + 0.16m`) over the depressed carved terrain bed (`spline.y - 0.52m`, a `0.68m` height gap); over the frozen lake, players saw the `FrozenLakeSystem` mesh at `y = 0.0m` while driving `0.44m–0.48m` higher. Side-lying/overturned vehicles visually sank below surrounding snowbank berms (`+0.33m`) and ice.
2. **Unvalidated Recovery Height Placed Chassis Inside Banked `trackDeck` (`src/physics/VehiclePhysics.ts`):**
   - The old `recoverToSafePose()` guessed `groundY = Math.max(s.position.y, terrain.getHeight(cx, cz), lakeY) + 1.14`, ignoring track banking (`s.right.y * lat`), `trackDeck` lift (`+0.16m`), and terrain height across the 4 wheel corners.
   - Live Rapier BVH raycast across `350` track samples showed worst case at sample `172, lat = +6.0m` (`bank = -0.094`): actual collider `hitY = 14.36m`, guessed `recY = 14.78m` → only **`0.42m` origin clearance**, putting the chassis bottom (`-0.59m`) **`0.17m` below the solid physics deck collider** (`0.19m` below visual track).
3. **Missing Collider Sync, Overlap Checks, `prevVelocity` Reset & Stabilization:**
   - Read stale `this.currPos` instead of live `body.translation()`.
   - Never checked Rapier shape overlaps (`world.intersectionsWithShape`) against boundary walls, obstacles, or AI rigid bodies.
   - Never called `world.propagateModifiedBodyPositionsToColliders()` after `setTranslation`/`setRotation` before running `controller.updateVehicle()`.
   - Never cleared `this.prevVelocity`, causing a spurious `isColliding = true` spike, bang audio, and impact camera shake immediately post-recovery.
   - Had no short post-recovery stabilization damping window to resist immediate re-overturning from grazing AI impacts.
   - `tiltDotThreshold = 0.38` (`~68°`) missed vehicles wedged on a wall/snowbank at `63°–67°`.
   - Manual `R` / HUD `RESET` presses during cooldown returned silently without user feedback.
   - `holdGridBrake()` omitted the `Z` velocity component when reporting `lastSpeedMps`.

## 2. Changes Implemented

| File | Change Summary |
|---|---|
| [TrackBuilder.ts](file:///d:/projects/race%20game/src/track/TrackBuilder.ts) | Fixed triangle winding to `indices.push(a, b, c); indices.push(b, d, c);` (`visUp: 1967, visDown: 0`); aligned road surface lift to `0.16m` (exact match with `ColliderBuilder.ts` `deckLift = 0.16m`); raised start/finish line strip from `+0.08m` to `+0.19m` so it renders cleanly above the track. |
| [vehicleConfig.ts](file:///d:/projects/race%20game/src/config/vehicleConfig.ts) | Updated `VEHICLE_CONFIG.recovery`: `tiltDotThreshold: 0.46` (`~62.5°`), `cooldownSeconds: 0.85`, `stabilizationSeconds: 0.9`, `minSafeClearanceY: 1.16` (applied above actual 5-point raycasted `supportY`). |
| [VehiclePhysics.ts](file:///d:/projects/race%20game/src/physics/VehiclePhysics.ts) | Rebuilt `recoverToSafePose()` with live `body.translation()`, 5-point Rapier `world.castRay` surface support sampling (center + 4 oriented wheel corners, `TERRAIN | TRACK | LAKE`), `world.intersectionsWithShape` overlap check against `BOUNDARY | OBSTACLE | VEHICLE`, slope divergence rejection (`<= 1.25m`), upstream search `[0, -6, -12, -20, -30, -42, -56, -72, -92]`, validated `lastValidTrackPos` fallback, explicit `'crowded-fallback'`, `world.propagateModifiedBodyPositionsToColliders()`, `prevVelocity` & controller zeroing, residual impulse zeroing after 2 settling queries, `0.9s` roll/pitch stabilization window (keeping steering yaw, braking, and ordinary collisions active), `getRecoveryDiagnostics()`, and `Math.hypot(dx, dz)` fix in `holdGridBrake()`. Added `recoveryStabilizing` & `recoveryStabilizeRemainingSec` to `VehicleTelemetry`. |
| [GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts) | Syncs `vehicleModel.applyState()` immediately on recovery; emits cooldown toast for manual/HUD presses during cooldown; exposes `getRecoveryDiagnostics()`. |
| [main.ts](file:///d:/projects/race%20game/src/main.ts) | Exposes `getRecoveryDiagnostics` on `window.__ICEBOUND__` for real-browser verification. |
| [m6VfxAndNitro.test.ts](file:///d:/projects/race%20game/tests/unit/m6VfxAndNitro.test.ts) | Added the 2 new `VehicleTelemetry` fields to the mock telemetry fixture. |
| [vehicleRecovery.test.ts](file:///d:/projects/race%20game/tests/unit/vehicleRecovery.test.ts) | Expanded unit tests covering upward track winding, all 3 vehicles, left/right/upside-down, real dynamic AI overlap collider, banked hairpin 2s stability, rough-ice/heavy-snow/blizzard, and 5 repeated barrier recoveries. |
| [icebound-recovery.spec.ts](file:///d:/projects/race%20game/tests/e2e/icebound-recovery.spec.ts) | Added live `getRecoveryDiagnostics()` checks, wireframe capture, 2s stability verification, 5-AI pack recovery, strict `chassisUpY < 0.25` overturned capture check, and deterministic manual `KeyR` verification (`recoveryCount === countBeforeManualR + 1`). |

## 3. Preserved Systems & Known Limitations

- Preserved M1–M10, M8.1 vehicle profiles, lap/checkpoint/timer/AI/weather/save state, and identical `recoverPlayerVehicle()` entry point for `KeyR`, HUD `RESET (R)`, and auto-recovery.
- `isControlsLocked()` remains `true` during the 2s `FINISHED` coast before `RESULTS` (unchanged to avoid modifying unrelated gameplay behavior).
- `RallyTruckModel` roof/spoiler geometry still protrudes `+0.23m–0.35m` above the physics collider box (`halfHeight = 0.59m`) while unrecovered upside-down, preserving M8.1 validated inertia/mass characteristics; recovery itself always places the upright chassis cleanly above the actual surface (`clearance: 0.55–0.57m`).
- **Automated testing runs on headless Intel UHD Graphics only.** Manual visible-browser verification (and discrete RTX 3050 `1080p @ 60 FPS` testing) remains required before final sign-off.
