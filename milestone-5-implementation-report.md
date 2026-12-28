# ICEBOUND — Milestone 5 Implementation Report
## Vehicle System, Realistic Ice Physics & Driving Controls

**Status:** Complete (awaiting user approval before M6)  
**Engine Version:** `0.5.0` (`M5`)  
**Primary Reference Target:** `1920×1080 @ 60 FPS` on `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (16 GB RAM) — *discrete GPU benchmarking pending; automated verification executed on `Intel(R) UHD Graphics` integrated GPU*.

---

## 1. Architecture Overview

M5 integrates directly into the existing M1–M4 architecture (`AlpineWorldScene`, `ColliderBuilder`, `TrackSpline`, `CameraController`, `PostProcessingPipeline`, `GameEngine`, `DebugPanel`) without rebuilding prior milestones. Physics stepping runs deterministically at a fixed `60 Hz` timestep (`1/60s`) decoupled from rendering via previous/current state interpolation.

```
src/
  config/vehicleConfig.ts        # Centralized physical tuning constants (APEX-X)
  physics/SurfaceClassifier.ts   # 4-surface deterministic snow/ice classification & grip table
  physics/ColliderBuilder.ts     # Added smooth closed-loop trackDeck trimesh + heightfield sinking
  physics/VehiclePhysics.ts      # Rapier 3D DynamicRayCastVehicleController + drift/traction model
  vehicles/RallyTruckModel.ts    # Sculpted procedural widebody APEX-X rally truck
  gameplay/InputController.ts    # Keyboard + Gamepad API polling, preventDefault(), test override
  gameplay/LapTracker.ts         # Sequential 4-checkpoint lap & best-time tracking
  audio/VehicleAudioSystem.ts    # Lazy Web Audio procedural engine + filtered slip noise bed
  ui/DrivingHud.ts               # Motorsport HUD (lap, speed, gear, RPM, surface, DRIFT, pause)
  ui/DebugPanel.ts               # Extended with live Rapier telemetry & wireframe toggle
  engine/CameraController.ts     # Chase-near, chase-far, hood & orbit cameras w/ terrain clamp
  engine/GameEngine.ts           # Fixed-step simulation, interpolation, public driving hooks
```

---

## 2. Detailed Off-Road Vehicle Model (`APEX-X Arctic Rally Truck`)

Built procedurally in [RallyTruckModel.ts](file:///d:/projects/race%20game/src/vehicles/RallyTruckModel.ts) (`+Z` forward, `+Y` up matching Rapier's default axes natively):

- **Widebody sculpted hull:** Beveled `THREE.ExtrudeGeometry` side profile (`1.90m` width with bevels) featuring raked windshield, fastback rear cab, sloped power-dome hood, and deep arched cutouts lowered (`yBase = -0.44m`) tightly over the wheels.
- **Chassis & bodywork details:** Armored lower belly frame, angled steel front skid plate, rear diffuser with 4 vertical fins, dark inner wheel-well arch liners, wide flared fender lips, rock sliders, side mirrors, orange rally mudflaps, tinted wraparound glass windows, roof cap with expedition air scoop, cyan/orange racing stripes, tilted rear-deck spare rally tire braced by orange roll-cage bars, and rear wing spoiler.
- **Wheels & suspension:** 4 modeled wide tires (`0.42m` visual width, `0.48m` radius) with rounded torus shoulder sidewalls, deep-dish forged 6-spoke gunmetal rims, orange hubs, red brake calipers, and animated suspension control arms + orange coilover struts reacting to real Rapier suspension compression.
- **Lighting & animation:** Emissive LED headlights + real `SpotLight` pair sourced from M4's `getHeadlightRigSpec()`, amber bumper fog pods, roof LED lightbar, responsive brake & reverse light bars, dual exhaust tips (ready for M6 nitro VFX — no fake nitro flames added), interior rotating steering wheel, chassis contact AO decal, and weight-transfer body pitch/roll.

---

## 3. Rapier 3D Physics & Surface-Dependent Handling

### Actual Physical Parameters ([vehicleConfig.ts](file:///d:/projects/race%20game/src/config/vehicleConfig.ts))

| Parameter | Value |
|---|---|
| Vehicle mass | `1650 kg` |
| Chassis collider half-extents | `1.04m × 0.59m × 2.30m` |
| Linear / angular damping | `0.08` / `0.48` |
| Wheel radius / rest length / max travel | `0.48m` / `0.54m` / `0.38m` |
| Front / rear axle Z & half-track X | `+1.48m` / `-1.42m` / `±1.02m` |
| Suspension stiffness / compression / relaxation | `34.0` / `4.8` / `6.2` |
| Peak AWD engine force (front / rear split) | `11,200 N` (`42%` / `58%`) |
| Reverse force / max reverse speed | `6,200 N` / `14 m/s` (`~50 km/h`) |
| Top forward speed cap | `46 m/s` (`~165 km/h`) |
| Max brake / handbrake rear impulse | `48 N·s` / `52 N·s` |
| Steering range (low → high speed) | `0.54 rad (~31°)` → `0.23 rad (~13°)` |
| Idle / redline RPM | `1,100` / `7,400 RPM` (6-speed ratios `[3.4, 2.3, 1.65, 1.24, 0.96, 0.78]`) |
| Drift detection thresholds | `speed > 5.0 m/s` and `|lateralSpeed| > 2.2 m/s` |
| Fixed physics timestep | `1/60s` (`16.67 ms`) with render pose interpolation |

### Four-Surface Handling Matrix ([SurfaceClassifier.ts](file:///d:/projects/race%20game/src/physics/SurfaceClassifier.ts))

| Surface | Longitudinal Grip | Side Friction Stiffness | Rolling Resistance | Steering Response | Zone |
|---|---|---|---|---|---|
| `compacted-snow` | `2.25` | `2.35` | `0.018` | `1.00` | Groomed snow track lanes |
| `powder-snow` | `1.48` | `1.65` | `0.048` | `0.82` | Off-track alpine snow & shoulders |
| `rough-ice` | `1.24` | `1.28` | `0.012` | `0.90` | Lake shoreline & snow-to-ice transitions |
| `polished-ice` | `0.78` | `0.72` | `0.006` | `0.76` | Frozen lake deck & ice track section |

### Track Collider Architecture ([ColliderBuilder.ts](file:///d:/projects/race%20game/src/physics/ColliderBuilder.ts))

- Upgraded terrain heightfield grid resolution `64 → 96` (`9,409` height samples) and sank heightfield vertices within `halfWidth + cellSize * 0.85` of the spline (`-0.55m`) so coarse diagonal triangles can never bridge above the smooth track deck.
- Added a smooth closed-loop `trackDeck` trimesh collider (`halfWidth + 2.0m`, `+0.16m` lift) with verified CCW `+UP` triangle winding `(a, b, c), (b, d, c)`.
- Existing `lake` cuboid, `280` boundary barrier walls, and `148` obstacle cylinders remain attached with distinct collision group bitmasks.

### Real Rapier + Physics Bugs Caught & Fixed During M5

1. **Accumulated user drag force:** Rapier `RigidBody.addForce()` accumulates across steps unless cleared. Calling `body.resetForces(true)` and `body.resetTorques(true)` every tick (and inside `teleport()`) fixed severe artificial deceleration that stopped the truck at `~1 m/s` on compacted snow.
2. **Heightfield bridge & trimesh winding:** Fixed `trackDeck` winding to `+UP` and sank nearby heightfield vertices beneath the track deck so wheels roll smoothly without catching coarse cell edges.
3. **Engine/brake traction envelope & ice drift torque:** Rapier's `DynamicRayCastVehicleController` applies `setWheelEngineForce` directly without capping by `wheelFrictionSlip` and produced nearly equal front/rear side impulses under handbrake. M5 now scales delivered engine/brake force by normalized surface traction (`0.46×` on polished ice vs `1.0×` on compacted snow) and adds physical yaw torque + outward lateral momentum + recovery damping driven by surface grip and handbrake state.
4. **Reverse gear latch:** Coasting backward (`forwardSpeed < -0.5 m/s`) after releasing `S` now stays in `R` (`gear = -1`) instead of snapping to gear `1`.

---

## 4. Controls, Cameras, HUD & Audio Readiness

| Key / Input | Action |
|---|---|
| `W` / `ArrowUp` | Accelerate (Gamepad RT ready) |
| `S` / `ArrowDown` | Brake / Reverse (Gamepad LT ready) |
| `A` / `D` / `ArrowLeft` / `ArrowRight` | Steer left / right (Gamepad Left Stick ready) |
| `Space` | Handbrake / Drift initiation (Gamepad A ready) |
| `Shift` | Nitro-ready input flag (reserved for M6 VFX/boost) |
| `R` | Reset vehicle to start line |
| `C` | Cycle camera (`chase-near` → `chase-far` → `hood` → `orbit`) |
| `L` | Toggle headlights & fog pods |
| `M` | Toggle procedural Web Audio engine/slip sound |
| `Escape` | Pause overlay with full controls list |
| `` ` `` | Toggle Debug Panel (with Physics Debug Wireframe) |

- **Cameras ([CameraController.ts](file:///d:/projects/race%20game/src/engine/CameraController.ts)):** Smooth exponential damping, speed-dependent distance and FOV kick, cornering lateral offset, terrain collision clamping (`+1.65m`), and seamless fallback to `orbit` whenever M1–M4 showcase presets (`1–5`, material close-ups) are activated.
- **Audio ([VehicleAudioSystem.ts](file:///d:/projects/race%20game/src/audio/VehicleAudioSystem.ts)):** Lazy-initialized Web Audio API twin-oscillator engine synth + filtered noise snow/ice slip bed (no external/unlicensed assets; muted until user toggles `M` or HUD button).
- **UI ([DrivingHud.ts](file:///d:/projects/race%20game/src/ui/DrivingHud.ts)):** Top-center lap/checkpoint/time card, bottom-right speedometer/gear/RPM bar/surface badge/`DRIFT` pill/quick buttons, pause modal, and `.debug-dock` capped at `calc(100vh - 196px)` so it stays cleanly above the speedometer (`41px` measured gap at `1280×720`).

---

## 5. Honest Limitations & Approximations

- **Hybrid Rapier + physics drift model:** Suspension, raycasts, chassis inertia, contacts, collisions, and primary wheel traction use real Rapier 3D `DynamicRayCastVehicleController`. To achieve realistic snow/ice launch lag and exhilarating tail-out drifts beyond Rapier's built-in simplified Pacejka/Bullet tire solver, `VehiclePhysics.step()` layers normalized surface traction caps and physical yaw/slip torque/damping onto the chassis rigid body.
- **Suspension & engine audio approximations:** The 6-speed RPM curve and procedural twin-oscillator Web Audio engine/slip synthesizer are analytical models rather than recorded audio or full drivetrain clutch/flywheel simulation.
- **Visual collision count latch:** `collisionCount` is cumulative across a session and does not reset on `resetToStart()`, so the initial spawn drop or prior test impact stays visible in debug telemetry.
- **M6 scope deferred:** No fake nitro flame VFX, snow spray plumes, tire tracks, or exhaust distortion are rendered yet — those belong to M6.
- **Hardware benchmark gap:** Primary reference GPU (`RTX 3050 6GB Laptop GPU`) has not yet been benchmarked directly because automated headless Chrome selected `Intel(R) UHD Graphics`.
