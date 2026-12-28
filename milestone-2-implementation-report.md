# ICEBOUND — Extreme Ice Racing
## Milestone 2 (M2): Implementation Report

**Project Root:** `D:\projects\race game`
**Date:** 2026-12-27
**Version:** `0.2.0` (`M2`)
**Status:** Complete — Ready for Review (awaiting approval before M3)

---

## 1. Overview

M2 extends the approved M1 foundation architecture into a large, cohesive **1,600 m × 1,600 m** alpine valley environment (with a **2,800 m × 2,800 m** low-detail horizon mountain skirt LOD), a **1,022 m** closed-loop carved racing circuit, **real Cascaded Shadow Mapping** (`Three.js CSM`), a **real planar-reflected frozen lake** (`Reflector` with oblique clip plane and Lake Baikal–style parallax Voronoi cracks), deterministic `InstancedMesh` alpine props, and Rapier 3D collision descriptors. No M1 core abstractions were rebuilt; all rendering backend, capability detection, quality profile, post-processing, and telemetry systems remain intact.

---

## 2. New & Updated Modules

### New M2 Modules
- [TrackSpline.ts](file:///d:/projects/race%20game/src/track/TrackSpline.ts) — Closed centripetal `CatmullRomCurve3` circuit (`1,022 m`, `18 m` drivable width, `5.5 m` shoulders), automatic corner banking (suppressed on flat ice), surface classification (`snow`, `ice`, `mixed`), start/finish + 4 sector checkpoints, left/right boundary polylines, and broad-phase spatial hash grid for fast terrain carving & prop rejection.
- [TrackBuilder.ts](file:///d:/projects/race%20game/src/track/TrackBuilder.ts) — Closed-loop track ribbon mesh (tire-rut darkening, edge berms, glacial ice deck transition, custom `onBeforeCompile` snow grain & ice roughness shader), start/finish cyan/amber gantry arch, 4 checkpoint portals, glowing start-finish line strip, and exact gantry pillar obstacle anchors.
- [AlpineTerrain.ts](file:///d:/projects/race%20game/src/terrain/AlpineTerrain.ts) — Deterministic seeded domain-warped FBM + ridged multifractal mountain generator producing soaring asymmetric peaks (`> 190 m` hero sunset massif + flanking ridge), carved organic frozen lake basin, carved track bed with raised snowbank lips, inner high-res playable mesh, and outer low-density skirt LOD.
- [AlpineTerrainMaterial.ts](file:///d:/projects/race%20game/src/materials/AlpineTerrainMaterial.ts) — `MeshStandardMaterial` chained cleanly onto `CSM`'s `onBeforeCompile` hook for full cascaded shadows + PMREM IBL + `FogExp2`, plus custom GLSL snow/compact-drift/stratified-granite/shore-ice separation, distance-faded finite-difference sastrugi wind ripples, glacier SSS rim glow, and jittered snow micro-sparkle glints.
- [ShadowSystem.ts](file:///d:/projects/race%20game/src/rendering/ShadowSystem.ts) — Real **Three.js `CSM`** manager (`mode: 'practical'`, `fade: true`, texel-snapped projection stability) scaling across profiles (`MEDIUM`: `2×1024px / 210m`, `HIGH`: `3×2048px / 320m`, `ULTRA`: `4×4096px / 420m`). Cleanly falls back to a non-shadow-casting `DirectionalLight` on `LOW`.
- [FrozenLakeSystem.ts](file:///d:/projects/race%20game/src/environment/FrozenLakeSystem.ts) — Real **planar reflection** system built with `Three.js Reflector` (mirrored camera + oblique clip plane) and a custom GLSL shader featuring Lake Baikal–style angular Voronoi cellular cracks with parallax depth (capped at 6 steps for GPU efficiency), frosted-snow blur variation, Schlick Fresnel blending, shoreline transition feathering, exponential fog, and performance-aware update throttling (`updateIntervalFrames`: `ULTRA=1`, `HIGH=2`, `MEDIUM=4`, `LOW=disabled`) + distance culling + `shadowMap.autoUpdate` suppression during reflection sub-passes.
- [EnvironmentProps.ts](file:///d:/projects/race%20game/src/environment/EnvironmentProps.ts) — Deterministic seeded `InstancedMesh` population with zero grid patterns: snow-capped alpine granite boulders (4-directional slope rejection + deep ground seating), ice boulders, faceted glacier spires, smooth radial tucked-skirt snow drift mounds, clustered 4-tier snow-dusted alpine pines, and glowing trackside marker bollards.
- [ColliderBuilder.ts](file:///d:/projects/race%20game/src/physics/ColliderBuilder.ts) — Pure deterministic Rapier 3D collision bundle generator (`COLLISION_LAYERS` bitmasks for `TERRAIN`, `TRACK`, `LAKE`, `BOUNDARY`, `OBSTACLE`, `VEHICLE` reserved for M5), generating column-major heightfield, lake low-friction slab, continuous left/right boundary walls, and obstacle cylinder colliders, plus `attachWorldCollidersToRapier()` helper.
- [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) — Unified M2 scene orchestrator handling atmosphere presets, CSM re-binding across quality switches, terrain LOD, lake reflections, props, infinite camera-centered soft drifting snow, and world telemetry.

### Updated Existing Modules
- [environmentConfig.ts](file:///d:/projects/race%20game/src/config/environmentConfig.ts) — Added `ALPINE_WORLD_CONFIG` and tuned long-distance exponential fog density for the `2.8 km` valley visibility range.
- [graphicsProfiles.ts](file:///d:/projects/race%20game/src/config/graphicsProfiles.ts) — Added `PropDensityConfig` (`rockCount`, `iceBoulderCount`, `glacierCount`, `snowMoundCount`, `pineTreeCount`, `markerInterval`, `lodDistance`), expanded CSM shadow distances (`210m` / `320m` / `420m`), and enabled throttled planar lake reflections on `MEDIUM` (`0.45x / 4f`), `HIGH` (`0.65x / 2f`), and `ULTRA` (`1.0x / 1f`).
- [engineConfig.ts](file:///d:/projects/race%20game/src/config/engineConfig.ts) — Bumped version to `0.2.0` (`M2`), extended camera `far` to `4200m`, and tuned hero valley framing.
- [AtmosphereSystem.ts](file:///d:/projects/race%20game/src/environment/AtmosphereSystem.ts) — Expanded sky dome radius from `900m` to `2600m` to enclose the outer alpine mountain skirt cleanly.
- [CameraController.ts](file:///d:/projects/race%20game/src/engine/CameraController.ts) — Added 5 showcase camera presets (`1` Valley, `2` Lake, `3` Ridge, `4` Start, `5` Aerial).
- [GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts), [DebugPanel.ts](file:///d:/projects/race%20game/src/ui/DebugPanel.ts), [GameShell.ts](file:///d:/projects/race%20game/src/ui/GameShell.ts), [styles.css](file:///d:/projects/race%20game/src/ui/styles.css), [main.ts](file:///d:/projects/race%20game/src/main.ts) — Wired `AlpineWorldScene`, camera preset controls (`1`–`5`), real CSM telemetry, real planar lake telemetry, prop/collider counts, and LOD distance display.

---

## 3. Technical Approximations (Documented Honestly)

- **CSM Cascade Re-binding:** Switching between shadow-enabled tiers cleanly recreates the affected terrain/track/prop shader materials so `CSM` defines (`USE_CSM`, `CSM_CASCADES`, `CSM_FADE`) and custom `onBeforeCompile` hooks remain safely synchronized without clobbering each other.
- **Outer Mountain Skirt LOD:** The distant `2.8 km` perimeter ring uses a static lower-density `64×64` heightfield pushed `-18m` beneath the inner terrain footprint rather than continuous dynamic clipmaps/quadtree tessellation.
- **Frozen Lake Reflections:** Uses real planar camera reflection (`HalfFloatType` `WebGLRenderTarget`, `multisample: 0`, oblique clip plane) throttled per profile; `LOW` disables the reflection sub-pass and uses an analytical Fresnel sky gradient (clearly reported in the debug drawer).
- **Physics Readiness:** All static collider descriptors and `attachWorldCollidersToRapier()` are implemented and unit-tested; vehicle rigid bodies and driving dynamics remain intentionally deferred to M5.
- **GPU Target Verification:** Automated Playwright tests executed on `Intel(R) UHD Graphics` (`34–47 FPS` depending on profile). Locked `60 FPS` on the `RTX 3050 6GB Laptop GPU` reference target has **not** yet been claimed or measured interactively on the discrete GPU.

---

## 4. Next Milestone (M3)

Pending your review and approval of M2, the next milestone can focus on hero off-road racing vehicle asset integration (GLTF/GLB + Meshopt + KTX2), refined trackside dressing/barriers, lighting polish, and preparation for chase camera & vehicle effects.
