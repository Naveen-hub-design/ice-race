# ICEBOUND — Extreme Ice Racing
## Milestone 4 (M4): Implementation Report

**Project Root:** `D:\projects\race game`
**Date:** 2026-12-27
**Version:** `0.4.0` (`M4`)
**Status:** Complete — Ready for Review (awaiting approval before M5)

---

## 1. Initial Inspection Findings

Before editing, all existing lighting, shadow, atmosphere, and post-processing modules were inspected:
- `ShadowSystem.ts` — Working `Three.js CSM` (`mode: 'practical'`, `fade: true`, texel-snapped bounds). Extended `lightFar` (`1800 → 2200`) and `lightMargin` (`160 → 220`), refined `bias`/`normalBias` and shadow distances per profile.
- `AtmosphereSystem.ts` — Procedural HDR sky dome + baked `PMREMGenerator` environment lighting. Preserved untouched.
- `PostProcessingPipeline.ts` — HDR `EffectComposer` with `UnrealBloomPass`, `IceboundColorGradingShader`, `OutputPass`. Extended with screen-space radial god rays pass, highlight preservation knee, and atmosphere-linked split-tone grading.
- `node_modules/three/examples/jsm/postprocessing/` — **Confirmed `GTAOPass` and `SSAOPass` are NOT included in `three@0.188.0`.** Rather than faking a post-processing GTAO pass, M4 implements an honest, zero-haloing combination of instanced soft radial ground contact AO discs (`InstancedContactAO`) and analytical terrain crevice/trough AO.
- `AlpineTerrainMaterial.ts` & `FrozenLakeSystem.ts` & `GlacierIceMaterial.ts` & `materialQuality.ts` — All M3 shaders preserved and extended cleanly without rebuilding.

---

## 2. Implemented M4 Systems

### New Modules
1. [heightFog.glsl.ts](file:///d:/projects/race%20game/src/rendering/shaders/heightFog.glsl.ts) — Closed-form vertical exponential height-fog integral (`ib_heightFogAmount`) with Mie-inspired directional forward sun scattering (`ib_heightFogColor`), NaN-safe horizontal ray fallback (`abs(dy) < 0.01`), and optical depth clamping.
2. [VolumetricMistSystem.ts](file:///d:/projects/race%20game/src/environment/VolumetricMistSystem.ts) — Wind-advected layered FBM horizontal mist sheets drifting over the frozen lake (`0/1/2/3` layers by profile) plus localized cold glacier fog plumes around shoreline glacier clusters (`HIGH`/`ULTRA`), with directional sun scattering tint and distance near-fade.

### Extended Modules
3. [graphicsProfiles.ts](file:///d:/projects/race%20game/src/config/graphicsProfiles.ts) — Added `AtmosphereQualityConfig` (`fogQuality`, `heightFogEnabled`, `godRaysEnabled`, `godRaySamples`: `0/6/10/16`, `lakeMistLayers`: `0/1/2/3`, `glacierFogEnabled`, `aoStrength`: `0/0.18/0.34/0.42`, `contactShadowsEnabled`, `windGustsEnabled`); extended CSM shadow distances (`90/240/360/480m`) with refined `bias`/`normalBias`; tuned `bloomThreshold` (`1.18` `HIGH`, `1.12` `ULTRA`).
4. [environmentConfig.ts](file:///d:/projects/race%20game/src/config/environmentConfig.ts) — Extended all three atmosphere presets (`golden-sunset`, `crisp-sunrise`, `polar-twilight`) with `heightFogBaseY`, `heightFogFalloff`, `sunScatterColor`, `godRayStrength`, `mistTint`, `shadowSplitTint`, and `highlightSplitTint`.
5. [ShadowSystem.ts](file:///d:/projects/race%20game/src/rendering/ShadowSystem.ts) — Expanded `lightFar` (`2200`) and `lightMargin` (`220`) to protect distant mountain shadows from frustum clipping while preserving practical split distribution and texel snapping.
6. [AlpineTerrainMaterial.ts](file:///d:/projects/race%20game/src/materials/AlpineTerrainMaterial.ts) — Integrated height-dependent atmospheric scattering overlay (`ib_heightFogAmount` + `ib_heightFogColor`) and cool-blue analytical snowbank/gully crevice AO scaled by `uAoStrength`.
7. [PostProcessingPipeline.ts](file:///d:/projects/race%20game/src/rendering/PostProcessingPipeline.ts) — Added:
   - `IceboundGodRaysShader` (screen-space radial luminance march, `0/6/10/16` samples, luminance gate `1.35..2.85`, off-screen/behind-camera fade)
   - `IceboundColorGradingShaderV4` (soft-shoulder highlight knee preserving HDR sun/beacon hue before `OutputPass` ACES Filmic curve, live atmosphere-linked cool shadow / warm highlight split toning, contrast, saturation, vignette)
8. [EnvironmentProps.ts](file:///d:/projects/race%20game/src/environment/EnvironmentProps.ts) — Added `InstancedContactAO` radial ground-hugging contact shadow discs under rocks, ice boulders, and glacier spires (`HIGH`/`ULTRA`), plus `getGlacierAnchors()` for localized glacier fog placement.
9. [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) — Integrated `VolumetricMistSystem`, upgraded drifting snow into **3 wind-direction-aware depth/size parallax layers** with localized sinusoidal valley wind gusts and camera-relative toroidal wrapping (`LOW: 320`, `MEDIUM: 900`, `HIGH: 1800`, `ULTRA: 3200`), and exposed `getHeadlightRigSpec()` for future M5/M6 vehicle headlights/nitro bloom without adding fake vehicle effects.
10. [GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts) & [DebugPanel.ts](file:///d:/projects/race%20game/src/ui/DebugPanel.ts) — Wired live sun-screen projection updates, atmosphere color-grading sync, and `Fog / Mist`, `Rays / AO`, and `Snow / Track` telemetry rows.

---

## 3. Actual vs Approximate Effects (Honest Summary)

| Effect | Classification | Technical Details |
| --- | --- | --- |
| Cascaded Shadows (`CSM`) | **Actual** | `Three.js CSM` (`2/3/4` cascades, practical splits, fade, texel snapping, `lightMargin: 220`) |
| Planar Lake Reflections | **Actual** | `Three.js Reflector` mirrored camera + oblique clip plane, throttled per profile |
| Height-Dependent Fog | **Analytical integral** | Closed-form exponential vertical optical depth + forward Mie tint (not ray-marched participating media) |
| Lake Mist & Glacier Fog | **Layered mist sheets** | Wind-advected FBM horizontal translucent layers with soft radial masks & sun scatter tint (not voxel volumetrics) |
| God Rays | **Screen-space approximation** | Radial luminance-gated post-process march (`0/6/10/16` samples); not shadow-map volumetric shafts |
| Ground Contact AO | **Analytical + decal AO** | Terrain trough/gully AO + instanced soft radial contact shadow discs (`GTAOPass` absent from `three@0.188.0`) |
| Headlights & Nitro | **Pipeline-ready only** | `getHeadlightRigSpec()` and HDR bloom knee prepared; no fake vehicle effects added in M4 |

---

## 4. Known Limitations

- **RTX 3050 6 GB Reference Benchmarking Pending:** Automated Playwright runs execute on `Intel(R) UHD Graphics` (`23.7 FPS` at `1080p` `HIGH`, `28.3–36.5 FPS` across default window tiers). Achieving/confirming locked `1080p @ 60 FPS` on the discrete RTX 3050 Laptop GPU requires interactive desktop testing.
- **Full-Resolution God Rays Cost on iGPU:** Lowering sample counts (`14 → 10` on `HIGH`, `8 → 6` on `MEDIUM`, `20 → 16` on `ULTRA`) recovered ~35% FPS on the integrated GPU; moving god rays to a half-resolution render target is a clean future optimization if needed on weaker laptops.
- **M4 Banner Sun Glint:** Under `Crisp Sunrise` (`17.5°` solar elevation behind the camera azimuth), specular sunlight hitting the horizontal start/finish banner still creates a bright flare even after raising `bloomThreshold` to `1.18`.

---

## 5. Next Milestone (M5)

Awaiting review and approval of M4 before proceeding to **M5** (vehicle rigid-body physics integration on Rapier 3D, AWD suspension/drift mechanics, chase camera, and live vehicle testing against the M2 collider bundle and M4 lighting/headlight rig).
