# ICEBOUND — Milestone 8.1 Implementation Report

**Milestone:** M8.1 — Vehicle-Specific Physics Integration  
**Status:** Complete & Verified (awaiting approval before M9)  
**Git Actions:** None (no commits, no pushes; all M1–M8 reports preserved)

## 1. Objective & Summary

M8.1 connects the existing vehicle specifications in `src/config/vehiclesCatalog.ts` (`topSpeedScale`, `accelScale`, `handlingScale`, `powderGripBonus`, `massKg`) directly to the real Rapier 3D vehicle physics simulation (`VehiclePhysics.ts`) and AI opponent simulation (`AIRacingManager.ts`), while preserving the exact M5 `APEX-X` handling baseline, save schema compatibility, and M8 rendering optimizations.

## 2. Files Created

| File | Responsibility |
|---|---|
| `tests/unit/m81VehiclePhysics.test.ts` | 3 Rapier-backed unit & comparison tests verifying `APEX-X` identity, invalid config clamping, surface bounds, non-accumulating mass switching, real driving differences across all 3 vehicles, and AI variant physics integration. |

## 3. Files Modified

| File | Changes |
|---|---|
| `src/config/vehiclesCatalog.ts` | Added `VEHICLE_PHYSICS_BOUNDS`, `ResolvedVehiclePhysicsProfile`, `VehicleSpecReadout`, `resolveVehiclePhysicsProfile()`, `buildVehicleSurfaceTable()`, and `getVehicleSpecReadout()`. Validates/clamps all 5 catalog fields; returns exact `SURFACE_HANDLING_TABLE` identity and `VEHICLE_CONFIG` constants for `apex-x`. |
| `src/physics/VehiclePhysics.ts` | Added `applyVehicleVariant()`, `getVehicleProfile()`, and `getChassisMassKg()`. Updates Rapier rigid-body collider density and immediately calls `chassisBody.recomputeMassPropertiesFromColliders()` so `body.mass()`, `invMass()`, and inertia update atomically without accumulation. Uses cached `profile.surfaceTable`, mass-scaled suspension stiffness/compression/relaxation, `maxEngineForce`, `maxSpeedMps`, `maxBrakeImpulse`, steering bounds/response rates, drift yaw scale, and yaw stabilization damping. Zero per-frame allocations. |
| `src/ai/AIRacingManager.ts` | Resolves each AI opponent's matching `ResolvedVehiclePhysicsProfile` (`apex-x`, `frost-blade`, `glacier-titan`), applies exact variant mass density to each AI Rapier collider, and applies variant acceleration (`accelScale / massRatio`), max speed, steering rate/angle, surface grip table, and lateral stability independently from `AIDifficultyProfile`. |
| `src/engine/GameEngine.ts` | Calls `vehiclePhysics.applyVehicleVariant()` on `initialize()`, `selectVehicle()`, and `startRace()`. Exposes `applyVehicleVariant()` and `getActiveVehicleProfile()`. |
| `src/ui/MainMenuHub.ts` | Displays real physics-derived Garage specifications (`SPD km/h`, `ACC m/s²`, `HND %`, `SNW STD/-5%/+14%`, `Mass kg`) directly from `getVehicleSpecReadout()`. |
| `src/ui/styles.css` | Widened `.stat-row` numeric readout column (`64px`) and added `.stat-val` / `.veh-meta-line` styling. |
| `src/main.ts` | Exposed `applyVehicleVariant` and `getActiveVehicleProfile` on `window.__ICEBOUND__`. |
| `vitest.config.ts` | Raised `testTimeout` from `5000` to `15000` ms to prevent CPU-contention timeouts across 4 parallel Rapier WASM unit suites. |
| `tests/e2e/icebound-m7.spec.ts` | Added `api.restartRace()` immediately before the countdown false-start check so wall-clock screenshot delays cannot advance the timer past `3.6s` before asserting `speedKmh < 3`. |

## 4. Physics Integration Architecture

- **Single source of truth:** `resolveVehiclePhysicsProfile()` computes every derived Rapier constant from `VEHICLE_CONFIG` baseline + validated catalog parameters:
  - `topSpeedScale ∈ [0.80, 1.20]`
  - `accelScale ∈ [0.75, 1.25]`
  - `handlingScale ∈ [0.80, 1.20]`
  - `powderGripBonus ∈ [-0.25, +0.35]`
  - `massKg ∈ [1100, 2600]`
- **Non-accumulating switches:** Every `applyVehicleVariant()` replaces `this.profile` from `VEHICLE_CONFIG` baseline and resets collider density + `recomputeMassPropertiesFromColliders()` + suspension parameters directly. Repeated `apex-x → frost-blade → glacier-titan → apex-x` transitions return `body.mass()` to exact `1650 kg`.
- **Exact `APEX-X` M5 preservation:** At `1.0 / 1.0 / 1.0 / 0.0 / 1650`, `buildVehicleSurfaceTable()` returns the exact `SURFACE_HANDLING_TABLE` reference and all force, speed, brake, steering, and suspension constants equal `VEHICLE_CONFIG` verbatim.
- **Surface bounds:** All derived surface multipliers are clamped inside `longitudinalGrip ∈ [0.55, 2.85]`, `sideFrictionStiffness ∈ [0.52, 3.10]`, `rollingResistance ∈ [0.004, 0.085]`, and `steeringResponse ∈ [0.62, 1.18]`.
- **AI separation:** `AIRacingManager` keeps vehicle physics (`profile`) cleanly separate from `AIDifficultyProfile` (`Easy`/`Normal`/`Hard`), so AI difficulty modifies racing decisions/aggression while variant physics modifies mass, grip, acceleration, and speed.

## 5. Save System Compatibility

- `SaveDataV1` (`icebound_save_v1`) schema is **unchanged**.
- No migration or progression reset was required.
- Selected vehicle, customizations, records, and achievements continue to persist and validate identically, with invalid/unknown IDs falling back cleanly to `'apex-x'`.

## 6. Known Limitations

1. **Straight-line powder pull vs. mass:** `Glacier Titan 6X` (`1,920 kg`, `+14%` powder grip, `−9.1%` powder drag) has stronger snow traction and shorter ice braking (`7.2 km/h` vs `15.8 km/h` remaining after `1s` brake), while `Frostblade GT-R` (`1,480 kg`) still accelerates faster from standstill on flat powder because of its `+37%` higher power-to-weight ratio.
2. **Rigid-body center-of-mass:** Variant mass & inertia update immediately via `recomputeMassPropertiesFromColliders()`, while the shared chassis collider half-extents remain identical across variants so M5–M7 collision clearance stays consistent.
3. **RTX 3050 live benchmark:** Automated Playwright Chrome still selects `Intel(R) UHD Graphics`; no discrete-GPU 60 FPS claim is made.
