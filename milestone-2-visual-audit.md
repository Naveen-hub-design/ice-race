# ICEBOUND — Extreme Ice Racing
## Milestone 2 (M2): Visual Audit

**Date:** 2026-12-27
**Renderer Verified:** WebGL2 (`ANGLE / Intel(R) UHD Graphics D3D11`, HDR `half-float` `EffectComposer`, `ACESFilmic` tone mapping)

---

## 1. Inspected Screenshots

All primary camera viewpoints and quality tiers were captured via Playwright and visually inspected:

| Screenshot | Camera / Profile | Key Verification |
| --- | --- | --- |
| `test-results/m2-hero-valley.png` | `1: Valley` / `MEDIUM` (clean HUD) | Towering hero sunset peak, long CSM shadows across snow, glowing start/finish gantry, track ribbon sweeping cleanly toward the frozen lake, zero floating rocks |
| `test-results/m2-frozen-lake-reflection.png` | `2: Lake` / `HIGH` (clean HUD) | Real planar mirror reflection of snow-capped peaks, pine silhouettes, and golden sun; crisp angular Lake Baikal–style Voronoi ice cracks; frosted shoreline transition; track curving onto lake ice |
| `test-results/m2-track-ridge.png` | `3: Ridge` / `HIGH` (clean HUD) | Elevated ridge viewpoint confirming sweeping valley depth, atmospheric horizon haze, glacier formations, and pine clustering |
| `test-results/m2-start-gate.png` | `4: Start` / `HIGH` (clean HUD) | Ground-level driver's sightline through cyan/amber start/finish arch down the glowing marker-lined racing corridor toward distant peaks |
| `test-results/m2-aerial-overview.png` | `5: Aerial` / `HIGH` (clean HUD) | Closed-loop spline flow around valley floor and across the lake, natural non-grid prop clustering, smooth radial snow drift mounds |
| `test-results/m2-profile-low.png` | `1: Valley` / `LOW` (debug open) | Direct output tone-mapping parity, analytical Fresnel lake fallback explicitly disclosed in amber note, shadows/bloom disabled cleanly |
| `test-results/m2-profile-medium.png` | `1: Valley` / `MEDIUM` (debug open) | `2×1024px` CSM shadows active, `461px` throttled planar lake reflections active (`123` renders), crisp telemetry layout |
| `test-results/m2-profile-ultra.png` | `1: Valley` / `ULTRA` (debug open) | `4×4096px` CSM shadows, `1024px` planar lake reflections every frame (`145` renders), `933` instanced props, rich shadow & detail density |

---

## 2. Iterative Visual Fixes Applied During Audit

1. **Floating Boulders on Steep Slopes**
   - *Before:* First capture showed a few large rocks positioned on steep mountain flanks hovering slightly above coarse terrain triangles.
   - *Fix:* Restricted boulder placement to elevations `< 38m`, added 4-directional slope delta rejection (`<= 1.8m` across `±4.5m`), and deepened seating depth (`max(scaleY * 0.55, 1.3)`).
   - *After:* All visible foreground and mid-ground rocks sit naturally anchored in snow.
2. **Track Snow Poke-Through & Checkpoint Overlap**
   - *Before:* Terrain snow slightly clipped the road ribbon on curved slopes, and one snow mound overlapped a checkpoint pillar in `m2-track-ridge.png`.
   - *Fix:* Deepened carved track bed to `-0.52m`, raised track ribbon `lift` to `+0.18m`, and pushed snow mound exclusion radius out to `halfWidth + shoulderWidth + 8.5m`.
   - *After:* Track ribbon reads clearly around every corner and checkpoint portal.
3. **Square Corners on Snow Mounds**
   - *Before:* Cosine-bell `PlaneGeometry` snow mounds exposed subtle flat square corners on slopes in `m2-aerial-overview.png`.
   - *Fix:* Replaced with a radial `SphereGeometry` tucked-skirt drift shape dropping cleanly below the terrain surface.
   - *After:* Smooth organic snow drifts with zero rectangular footprints.
4. **Frozen Lake Crack Realism & Performance**
   - *Before:* Sinusoidal ridges produced overly uniform squiggly bands on the lake ice.
   - *Fix:* Implemented sharp cellular Voronoi stress fractures (Lake Baikal style) modulated by low-frequency noise, capped at `6` parallax steps for fast iGPU performance.
   - *After:* Authentic angular glacial fracture lines balanced cleanly with real planar mountain/sky reflections.
5. **Non-Ice Slope SSS Over-Tinting**
   - *Before:* Steep snow bends facing the sunset exhibited a strong cyan glow streak.
   - *Fix:* Reduced non-ice terrain SSS multiplier from `0.24` to `0.11` and narrowed slope band so cyan translucency enhances ridges subtly without overpowering sunset snow shading.

---

## 3. Visual Rating & Remaining Opportunities for M3+

| Category | Assessment | Notes |
| --- | --- | --- |
| Mountain Scale & Silhouette | **Strong** | Domain-warped hero peak and layered fogged horizon ridges establish convincing alpine scale |
| Frozen Lake Reflections | **Strong** | Real mirrored camera reflections of sky, peaks, sun, and pines paired with crisp Voronoi cracks |
| Snow Material Dimensionality | **Good → Strong** | Multi-scale sastrugi wind ripples, sparkle glints, cool shadows vs warm sunlit faces read cleanly; close-up normal micro-detail textures will elevate M3 further |
| CSM Shadow Stability & Contact | **Strong** | Crisp texel-snapped directional shadows from pines, rocks, glaciers, and gantry across snow |
| Track Readability | **Strong** | Emissive bollards, start/finish arch, tire-rut darkening, and sweeping curves guide sightlines effortlessly |
| Environmental Prop Detail | **Good** | Instanced pines, boulders, and glacier spires sell scale well; future M3 GLTF/GLB hero props (wooden lodge ruins, sponsor banners, snow-laden detailed pines, tire barriers) will replace primitive geometry silhouettes |
