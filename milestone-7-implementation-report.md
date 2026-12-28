# ICEBOUND — Milestone 7 Implementation Report
## AI Racing, Race Management and Competition

**Status:** Complete (awaiting user approval before M8)  
**Engine Version:** `0.7.0` (`M7`)  
**Primary Reference Target:** `1920×1080 @ 60 FPS` on `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (16 GB RAM) — *discrete GPU benchmarking pending; automated verification executed on `Intel(R) UHD Graphics` integrated GPU (`MEDIUM` auto-tier)*.

---

## 1. Files Created & Modified

### Created
- [src/config/raceConfig.ts](file:///d:/projects/race%20game/src/config/raceConfig.ts) — `AI_DIFFICULTY_PROFILES`, 5-driver `AI_ROSTER` (`Arctic Red`, `Glacier Blue`, `Obsidian Black`, `Frost Emerald`, `Solar Amber`), championship-ready `RACE_EVENTS` registry, `AI_LIMITS_BY_TIER`, `COUNTDOWN_CONFIG`, and staggered `buildStartingGridSlots()`.
- [src/gameplay/RaceManager.ts](file:///d:/projects/race%20game/src/gameplay/RaceManager.ts) — Deterministic 8-state machine (`MENU`, `LOADING`, `GRID`, `COUNTDOWN`, `RACING`, `PAUSED`, `FINISHED`, `RESULTS`) with strict `VALID_TRANSITIONS` guard, false-start control lock, progress-based ranking, simultaneous-finish ordering, audio cue queue, and real `RaceResultsSnapshot`.
- [src/ai/AIDifficulty.ts](file:///d:/projects/race%20game/src/ai/AIDifficulty.ts) — Resolves `easy / normal / hard` behavioral profiles + individual driver biases.
- [src/ai/AIRacingLine.ts](file:///d:/projects/race%20game/src/ai/AIRacingLine.ts) — Precomputed curvature, corner limits, and surface-grip-aware ideal target speed graph built once from `TrackSpline` + `AlpineTerrain`.
- [src/ai/AIDriver.ts](file:///d:/projects/race%20game/src/ai/AIDriver.ts) — Autonomous staggered driver (`~12.5 Hz` near, `~6 Hz` distant `>180m`) handling lookahead steering, curvature braking, ice grip lift, overtaking lane shifts, collision avoidance, and stuck-recovery reversing.
- [src/ai/AIRacingManager.ts](file:///d:/projects/race%20game/src/ai/AIRacingManager.ts) — Spawns `0..5` AI opponents backed by **real Rapier 3D dynamic rigid-body collision hulls** (`COLLISION_LAYERS.VEHICLE`), reuses existing `LapTracker`, drives physics-compatible velocity/lateral-slip dynamics, and animates wheel spin, steer, pitch/roll, headlights, and brake/reverse lights.
- [src/ui/RaceOverlays.ts](file:///d:/projects/race%20game/src/ui/RaceOverlays.ts) — Polished **Race Menu** (`Quick Race` / `Time Trial`, `1/3/5 AI`, `Easy/Normal/Hard`, `1/2/3 Laps`, Event pill) and **Race Results** modal built purely from real race telemetry.
- [tests/unit/m7RaceAndAi.test.ts](file:///d:/projects/race%20game/tests/unit/m7RaceAndAi.test.ts) — 7 unit & live Rapier AI integration tests.
- [tests/e2e/icebound-m7.spec.ts](file:///d:/projects/race%20game/tests/e2e/icebound-m7.spec.ts) — Full interactive M7 E2E suite + 11 visual captures.

### Modified
- [src/gameplay/LapTracker.ts](file:///d:/projects/race%20game/src/gameplay/LapTracker.ts) — Extended (reused by both player & AI!) with sustained **wrong-way detection** (`dot < -0.45 && speed > 2.4` for `> 0.55s`), `wasLapCompletedThisTick()`, and sequential anti-skip enforcement.
- [src/vehicles/RallyTruckModel.ts](file:///d:/projects/race%20game/src/vehicles/RallyTruckModel.ts) — Added optional `livery?: VehicleLivery` paint/stripe/trim identity support (preserving player's Arctic White default) and Node-safe `DataTexture` fallback inside `createChassisAoTexture()`.
- [src/physics/VehiclePhysics.ts](file:///d:/projects/race%20game/src/physics/VehiclePhysics.ts) — Added `COLLISION_LAYERS.VEHICLE` to player chassis collision mask for 2-way player↔AI physical collisions (M5 handling math untouched).
- [src/track/TrackBuilder.ts](file:///d:/projects/race%20game/src/track/TrackBuilder.ts) — Added subtle staggered white starting-grid stencil brackets for 6 racers behind the start/finish gantry.
- [src/audio/VehicleAudioSystem.ts](file:///d:/projects/race%20game/src/audio/VehicleAudioSystem.ts) — Added mute-respecting procedural cues: `playCountdownBeep(isGo)`, `playLapCue(isFinalLap)`, `playOvertakeCue()`, `playRaceFinishCue(won)`.
- [src/ui/DrivingHud.ts](file:///d:/projects/race%20game/src/ui/DrivingHud.ts) & [src/ui/styles.css](file:///d:/projects/race%20game/src/ui/styles.css) — Added position badge (`P1/4` or `TT`), `RACE` menu button (fixed `.lap-card { pointer-events: auto; }`), starting countdown lights (`3 · 2 · 1 · GO!`), wrong-way banner, finish banner, opponent proximity pill (`▲ M. Novak · 17m`), pause menu `Restart Race` / `Race Menu`, and overlay styles.
- [src/ui/DebugPanel.ts](file:///d:/projects/race%20game/src/ui/DebugPanel.ts) — Added **`Race & AI`** telemetry section (`Race State`, `Mode / Diff`, `Position`, `AI Count`, `AI Avg Spd`, `AI OT / Rec`, `Wrong Way`, `Countdown`, `Open Race Menu (Tab)`).
- [src/engine/GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts), [src/main.ts](file:///d:/projects/race%20game/src/main.ts), [src/config/engineConfig.ts](file:///d:/projects/race%20game/src/config/engineConfig.ts) — Integrated `RaceManager`, `AIRacingManager`, `RaceOverlays`, `Tab` shortcut, false-start control lock (`{ throttle: 0, brake: 0, handbrake: true }`), countdown/race audio cues, and engine version `0.7.0` (`M7`).

---

## 2. Race State Machine & Boot Strategy

- Supports all 8 explicit states (`MENU`, `LOADING`, `GRID`, `COUNTDOWN`, `RACING`, `PAUSED`, `FINISHED`, `RESULTS`) with `VALID_TRANSITIONS` rejecting invalid jumps and blocking double-starts during `COUNTDOWN` / `RACING`.
- Default boot enters drivable free-run `Time Trial` (`RACING`, 0 AI) so all existing M1–M6 regression tests and visual baselines remain unobstructed. Clicking **`RACE`** (or pressing `Tab`, or Pause → `Race Menu`) launches the full `MENU → GRID → COUNTDOWN → RACING → FINISHED → RESULTS` race loop.
- Countdown runs `3.6s` (`3 → 2 → 1 → GO!`), locking player inputs cleanly with `handbrake: true, brake: 0` (preventing both false starts and accidental reverse gear!).
- Standings sort strictly by finished order → `(lapsCompleted + wrappedSplineProgress)` — never raw Euclidean distance.

---

## 3. AI Racing & Physics Architecture

- **5 distinct drivers:**
  - `K. Lindholm` (*Arctic Red* — aggressive apex hunter, `+0.04` skill bias)
  - `S. Takahashi` (*Glacier Blue* — smooth late-braker, `+0.02` skill bias)
  - `M. Novak` (*Obsidian Black* — steady line holder, `-0.01` skill bias)
  - `A. Bergstrom` (*Frost Emerald* — corner-exit specialist, `0.00` skill bias)
  - `E. Moreau` (*Solar Amber* — inside defender, `-0.04` skill bias)
- **Behavioral difficulty scaling:**
  - `Easy`: `0.72×` speed, `1.38×` braking anticipation, `0.78×` corner speed, `0.35` overtake aggression, `2.2s` recovery delay.
  - `Normal`: `0.87×` speed, `1.12×` braking anticipation, `0.90×` corner speed, `0.65` overtake aggression, `1.5s` recovery delay.
  - `Hard`: `1.00×` speed, `0.94×` braking anticipation, `1.02×` corner speed, `0.92` overtake aggression, `1.0s` recovery delay.
- **Physics compatibility & stability:** AI opponents run real Rapier dynamic collision bodies (`mass = 1650 kg`, `lockRotations()`, CCD enabled, `COLLISION_LAYERS.VEHICLE` colliding 2-way with player, peer AI, barriers, and gantry pillars). Velocity integrates surface-limited acceleration/braking, icy lateral slide damping, and smooth track/terrain ground tracking — never ghosting through the player and never flipping upside down.
- **Profile-aware caps:** `LOW: 3 AI`, `MEDIUM/HIGH/ULTRA: 5 AI`.

---

## 4. Known Limitations & Optimization Opportunities

- **Draw call overhead with 5 AI:** Each `RallyTruckModel` currently renders individual sub-meshes (`~238` draw calls per truck across main + CSM + planar lake passes), pushing `5 AI` to **`1,497` draw calls** (`26.0 FPS` on Intel UHD iGPU `MEDIUM`). Merging static hull/trim meshes per livery (`mergeGeometries`) is an impactful M8 optimization opportunity.
- **Single authored circuit:** `RACE_EVENTS` currently registers `alpine-valley-circuit` (`1022m`) in a modular championship-ready array for future tracks.
- **AI exhaust VFX:** AI trucks animate wheels, steering, headlights, volumetric cones, brake/reverse lights, and body roll/pitch; player-exclusive snow-spray/tire-track/nitro pools remain strictly scoped to the player rig to stay within M6 particle budgets.
- **RTX 3050 benchmark status:** Pending direct measurement on the discrete `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (automated headless Chrome selected `Intel(R) UHD Graphics`).
- **Minor UI polish note:** Results subtitle displays `1 LAPS` instead of singular `1 LAP` when running a 1-lap race.
