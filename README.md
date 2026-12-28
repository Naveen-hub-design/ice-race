# ICEBOUND — Extreme Ice Racing

**Version:** `1.0.0` (Milestone 10 Release Candidate)  
**Stack:** Three.js (`0.188.0`, WebGL2 + custom GLSL) · TypeScript (`5.9`) · Vite (`8.4.6`) · Rapier 3D (`0.21.0`) · Vitest (`5.1.2`) · Playwright (`1.66.1`)

ICEBOUND is a standalone 3D alpine off-road ice racing game featuring a deterministic domain-warped mountain valley, real planar-reflected frozen lake with parallax ice cracks, cascaded shadow maps (CSM), dynamic weather & day-lighting transitions, Rapier 3D raycast vehicle physics across 4 snow/ice surfaces, 3 distinct vehicles with live Garage customization, nitro boost & pooled VFX, autonomous AI racing opponents, procedural Web Audio synthesis, persistent progression & achievements, and a scalable LOW/MEDIUM/HIGH/ULTRA rendering pipeline.

---

## Setup & Commands

```bash
npm install
npm run dev          # Start Vite dev server (opens Main Menu at /)
npm run build        # Typecheck + production build into dist/
npm run preview      # Preview production bundle on http://127.0.0.1:4173
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run test         # Run all 17 Vitest unit/physics suites
npm run test:e2e     # Run all 11 Playwright E2E suites (Chrome WebGL2)
npm run test:all     # Full typecheck + Vitest + production build + Playwright
```

- **Normal launch (`/`):** Opens the live 3D Main Menu (`Play`, `Quick Race`, `Time Trial`, `Garage`, `Vehicle Selection`, `Settings`, `Records`, `Credits`).
- **Developer free-run route (`/?freerun=1`):** Bypasses the Main Menu directly into Time Trial free-drive on the alpine circuit.

---

## Controls

| Input | Action |
|---|---|
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / Reverse |
| `A` / `←` · `D` / `→` | Steer Left / Right |
| `Space` | Handbrake / Drift |
| `Shift` | Nitro Boost |
| `R` | Reset Vehicle |
| `C` | Cycle Camera (`Near` / `Far` / `Hood` / `Orbit`) |
| `L` | Toggle Headlights |
| `M` | Toggle Procedural Audio Mute |
| `Esc` | Pause / Resume (or Back inside Menu drawers) |
| `Tab` | Open Race Setup Menu |
| `F` | Toggle Fullscreen |
| `` ` `` (Backquote) | Toggle Debug & Telemetry Panel |
| `1`–`5` | Scene Camera Presets (`Valley`, `Lake`, `Ridge`, `Start`, `Aerial`) |
| `ArrowUp` / `ArrowDown` / `Enter` | Keyboard navigation inside Menu & Garage |

---

## Graphics & Hardware Requirements

- **Minimum (LOW, 1280×720):** WebGL2-capable browser, integrated GPU, 8 GB RAM.
- **Balanced (MEDIUM, 1280×720):** Modern integrated GPU (e.g., Intel UHD Graphics — measured `32.9–47.0 FPS` headless Chrome depending on AI/weather).
- **Recommended Reference Target (HIGH, 1920×1080):** Discrete GPU such as **NVIDIA GeForce RTX 3050 Laptop GPU 6GB** + 16 GB RAM *(native discrete-GPU 60 FPS benchmark pending manual browser run; see `milestone-10-performance-report.md`)*.
- **Ultra (ULTRA):** High-end discrete GPU.
- **Display Presets:** `Auto`, `720p`, `1080p`, `1440p`, `4K` (capped automatically to `1920×1080` on integrated GPUs; internal render scale configurable independently `50%–100%`).

---

## Architecture Overview

```text
src/
  ai/           AIDifficulty, AIDriver, AIRacingLine, AIRacingManager (Rapier-backed AI)
  assets/       AssetPipeline (GLTFLoader, MeshoptDecoder, KTX2/Basis transcoder)
  audio/        VehicleAudioSystem (procedural Web Audio engine/skid/nitro/wind/storm/UI cues)
  config/       Centralized config (engine, display, graphicsProfiles, environment, race,
                settings, vehicle, vehiclesCatalog, vfx, weather)
  core/         Disposable, EventBus, GameLoop (fixed 60 Hz), Logger, PerformanceMonitor, errors
  effects/      TireTrackSystem (bounded ring buffer), VehicleVfxManager (pooled snow/nitro/cones)
  engine/       CameraController (chase/hood/orbit/menu/garage), GameEngine orchestrator
  environment/  AlpineWorldScene, AtmosphereSystem, EnvironmentProps, FrozenLakeSystem,
                VolumetricMistSystem, WeatherSystem (+ M1 FoundationScene reference)
  gameplay/     InputController, LapTracker, NitroSystem, RaceManager (8-state machine)
  materials/    AlpineTerrainMaterial, GlacierIceMaterial, materialQuality (+ M1 SnowSurfaceMaterial)
  physics/      PhysicsEngine (Rapier 3D), ColliderBuilder, SurfaceClassifier, VehiclePhysics
  progression/  SaveSystem (versioned icebound_save_v1), ProgressionManager (6 achievements)
  rendering/    CapabilityDetector, PostProcessingPipeline, QualityManager, RenderBackend,
                ShadowSystem (CSM), WebGL2Backend, shaders/ (+ M1 LightingRig reference)
  terrain/      AlpineTerrain (deterministic domain-warped FBM) (+ M1 TerrainGenerator reference)
  track/        TrackSpline, TrackBuilder (closed-loop 1,022m alpine circuit)
  ui/           DebugPanel, DrivingHud, ErrorOverlay, GameShell, LoadingScreen, MainMenuHub,
                RaceOverlays, styles.css
  utils/        math, noise
  vehicles/     RallyTruckModel (shared merged-geometry 3-variant builder + customization + LOD)
```

---

## Asset Licensing

- **Original procedural content:** All terrain, track, mountain, glacier, rock, pine, vehicle geometry, liveries, snow/ice textures, GLSL shaders, tire tracks, VFX particles, UI icons, and Web Audio synthesizer cues are **100% original procedural code** created for ICEBOUND — zero third-party models, textures, or copyrighted audio files.
- **Open-source runtime dependencies:**
  - `three` (`0.188.0`) — MIT License
  - `@dimforge/rapier3d-compat` (`0.21.0`) — Apache-2.0 License
  - `meshoptimizer` (`1.3.0`, dev/asset tooling parity; Three.js bundles `MeshoptDecoder`) — MIT License
- **Dev/test dependencies:** `typescript` (Apache-2.0), `vite` (MIT), `vitest` (MIT), `@playwright/test` (Apache-2.0).

---

## Known Limitations

1. **Discrete RTX 3050 benchmark pending:** Automated headless Chrome runs exclusively on `Intel(R) UHD Graphics`. Native discrete-GPU `1920×1080 @ 60 FPS` measurement requires a manual visible browser run with high-performance GPU selected.
2. **Single racing circuit:** `RACE_EVENTS` ships with 1 closed-loop alpine circuit (`Alpine Valley Open`, `1,022m`), structured cleanly for future tracks.
3. **Browser VSync:** WebGL browsers lock presentation via `requestAnimationFrame`; the VSync setting is persisted and labeled `VSync (Browser rAF Sync)`.
4. **Background music:** Procedural engine, tire, nitro, wind, snowstorm, weather-transition, race, and UI cues are implemented; continuous background music stems are intentionally omitted (zero unlicensed audio).
5. **Rendering approximations:** God rays use screen-space radial marching, mist/ridge gusts use wind-advected FBM/billboard sheets, snow accumulation uses atmospheric haze/lighting shifts without terrain mesh rebuilding, and glacier SSS uses a shader-based transmission approximation.
6. **Legacy M1 files preserved:** `FoundationScene.ts`, `LightingRig.ts`, `SnowSurfaceMaterial.ts`, and `TerrainGenerator.ts` remain in-repo for historical reference (`TerrainGenerator.ts` is directly covered by `tests/unit/terrainAndNoise.test.ts`).

---

## Release Checklist

- [x] `tsc --noEmit` — 0 errors
- [x] Vitest — 17/17 files, 73/73 tests passing
- [x] `vite build` — clean production bundle (`dist/`)
- [x] Playwright E2E — 11/11 suites (`Display`, `M1`–`M10`) passing with 0 console/page errors
- [x] Visual audit — 720p & 1080p screenshots inspected across Menu, Garage, Racing, Weather, AI, Nitro/Drift, Results, Settings & Debug
- [x] Corrupt save recovery, export/import, unlock gates & WebGL2 context-loss recovery verified
- [ ] Manual RTX 3050 6GB `1080p @ 60 FPS` discrete-GPU verification (pending)
- [ ] Manual Git commit / tag / release approval (not performed automatically)
"# ice-race" 
