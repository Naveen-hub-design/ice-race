# ICEBOUND — Extreme Ice Racing: Development Plan

## Project Vision

**ICEBOUND — Extreme Ice Racing** is a standalone cinematic 3D off-road ice racing game built with WebGL2 (extensible toward WebGPU), Three.js, TypeScript, custom GLSL shaders, and Rapier 3D physics. The primary reference hardware target is an **NVIDIA GeForce RTX 3050 Laptop GPU (6 GB VRAM) / 16 GB RAM**, scaling gracefully down to integrated and software renderers through explicit quality profiles (`LOW` / `MEDIUM` / `HIGH` / `ULTRA`) and a conservative adaptive resolution governor.

---

## Milestone Roadmap

### M1 — Professional Game Foundation & Rendering Architecture *(Complete)*
- Vite + TypeScript + Three.js + Rapier 3D + Meshopt + KTX2 + Vitest + Playwright workspace
- Modular architecture (`core`, `engine`, `rendering`, `rendering/shaders`, `environment`, `terrain`, `materials`, `physics`, `assets`, `ui`, `config`, `utils`)
- Backend-agnostic `IRenderBackend` contract with `WebGL2Backend` baseline
- Honest GPU/WebGL2 `CapabilityDetector` (no spoofed GPU strings when masked)
- Centralized `LOW`/`MEDIUM`/`HIGH`/`ULTRA` profiles and `QualityManager` adaptive governor
- `PostProcessingPipeline` (`EffectComposer` HDR target, `UnrealBloomPass`, split-tone color grading, vignette, `OutputPass` filmic tone mapping) with explicit fallback reporting
- `LightingRig`, `AtmosphereSystem` (sunset/sunrise/twilight sky dome + baked PMREM env map), custom GLSL procedural snow/ice/rock terrain shader (FBM normal perturbation, roughness variation, parallax ice cracks, Fresnel, glacier SSS, sparkle glints, exponential distance fog)
- `PerformanceMonitor`, fixed-timestep `GameLoop`, loading screen, error overlay, responsive HUD shell, and collapsible diagnostics panel
- Automated unit tests (Vitest) and browser E2E verification (Playwright in Chrome)

### M2 — Alpine World, Track Spline & Multi-Cascade Shadows
- Large-scale alpine valley heightfield with massive snow-covered mountain ranges & distant ridge LOD
- Closed Catmull-Rom racing circuit spline sculpted directly into terrain (banked corners, ice lake crossing, jumps, snowbanks)
- Full **Cascaded Shadow Mapping** (`Three.js CSM`) integrated with custom GLSL terrain shader
- **Planar reflections** for frozen lakes with quality scaling, update throttling, and distance fade
- Natural glacial arches, snow-covered basalt boulders, pine/alpine flora instancing (`InstancedMesh`)
- Heightfield / trimesh collider export into `PhysicsEngine` (Rapier 3D)

### M3 — Vehicle Asset, Arcade-Sim Physics & Camera System
- Detailed original off-road ice racing vehicle GLB optimized with Meshopt + KTX2
- Rapier 3D raycast vehicle suspension, AWD torque split, surface-dependent friction (powder snow vs. glacier ice vs. packed track vs. rock)
- Drift mechanics, counter-steer stability assist, handbrake, and nitro boost
- Dynamic chase camera (speed-based FOV, look-ahead, subtle banking, suspension bump response) + orbit/replay camera modes

### M4 — Vehicle & Environmental VFX
- Headlights (volumetric cone/spotlights on twilight preset), brake lights, reverse lights
- Nitro exhaust glow & heat-distortion refraction pass
- GPU-friendly pooled snow spray, rooster-tails, and tire-track decals capped by `ParticleBudgetConfig`
- Enhanced wind-driven blowing snow and low-altitude valley mist sheets
- Screen-space motion blur toggleable only on `ULTRA` when frame budget permits

### M5 — Gameplay Loop, AI Opponents & Audio
- Start/finish gates, checkpoint timing, lap/split/best-time telemetry, race countdown & finish screen
- Racing-line AI opponents with rubber-banding & snow spray interaction
- Procedural Web Audio engine: engine RPM synthesis, turbo/nitro whine, tire ice-scrape/snow-crunch layers, alpine wind bed

### M6 — Polish, Optimization & Release Packaging
- Profiling pass targeting locked 60 FPS on RTX 3050 Laptop (`HIGH`), 30+ FPS on integrated (`MEDIUM`)
- Shader compile warmup, asset caching, KTX2 Basis transcoder bundling verification (`public/basis/`)
- Optional WebGPU backend implementation against `IRenderBackend` (evaluated against Three.js WebGPU maturity)
- Accessibility options, keybind remapping, fullscreen toggle, and production release checks

---

## Dependency Documentation

### Runtime Dependencies
| Package | Version | Purpose |
| --- | --- | --- |
| `three` | `0.188.0` | Core WebGL2 3D rendering engine, `EffectComposer`, loaders, controls |
| `@dimforge/rapier3d-compat` | `0.21.0` | WASM 3D physics engine (lazy-initialized in `PhysicsEngine` for M2+) |
| `meshoptimizer` | `1.3.0` | Companion package for Meshopt GLB/GLTF geometry compression |

### Development Dependencies
| Package | Version | Purpose |
| --- | --- | --- |
| `typescript` | `^5.9.0` | Strict static typing (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`) |
| `vite` | `8.4.6` | Fast dev server, ES module bundling, manual vendor chunking |
| `vitest` | `5.1.2` | Fast Node-based unit test runner |
| `@playwright/test` | `1.66.1` | End-to-end automated Chrome browser verification |
| `@types/three` | `0.188.0` | TypeScript declarations matching `three@0.188.0` |
| `@types/node` | `^24.0.0` | Node globals/modules for config files |
