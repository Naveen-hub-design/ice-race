# ICEBOUND — Extreme Ice Racing
## Milestone 1 (M1): Implementation Report

**Project Root:** `D:\projects\race game`
**Date:** 2026-12-27
**Version:** `0.1.0` (`M1`)
**Status:** Complete — Ready for Review (awaiting approval before M2)

---

## 1. Workspace & Hardware Inspection

Before initializing the project, the workspace and host hardware were inspected:

- **Initial workspace state:** Empty directory (`D:\projects\race game`), no existing Git repository or unrelated files. Git was initialized locally on branch `main` (no commits or pushes performed).
- **Runtime toolchain:** Node.js `v24.14.0`, npm `11.9.0`.
- **Host hardware:**
  - **CPU:** 13th Gen Intel(R) Core(TM) i5-13420H (8 cores, 12 logical processors)
  - **RAM:** 16 GB (`16,869,351,424` bytes)
  - **GPUs:**
    - `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (Driver `32.0.16.2147`) — primary target reference hardware
    - `Intel(R) UHD Graphics` (Driver `32.0.101.5972`) — selected by default by Chromium during headless/automated verification
- **Installed browsers:** Google Chrome and Microsoft Edge present.

---

## 2. Technology Stack & Dependencies

All dependencies use stable, mutually compatible versions (zero npm vulnerabilities reported at install):

### Runtime Dependencies
- `three@0.188.0` — WebGL2 3D rendering, `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `OutputPass`, `OrbitControls`, `GLTFLoader`, `KTX2Loader`, `MeshoptDecoder`, `PMREMGenerator`
- `@dimforge/rapier3d-compat@0.21.0` — WASM 3D physics engine (lazy-loaded in its own Vite vendor chunk, prepared for M2 vehicle physics)
- `meshoptimizer@1.3.0` — Meshopt geometry compression support

### Development Dependencies
- `typescript@^5.9.0` — Strict static typing (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`)
- `vite@8.4.6` — Dev server, production bundler, source maps, manual vendor chunking
- `vitest@5.1.2` — Unit test runner (`node` environment)
- `@playwright/test@1.66.1` — Automated Chrome WebGL2 E2E test harness
- `@types/three@0.188.0` & `@types/node@^24.0.0` — Type declarations

See [development-plan.md](file:///d:/projects/race%20game/docs/development-plan.md) for the full M1–M6 roadmap.

---

## 3. Architecture Overview

The project separates core runtime infrastructure, engine orchestration, rendering backends/shaders, environment, terrain, materials, assets, physics, and UI cleanly with zero empty placeholder modules:

```text
src/
├── main.ts                          # Application entry, UI/engine wiring, cleanup
├── core/
│   ├── Disposable.ts                # LIFO DisposableRegistry
│   ├── EventBus.ts                  # Typed publish/subscribe bus
│   ├── GameLoop.ts                  # Fixed-timestep accumulator + rAF loop
│   ├── Logger.ts                    # Scoped logger with ring-buffer history
│   ├── PerformanceMonitor.ts        # Zero-alloc circular buffer FPS / 1% low / stats
│   └── errors.ts                    # Structured EngineError codes & normalizer
├── config/
│   ├── engineConfig.ts              # Centralized loop, camera, governor, asset, debug config
│   ├── environmentConfig.ts         # Sunset, sunrise, twilight presets & terrain basin config
│   └── graphicsProfiles.ts          # LOW / MEDIUM / HIGH / ULTRA profiles & DPR math
├── utils/
│   ├── math.ts                      # clamp, lerp, smoothstep, sunDirectionFromAngles
│   └── noise.ts                     # Deterministic seeded valueNoise2D, fbm2D, ridgedFbm2D
├── rendering/
│   ├── types.ts                     # Backend, capability, pipeline & telemetry types
│   ├── RenderBackend.ts             # IRenderBackend contract (WebGL2 primary, WebGPU-ready)
│   ├── WebGL2Backend.ts             # Three.js WebGL2 renderer, context loss/restore, stats
│   ├── CapabilityDetector.ts        # Honest WebGL2 capability probing & tier recommendation
│   ├── QualityManager.ts            # Manual tier override & adaptive resolution governor
│   ├── PostProcessingPipeline.ts    # EffectComposer (HDR, Bloom, Split-tone Grade, OutputPass)
│   ├── LightingRig.ts               # Directional sun, hemisphere bounce, FogExp2, CSM metadata
│   └── shaders/
│       ├── sky.vert.glsl            # Atmospheric sky dome vertex shader
│       ├── sky.frag.glsl            # Rayleigh/Mie sky, HDR sun disc, cirrus, direct-output parity
│       ├── snowTerrain.vert.glsl    # Procedural terrain vertex shader
│       └── snowTerrain.frag.glsl    # FBM sastrugi normals, snow/ice/rock, parallax cracks, Fresnel, SSS, sparkle, fog
├── environment/
│   ├── AtmosphereSystem.ts          # Sky dome + PMREMGenerator environment map baking
│   └── FoundationScene.ts           # M1 test basin, rock/ice calibration outcrops, beacons, soft snow particles
├── terrain/
│   └── TerrainGenerator.ts          # Deterministic heightfield & BufferGeometry builder
├── materials/
│   └── SnowSurfaceMaterial.ts       # ShaderMaterial wrapper driven by AtmospherePreset & GraphicsProfile
├── assets/
│   └── AssetPipeline.ts             # Real GLTFLoader + MeshoptDecoder + KTX2Loader pipeline
├── physics/
│   └── PhysicsEngine.ts             # Lazy-initialized Rapier 3D WASM world (ready for M2)
├── engine/
│   ├── CameraController.ts          # Damped OrbitControls showcase camera
│   └── GameEngine.ts                # Main lifecycle orchestrator & ResizeObserver controller
└── ui/
    ├── styles.css                   # Frost-glass responsive motorsport UI styling
    ├── LoadingScreen.ts             # Stage-driven loading progress overlay
    ├── ErrorOverlay.ts              # Fatal/WebGL2-unsupported/context-loss overlay
    ├── GameShell.ts                 # Top-left HUD badge (live FPS + tier) & control hint
    └── DebugPanel.ts                # Quality/atmosphere/exposure controls, telemetry & capabilities
```

---

## 4. Key M1 Deliverables Completed

1. **WebGL2 Rendering Backend (`WebGL2Backend`)** — Explicit `webgl2` context creation, `webglcontextlost`/`webglcontextrestored` handling, manual per-frame `renderer.info.reset()` so telemetry captures full frame draw calls/triangles rather than only `OutputPass`.
2. **Backend Extensibility (`IRenderBackend`)** — Clean interface separating rendering backend from scene, materials, environment, and UI so optional WebGPU support can be added without refactoring gameplay systems.
3. **Honest Capability Detection (`CapabilityDetector`)** — Probes only real WebGL2 APIs and extensions (`EXT_color_buffer_float`, `EXT_texture_filter_anisotropic`, `WEBGL_compressed_texture_*`, `WEBGL_debug_renderer_info`, `navigator.deviceMemory`, `navigator.hardwareConcurrency`, `'gpu' in navigator`). Marks masked GPU strings as `'Not exposed by browser'` without spoofing.
4. **Graphics Quality Profiles (`LOW` / `MEDIUM` / `HIGH` / `ULTRA`)** — Reference `HIGH` profile tuned for RTX 3050 Laptop (6 GB VRAM: `2048px` PCF-soft shadows, `maxPixelRatio: 1.5`, motion blur off). `ULTRA` is opt-in. Integrated GPUs default to `MEDIUM`; software renderers default to `LOW`.
5. **Adaptive Quality Governor (`QualityManager`)** — Warmup-guarded, cooldown-protected hysteresis that steps down dynamic resolution scale (`1.0` → `0.75`) before downgrading the active quality tier, with manual override support.
6. **HDR Post-Processing (`PostProcessingPipeline`)** — `EffectComposer` with `HalfFloatType` render target (explicitly falling back to `UnsignedByteType` with status message if float RT support is absent), `UnrealBloomPass`, custom `IceboundColorGradingShader` (split-tone alpine shadows/highlights, contrast, saturation, vignette), and `OutputPass`. When disabled (`LOW`), custom sky & terrain shaders apply inline ACES filmic tone mapping + gamma encoding for visual parity.
7. **Foundation Scene (`FoundationScene`)** — Atmospheric sunset/sunrise/twilight sky dome with PMREM-baked environment lighting, directional sunlight & hemisphere bounce, procedural snow/ice/rock terrain basin, parallax ice cracks, Fresnel reflections, glacier SSS, non-grid sparkle glints, slate alpine granite rocks, faceted glacier ice shards, HDR emissive marker beacons, and soft radial-sprite drifting snow particles.
8. **Asset & Physics Readiness** — Real `AssetPipeline` (`GLTFLoader` + `MeshoptDecoder` + `KTX2Loader`) and lazy `PhysicsEngine` (`@dimforge/rapier3d-compat`, split into a separate vendor chunk so boot stays light).
9. **UI & Diagnostics** — Animated loading screen, error overlay, responsive HUD shell, collapsible diagnostics drawer (`` ` `` key or button) with live FPS, frame ms, 1% low, scale, draw calls, triangles, geometries, textures, viewport, JS heap, capabilities, and pipeline status.

---

## 5. Known Limitations & M1 Boundaries

- **Foundation Scene Scope:** Intentionally provides a sculpted alpine test basin rather than the final racing track, forest/mountain vista, or vehicle assets (scheduled for M2–M3).
- **Cascaded Shadow Mapping (CSM):** Profile metadata defines cascade counts (`1`/`2`/`3`/`4`), while M1 uses a single profile-scaled directional shadow frustum on a transparent `ShadowMaterial` receiver pad across the center basin. Full `Three.js CSM` integration directly inside the custom GLSL terrain shader is scheduled for M2. At very low solar elevation (`Polar Twilight`, `4.5°`), the flat shadow receiver pad can show slight elevation mismatch against foreground dunes; M2's shader-integrated CSM resolves this completely.
- **Planar Lake Reflections:** Reflection budgets and throttling settings are centralized in `GraphicsProfile.reflections`, while actual `Reflector`/planar pass rendering for frozen lakes is scheduled for M2. In M1 the frozen lake uses analytical Fresnel sky reflections matched to the sky dome.
- **Ambient Occlusion & Motion Blur:** M1 includes procedural concavity/slope AO inside the terrain shader; screen-space AO (GTAO/SSAO) and optional `ULTRA` motion blur are deferred to M2/M4.
- **iGPU Selection in Automated Chrome:** Playwright Chrome selected the integrated `Intel(R) UHD Graphics` adapter (`~25–31 FPS` at `HIGH`/`ULTRA` in headless/automated mode). Confirming locked 60 FPS on `HIGH` against the discrete `NVIDIA GeForce RTX 3050 6GB Laptop GPU` requires running interactive Chrome configured for High Performance GPU preference.
- **Bundle Size Warning:** Vite notes `rapier-vendor` (`4.33 MB` raw / `1.67 MB` gzip) exceeds the 1200 kB warning limit because it bundles the Rapier 3D WASM binary. Because it is dynamically imported on demand (`PhysicsEngine.initialize()`), it is **not** downloaded or parsed during M1 startup.

---

## 6. Issues Found & Resolved During Implementation

1. **`OrbitControls.maxTargetDistance` typing (`three@0.188.0`)** — Removed unsupported property; `maxDistance` already bounds showcase orbit range.
2. **`QualityManager` initial cooldown edge case** — Caught by Vitest: initializing `lastAdjustmentTime` to `0` prevented the first post-warmup evaluation at `t = 5s` from advancing `lowFpsStreak`. Changed to `-Infinity`.
3. **GLSL `luminance()` collision (`three@0.188.0`)** — Caught by Playwright Chrome diagnostics: Three.js 0.188 injects a built-in `luminance()` helper into `ShaderMaterial` fragment shaders, causing `IceboundColorGradingShader` to fail compilation and render black. Renamed to `iceboundLuma()`.
4. **`renderer.info.autoReset` telemetry inaccuracy** — With `autoReset = true`, `EffectComposer`'s final `OutputPass` reset stats so only `1` draw call / `1` triangle appeared in telemetry. Switched to manual `resetStats()` before `postProcessing.render()`.
5. **Missing favicon 404** — Added an inline SVG mountain favicon to `index.html`, eliminating the sole browser 404 console error.
6. **Visual polish pass** — Replaced square snow points with soft radial sprites, brightened slate granite rocks, sculpted faceted glacier ice shards, jittered snow sparkle cells to eliminate grazing-angle dot rows, added ACES/sRGB direct-output parity for `LOW`, and shortened the `Scale` telemetry label.

---

## 7. Next Milestone (M2)

With M1 approved, M2 will deliver:
- Multi-kilometer alpine valley & massive snow-covered mountain range heightfield
- Sculpted closed-loop racing track spline with banked corners, frozen lake crossing, and snowbanks
- Full `Three.js CSM` cascaded shadow mapping inside the custom GLSL terrain shader
- Quality-scaled, throttled planar reflections for frozen lakes
- Instanced alpine boulders, glacier arches, and snow-laden trees
- Rapier 3D terrain collider generation
