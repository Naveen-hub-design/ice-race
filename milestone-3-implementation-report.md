# ICEBOUND — Extreme Ice Racing
## Milestone 3 (M3): Implementation Report

**Project Root:** `D:\projects\race game`
**Date:** 2026-12-27
**Version:** `0.3.0` (`M3`)
**Status:** Complete — Ready for Review (awaiting approval before M4)

---

## 1. Initial Architecture Inspection Summary

Before implementing M3, all existing material and shader modules were inspected:
- `AlpineTerrainMaterial.ts` (M2): CSM-chained `MeshStandardMaterial` with slope/elevation rock blending, single-scale sastrugi normal perturbation, sparkle, and basic ridge SSS. **Gap:** Needed domain-warped multi-scale snow, 3-frequency directional normal mapping, calibrated dielectric roughness anchors, and profile-specific shader variants.
- `SnowSurfaceMaterial.ts` (M1 legacy foundation): Retained untouched for M1 foundation compatibility; unused by the active M2/M3 `AlpineWorldScene`.
- `FrozenLakeSystem.ts` (M2): Real `Reflector` planar lake with oblique clip plane, 6-step Voronoi cracks, and throttled updates. **Gap:** Needed branching dual-scale fractures, dark internal crack cavities, blue subsurface crack edges, dielectric roughness-attenuated Schlick Fresnel (`F0 ≈ 0.018`), and profile-scaled step counts (`0`/`3`/`6`).
- `TrackBuilder.ts` (M2): Ribbon material with basic tread tint and roughness. **Gap:** Needed shared noise library, multi-layer snow/shoulder/polished-ice roughness calibration, and distance-faded grain normals.
- `EnvironmentProps.ts` (M2): Plain `MeshPhysicalMaterial` for glaciers and basic normal-Y snow caps for rocks. **Gap:** Needed dedicated `GlacierIceMaterial` with thickness-proxy backlit SSS and organic rock grain + base snow collars.

No existing terrain geometry, track spline, `Reflector` planar pass, or `CSM` shadow system was rebuilt — all M3 work cleanly extends M2.

---

## 2. Implemented M3 Modules & Techniques

### New Modules
1. [iceboundNoise.glsl.ts](file:///d:/projects/race%20game/src/rendering/shaders/iceboundNoise.glsl.ts) — Shared, prefix-safe (`ib_*`, avoiding Three.js r188 `luminance()` collisions), NaN-guarded GLSL snippet library:
   - `ib_hash21`, `ib_hash22`, `ib_noise2`, `ib_fbm`, `ib_ridged`, `ib_domainWarp`
   - `ib_voronoiEdge` (cellular edge distance + cell ID for angular ice cracks)
   - `ib_fresnelSchlickRoughness` (dielectric Fresnel attenuated by perceptual roughness)
2. [materialQuality.ts](file:///d:/projects/race%20game/src/materials/materialQuality.ts) — Centralized physical roughness constants (`MATERIAL_ROUGHNESS`) and profile-specific shader variant resolver (`resolveMaterialShaderVariant`):

   | Tier | Octaves | Normal Layers | Crack Parallax | Branch Cracks | Glacier SSS | Sparkle | Blur | Complexity Score |
   | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
   | `LOW` | 2 | 1 | 0 (off) | OFF | OFF | OFF | OFF | 35 |
   | `MEDIUM` | 3 | 2 | 3 steps | OFF | ON | OFF | ON | 103 |
   | `HIGH` | 4 | 3 | 6 steps | ON | ON | ON | ON | 189 |
   | `ULTRA` | 5 | 3 | 6 steps | ON | ON | ON | ON | 199 |

3. [GlacierIceMaterial.ts](file:///d:/projects/race%20game/src/materials/GlacierIceMaterial.ts) — Custom `MeshPhysicalMaterial` + `onBeforeCompile` for glacier spires & ice boulders:
   - Beer-Lambert-inspired height/taper thickness proxy (`exp(-thickness * 1.45)`) darkening deep bases toward cobalt while backlighting thinner upper facets in cyan/warm sun scatter.
   - Variable glacial roughness (`0.14–0.36`), frost bands, top-facing snow shelf dusting (`0.78`), dielectric Fresnel (`F0 = 0.018`), and distance attenuation (`140m–520m`).

### Extended Modules
4. [AlpineTerrainMaterial.ts](file:///d:/projects/race%20game/src/materials/AlpineTerrainMaterial.ts) — Upgraded CSM-chained shader (`v3`):
   - Domain-warped multi-scale procedural snow eliminating repetition.
   - **3-frequency directional normal mapping** (macro wind-carved sastrugi ridges, medium snow deformation & granite relief, fine close-up crystalline grain), each gated by `uNormalLayers` and smoothly distance-faded.
   - Calibrated dielectric roughness: powder snow (`0.84–0.94`), compacted snow (`0.52–0.68`), rough shore ice (`0.28–0.44`), granite (`0.78–0.93`).
   - Organic slope + domain-warped noise transitions between snow, compacted track shoulders, shore ice, and stratified granite cliffs with crevice snow ledges.
   - Roughness-attenuated dielectric Fresnel edge tint and jittered micro-crystal sparkle glints.
5. [FrozenLakeSystem.ts](file:///d:/projects/race%20game/src/environment/FrozenLakeSystem.ts) — Upgraded `IceboundFrozenLakeShaderV3` on the existing `Reflector`:
   - Multi-scale branching Voronoi ice fractures (`ib_iceFractureField`) with noise-modulated variable width.
   - **Bounded midpoint-sampled parallax depth** (`0.20` max offset, quadratic depth attenuation) eliminating grazing-angle slicing bands while preserving crisp internal cavities and blue/cyan subsurface fracture edges.
   - Dielectric Schlick Fresnel (`F0 ≈ 0.018`) attenuated by local ice roughness (`0.09` polished mirror vs `0.44` rough frosted ice vs `0.84` snowy shoreline) so ice never looks metallic.
6. [TrackBuilder.ts](file:///d:/projects/race%20game/src/track/TrackBuilder.ts) — Upgraded `icebound-track-surface-v3`:
   - Shared noise core separating compacted racing snow (`0.52–0.68`, longitudinal tire-rut streaks), matte powder shoulders (`0.84–0.94`), and polished lake-deck ice (`0.09–0.28`), plus distance-faded grain normals.
7. [EnvironmentProps.ts](file:///d:/projects/race%20game/src/environment/EnvironmentProps.ts) — Switched ice boulders & glacier spires to `GlacierIceMaterial`, upgraded rock material with FBM granite grain, noise-broken snow caps, and base snow collars blending rocks into surrounding drifts. Added `getShowcaseAnchor()` for in-world material close-ups.
8. [CameraController.ts](file:///d:/projects/race%20game/src/engine/CameraController.ts), [GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts), [DebugPanel.ts](file:///d:/projects/race%20game/src/ui/DebugPanel.ts), [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) — Added 5-view **Material Showcase** row (`Snow`, `Track`, `Ice`, `Glacier`, `Rock`) alongside the 5 scene cameras, plus live parallax step & branching indicators in the debug panel.

---

## 3. Actual vs Approximate Effects (Honest Technical Summary)

| Effect | Classification | Details |
| --- | --- | --- |
| Planar lake reflections | **Actual** | Mirrored reflection camera + oblique clip plane (`HalfFloatType` `Reflector`), throttled by profile |
| Cascaded shadow maps | **Actual** | `Three.js CSM` (`2/3/4` cascades, practical splits, fade, texel snapping) |
| Dielectric Fresnel | **Analytical PBR** | Schlick Fresnel (`IOR 1.31 → F0 = 0.018`) with roughness attenuation |
| Roughness mapping | **Physically anchored** | Calibrated perceptual roughness ranges per surface feeding Three.js GGX BRDF |
| Multi-scale snow normals | **Procedural finite-difference** | 3-frequency height perturbation converted to view-space normals (distance-faded) |
| Ice crack depth | **Bounded parallax approximation** | Midpoint-sampled ray-offset Voronoi field (max 6 steps, `0.20` offset); not true 3D volumetric refraction |
| Glacier SSS | **Shader approximation** | Height/taper thickness proxy + Beer-Lambert exponential attenuation + view-vs-sun backlighting; **not** ray-traced or screen-space physical subsurface scattering |
| Rock base snow collar | **Local-height blend** | Smooth bottom-edge vertex-height snow blend; no dynamic contact accumulation map |

---

## 4. Known Limitations

- **Discrete RTX 3050 Verification Pending:** Automated Playwright runs execute on the integrated `Intel(R) UHD Graphics` adapter (`32–42 FPS` in M3). Locked `60 FPS` on `HIGH` against the discrete `RTX 3050 6GB Laptop GPU` remains to be measured interactively.
- **No Dynamic Tire Deformation:** Snow and compacted track ruts are procedural static relief; real-time dynamic vehicle track deformation belongs to M5+/M6.
- **M1 Legacy Material:** `SnowSurfaceMaterial.ts` remains available for reference/M1 tests and is not active in the M3 alpine world.
- **Rock Showcase Framing:** Because `getShowcaseAnchor('rock')` picks the first valid valley rock near the frozen basin, the `Rock` showcase angle frames both ice boulders, glacier spire, and shoreline rock transitions together.
