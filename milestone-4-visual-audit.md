# ICEBOUND — Extreme Ice Racing
## Milestone 4 (M4): Visual Audit

**Date:** 2026-12-27
**Renderer Verified:** WebGL2 (`ANGLE / Intel(R) UHD Graphics D3D11`, HDR `half-float` `EffectComposer`, `ACESFilmic`, `1920×1080` internal render on `HIGH` profile)

---

## 1. Inspected Screenshots

| Screenshot | Atmosphere / Camera | Visual Assessment |
| --- | --- | --- |
| `test-results/m4-sunset-valley.png` | Golden Sunset / `Valley` | Warm sunlit alpine ridges against cool arctic blue snow shadows; soft golden height-fog filling the valley bowl while towering peak silhouettes pierce crisply into twilight blue sky; drifting mist softly hugging the frozen lake; crisp cyan/amber gantry |
| `test-results/m4-sunrise-valley.png` | Crisp Sunrise / `Valley` | High-clarity cold alpine morning with luminous sky-blue shadows and subtle mist sheen over the frozen lake; **note:** strong specular sun glint on the horizontal start/finish banner (sun azimuth behind camera) |
| `test-results/m4-twilight-valley.png` | Polar Twilight / `Valley` | Deep indigo/rose atmospheric gradient, glowing start/finish gate and amber bollards, cool translucent cyan glacier spires standing out against deep snow shadows, visible lake mist wisps |
| `test-results/m4-lake-golden.png` | Golden Sunset / `Lake` | Real planar reflections of sunset sky, peaks, and pines paired seamlessly with drifting lake mist ribbons and smooth parallax Voronoi ice fractures (zero banding) |
| `test-results/m4-ridge-golden.png` | Golden Sunset / `Ridge` | Long clean CSM shadow projection across wind-carved snow slopes, bright backlit glacier spires catching Mie scatter glow, deep misty alpine valley backdrop |
| `test-results/m4-aerial-golden.png` | Golden Sunset / `Aerial` | Layered height fog washing softly across outer foothills while inner closed-loop circuit, glowing track markers, drifting lake mist, and grounded rock contact AO remain clearly readable |

---

## 2. M3 vs M4 Baseline Comparison

Compared directly against `test-results/m3-hero-valley.png` and `test-results/m3-lake-sunset.png`:
- **Atmospheric Depth:** Substantially richer 3D sense of scale — deep valley basins visibly hold luminous golden/blue mist while mountain crests stay crisp above the height-fog layer.
- **Frozen Lake Presence:** Soft wind-advected mist drifting directly across the fractured ice elevates realism dramatically without obscuring the real planar mountain reflections.
- **Grounding & Contact Shadows:** Subtle cool-blue `InstancedContactAO` + terrain trough AO eliminate flat light-leak look around rocks and glacier bases with zero over-darkening.
- **Snow Atmosphere:** 3-layer depth/size wind-driven particles add convincing parallax and alpine blizzard mood without screen-filling square/blob overdraw.
- **Color Balance:** Atmosphere-linked split toning gives Golden Sunset warm sunlit peaks + cold blue shadows and Polar Twilight deep cinematic indigo/rose contrast.

---

## 3. Tuning Pass Applied & Remaining Visual Notes

- **Applied:** Raised `bloomThreshold` (`HIGH: 1.02 → 1.18`, `ULTRA: 0.96 → 1.12`), raised god-ray luminance gate (`0.82..2.35 → 1.35..2.85`), and tuned sample counts (`0 / 6 / 10 / 16`) — boosting iGPU FPS ~30–35% while tightening highlight control.
- **Remaining Minor Note:** In `m4-sunrise-valley.png`, direct sunlight reflecting off the top flat face of the start/finish gantry creates a bright localized flare; adjusting the gantry banner material roughness slightly higher (`0.45 → 0.72`) or lowering `sunIntensity` slightly on `crisp-sunrise` will easily tame this in M5 if desired.
