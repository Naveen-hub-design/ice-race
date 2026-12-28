# ICEBOUND — Extreme Ice Racing
## Milestone 3 (M3): Visual Audit

**Date:** 2026-12-27
**Renderer Verified:** WebGL2 (`ANGLE / Intel(R) UHD Graphics D3D11`, HDR `half-float` `EffectComposer`, `ACESFilmic`)

---

## 1. Inspected Screenshots

### Material Showcase Close-Ups (`HIGH` profile, Golden Sunset)
| Screenshot | Material Focus | Visual Assessment |
| --- | --- | --- |
| `test-results/m3-mat-powder.png` | Powder snow & wind-carved sastrugi | Matte cool-blue shadowed snow, delicate micro-crystal sparkle glints inside tree shadows, crisp CSM shadow edge, zero plastic specular glare, translucent cyan glacier silhouette in background |
| `test-results/m3-mat-track.png` | Compacted racing snow & shoulder transition | Subtle longitudinal racing lane tone, matte powder edges rising cleanly around amber trackside bollards, smooth horizon mountains |
| `test-results/m3-mat-ice.png` | Polished vs rough frozen lake ice | Real planar mirror reflection of sunset sky, peaks, pines, and track bollards; sharp dielectric Fresnel transition; zero metallic blowout |
| `test-results/m3-mat-glacier.png` | Backlit glacier spire | Clear cyan-to-golden-sun translucent backlighting glow through upper tapered facets; darker cold core near base |
| `test-results/m3-mat-granite.png` | Shoreline ice, boulders & slope snow transition | Warm sunlit snow grain rolling into cool blue shadow pockets, translucent faceted ice boulders seated cleanly on snow with snow shelf dusting |

### Lighting Condition Comparison (`frozen-lake`, `HIGH` profile)
| Screenshot | Lighting Preset | Visual Assessment |
| --- | --- | --- |
| `test-results/m3-lake-sunset.png` | Golden Sunset (`11.5°`) | Smooth glassy dark cobalt ice with warm solar reflection strip, real mountain & pine silhouettes, zero parallax slicing stripes |
| `test-results/m3-lake-sunrise.png` | Crisp Sunrise (`17.5°`) | High-contrast bright alpine winter morning; crisp blue sky & snow-peak planar reflections; delicate angular fractures |
| `test-results/m3-lake-twilight.png` | Polar Twilight (`4.5°`) | Deep indigo/rose horizon reflected across dark sapphire lake ice; glowing trackside beacons reflected cleanly |

### M2 vs M3 Baseline Comparison
- `test-results/m3-hero-valley.png` vs `test-results/m2-hero-valley.png` (`HIGH` profile, Golden Sunset):
  - **Improved:** Snow reads noticeably more matte and dimensional (less plastic sheen); glacier spires show rich cyan depth & rim translucency instead of flat grey-blue cones; lake cracks read cleaner with zero discrete parallax stepping bands.
  - **Preserved:** Identical mountain silhouette, start/finish gantry readability, long CSM shadow projection, zero floating rocks, and zero regressions.

---

## 2. Shader Artifact Caught & Fixed During Audit

- **Grazing-Angle Parallax Slicing Stripes (`FrozenLakeSystem.ts`)**
  - *Observation:* The initial M3 lake render showed 6 visible parallel cyan ribbon stripes along wide fracture sidewalls (`wSharp * 3.4` with max parallax offset `0.56`).
  - *Fix:* Narrowed fracture sidewall glow to `wSharp * 1.75`, tightened max parallax offset to `0.20`, switched to midpoint layer sampling `(i + 0.5) / steps` with quadratic depth attenuation `(1.0 - t) * (1.0 - t * 0.35)`, and reduced additive SSS sidewall intensity (`0.20`).
  - *Verification:* Re-captured `m3-lake-sunset.png`, `m3-lake-sunrise.png`, and `m3-lake-twilight.png` — slicing artifacts are completely eliminated while preserving glassy fracture depth.

---

## 3. Honest Remaining Visual Notes for M4+

- `m3-mat-granite.png` currently frames an anchor near the frozen lake rim, highlighting ice boulders and snow-covered shoreline slopes alongside smaller granite fragments. Adding a dedicated sculpted alpine cliff outcrop anchor in M4 will isolate sheer stratified granite even more dramatically.
- All close-up snow normals, rock grain, and ice cracks are fully procedural (zero texture bandwidth cost); blending subtle tileable normal/roughness KTX2 maps for extreme near-vehicle distances (< 8 m) can further elevate M4/M5 realism when the player car sits right on the surface.
