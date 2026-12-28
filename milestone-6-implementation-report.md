# ICEBOUND — Milestone 6 Implementation Report
## Extreme Racing VFX and Vehicle Effects

**Status:** Complete (awaiting user approval before M7)  
**Engine Version:** `0.6.0` (`M6`)  
**Primary Reference Target:** `1920×1080 @ 60 FPS` on `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (16 GB RAM) — *discrete GPU benchmarking pending; automated verification executed on `Intel(R) UHD Graphics` integrated GPU (`MEDIUM` auto-tier)*.

---

## 1. Files Created & Modified

### Created
- [src/config/vfxConfig.ts](file:///d:/projects/race%20game/src/config/vfxConfig.ts) — Centralized `NITRO_CONFIG`, `SURFACE_SPRAY_PROFILES`, `VFX_QUALITY_BUDGETS`, and `DEFAULT_VFX_TOGGLES`.
- [src/gameplay/NitroSystem.ts](file:///d:/projects/race%20game/src/gameplay/NitroSystem.ts) — Deterministic nitro meter state machine (`amount`, `maxCapacity`, `active`, `ignited`, `recharging`, `canActivate`, cooldown, recharge delay).
- [src/effects/TireTrackSystem.ts](file:///d:/projects/race%20game/src/effects/TireTrackSystem.ts) — Bounded GPU ring-buffer quad-strip ribbon mesh (`4` wheel lanes in **`1` draw call**).
- [src/effects/VehicleVfxManager.ts](file:///d:/projects/race%20game/src/effects/VehicleVfxManager.ts) — Pooled zero-allocation snow spray, drift smoke/sparkle, nitro exhaust jets/ignition rings/heat shimmer/`PointLight`, boost trail particles, and volumetric headlight cones.
- [tests/unit/m6VfxAndNitro.test.ts](file:///d:/projects/race%20game/tests/unit/m6VfxAndNitro.test.ts) — 6 M6 unit & Rapier physics tests.
- [tests/e2e/icebound-m6.spec.ts](file:///d:/projects/race%20game/tests/e2e/icebound-m6.spec.ts) — Interactive M6 Playwright E2E + 9 visual audit screenshots.

### Modified
- [src/physics/VehiclePhysics.ts](file:///d:/projects/race%20game/src/physics/VehiclePhysics.ts) — Integrated `NitroSystem` boost force without altering M5 handling/grip constants; exposed `wheelContactPoints`, `wheelContactNormals`, `wheelAngularVel`, `driftIntensity`, `throttleInput`, `brakeInput`, and `nitro` telemetry; lowered `drift.minLateralSpeedMps` via `vehicleConfig.ts`.
- [src/config/vehicleConfig.ts](file:///d:/projects/race%20game/src/config/vehicleConfig.ts) — Tuned `drift.minLateralSpeedMps` (`2.2 → 1.75`) so moderate icy slides (`~18°–20°`) trigger drift intensity/HUD/VFX smoothly.
- [src/engine/CameraController.ts](file:///d:/projects/race%20game/src/engine/CameraController.ts) — Added nitro FOV expansion (`+6.0°`), high-speed vibration, drift tremor, decaying collision impact shake, and smooth recovery.
- [src/audio/VehicleAudioSystem.ts](file:///d:/projects/race%20game/src/audio/VehicleAudioSystem.ts) — Added procedural nitro turbine jet/whine layer, ignition/collision low-end thump, and distinct surface frequencies (powder snow `560 Hz`, compacted `880 Hz`, rough ice `1720 Hz`, polished ice `2350 Hz`), all strictly gated by mute (`M`).
- [src/environment/AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) — Added profile-budgeted near-lake micro-ice fragment particles and `setEnvParticlesVisible(visible)`.
- [src/ui/DrivingHud.ts](file:///d:/projects/race%20game/src/ui/DrivingHud.ts) & [src/ui/styles.css](file:///d:/projects/race%20game/src/ui/styles.css) — Added glowing `NITRO` / `BOOST` / `CHARGE` bar inside `.speed-card`; updated pause controls (`Shift: Nitro Boost`); bumped `.debug-dock` `max-height` to `calc(100vh - 224px)` (`53px` vertical clearance above speedometer).
- [src/ui/DebugPanel.ts](file:///d:/projects/race%20game/src/ui/DebugPanel.ts) — Added `VFX & Nitro` telemetry section (`Particles`, `Emit Rate`, `Nitro`, `Drift Int.`, `Track Segs`, `Track Mem`, `VFX Tier`) and 5 toggle checkboxes (`Snow Spray`, `Nitro Effects`, `Tire Tracks`, `Drift Effects`, `Env Particles`).
- [src/engine/GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts), [src/main.ts](file:///d:/projects/race%20game/src/main.ts), [src/config/engineConfig.ts](file:///d:/projects/race%20game/src/config/engineConfig.ts) — Wired `VehicleVfxManager`, `TireTrackSystem`, `reset()` cleanup, profile budgets, debug hooks, and version `0.6.0` (`M6`).

---

## 2. Nitro Boost System & Physics Integration

- **Parameters ([vfxConfig.ts](file:///d:/projects/race%20game/src/config/vfxConfig.ts)):** `maxCapacity = 100`, `burnRatePerSec = 28` (`~3.57s` full burn), `rechargeRatePerSec = 14` (`~7.1s` recharge), `rechargeDelaySec = 0.65s`, `minActivationAmount = 12`, `reactivationCooldownSec = 0.35s`, `boostForceNewtons = 7800 N`, `maxBoostSpeedMps = 56 m/s (~202 km/h)`.
- **Safety & handling preservation:** Boost applies force strictly along the chassis forward axis when `groundedWheels >= 2`, `!wantsReverse`, and `totalSpeed < maxBoostSpeedMps`. Scaled gently by normalized surface traction (`0.72×` ice to `1.0×` compacted snow) so ice stays lively without snapping away normal steering or lateral stiffness constants. Empty-meter gating and reactivation cooldown block spam exploits.
- **Exhaust VFX rig (parented to `RallyTruckModel.bodyGroup`):**
  - Dual layered additive GLSL plasma cones (`#0c6dff → #7ee8ff` outer, `#3ad8ff → #ffffff` inner core) oriented backward along `-Z` with lively vertex flutter.
  - Short expanding ignition ring flash on `nitro.ignited`.
  - Lightweight heat-distortion shimmer sleeve (wavy additive cylinder shell on `HIGH`/`ULTRA` — *honest shader approximation rather than expensive full-screen scene refraction copy*).
  - Dynamic cyan `PointLight` (`intensity: (7.5 + 8.0 * burst) * nitroVisual`, distance `9.5m`) illuminating snow behind the bumper without washing out the tailgate.
  - Additive velocity-trailing cyan/white boost sparks from the pooled `nitroPool`.

---

## 3. Pooled Particle System Architecture

Both `WheelSnowSprayPool` (`NormalBlending`) and `NitroTrailParticlePool` (`AdditiveBlending`) use fixed pre-allocated `Float32Array` attribute buffers (`position`, `aColor`, `aSize`, `aAlpha`, `aSparkle`) inside `THREE.Points` with zero per-frame object allocation:
- Emitted **strictly from live Rapier `wheelContactPoints`** (airborne wheels emit **0** particles).
- Driven by wheel angular velocity, speed, steering angle (front wheels), suspension compression, braking, and smooth physics `driftIntensity`.
- Custom GLSL fragment shader blends wispy cubic-falloff snow puffs (`smoothstep(0.5, 0.02, d)`) with crisp diamond ice/boost sparkles.
- Instantaneous `clearPool()` on `R` reset (`activeParticles === 0`).

### Surface-Specific Behavior ([SURFACE_SPRAY_PROFILES](file:///d:/projects/race%20game/src/config/vfxConfig.ts))

| Surface | Base Rate (/wheel @10m/s) | Particle Size (m) | Lifetime (s) | Sparkle % | Track Tint / Opacity |
|---|---|---|---|---|---|
| `powder-snow` | `44/s` | `0.72 – 1.85` | `0.55 – 1.18` | `14%` | Deep blue-slate rut (`#2d3f59`, `0.52`) |
| `compacted-snow` | `26/s` | `0.48 – 1.25` | `0.34 – 0.68` | `8%` | Subtle compacted rut (`#364961`, `0.38`) |
| `rough-ice` | `18/s` | `0.22 – 0.55` | `0.28 – 0.58` | `46%` | Frosted cyan scrape (`#96d8f5`, `0.28`) |
| `polished-ice` | `12/s` | `0.18 – 0.42` | `0.22 – 0.48` | `58%` | Crisp white skate scratch (`#c4efff`, `0.34`) |

---

## 4. GPU-Friendly Persistent Tire Tracks ([TireTrackSystem.ts](file:///d:/projects/race%20game/src/effects/TireTrackSystem.ts))

- Uses a single bounded GPU ring-buffer quad-strip `BufferGeometry` (`4` independent wheel channels, **`1` draw call total**) aligned flush to Rapier contact points and normals (`+0.04m` lift + `polygonOffset`).
- Width matches `APEX-X` tires (`0.42m`); shader draws dual lug grooves across track width and fades out smoothly over `uFadeDuration` (`18s–48s` per tier).
- Rear tracks render bolder (`1.0×` vs `0.62×` front) and intensify strongly with longitudinal slip, braking, and drifting.
- Breaks cleanly across airborne gaps and teleports (`> 4.2m`); clears instantaneously on `R` reset.
- Fixed VRAM memory (e.g., `MEDIUM`: `480 × 4 = 1,920` segments = **`345 KB`**).

---

## 5. Quality Profile VFX Budgets

| Tier | Spray Pool | Nitro Pool | Track Segs (4 wheels) | Track Fade | Lake Ice Dust | Headlight Cones | Heat Shimmer | Exhaust Light | Shake Scale | Cull Dist |
|---|---|---|---|---|---|---|---|---|---|---|
| `LOW` | `180` | `60` | `880` (`220/w`) | `18s` | `0` | OFF | OFF | OFF | `0.50×` | `85m` |
| `MEDIUM` | `600` | `180` | `1,920` (`480/w`) | `26s` | `90` | ON | OFF | ON | `0.85×` | `130m` |
| `HIGH` | `1,200` | `320` | `3,600` (`900/w`) | `36s` | `180` | ON | ON | ON | `1.00×` | `180m` |
| `ULTRA` | `2,000` | `500` | `5,600` (`1400/w`) | `48s` | `320` | ON | ON | ON | `1.15×` | `240m` |

---

## 6. Known Limitations & Honest Approximations

- **Heat distortion:** Implemented as a lightweight animated additive wavy sleeve behind exhaust tips rather than a full-screen background distortion copy pass, avoiding extra render-target bandwidth on 6 GB laptop GPUs.
- **Headlight volumetric cones:** Soft Fresnel-faded additive cones (`Polar Twilight` `0.14`, `Golden Sunset` `0.085`, `Crisp Sunrise` `0.05`) rather than shadow-mapped ray-marched participating media.
- **Hardware benchmark status:** Primary reference target is `1920×1080 @ 60 FPS` on `RTX 3050 6GB Laptop GPU`; automated Chrome ran on `Intel(R) UHD Graphics` (`MEDIUM`), so discrete-GPU benchmarking remains pending.
- **Gameplay video capture:** Still PNG captures were verified across all 9 required audit views; automated WebM gameplay recording was omitted to keep CI runtimes lean and deterministic.
