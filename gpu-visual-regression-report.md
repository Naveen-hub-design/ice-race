# ICEBOUND — RTX 3050 6GB Visual Regression Report (Final Validated)

**Date:** 2026-12-28  
**Capture Config:** `1920×1080`, `ULTRA`, `golden-sunset`, `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (`ANGLE D3D11`).

## 1. Inspected Side-by-Side Captures (`Before` → `After` → `Final`)

All captures stored in `C:\Users\Acer\.gemini\antigravity\brain\f586e9bd-449e-4f16-b537-20739df8ff35\scratch\`:

| Capture | Checked Elements | Result |
|---|---|---|
| `final-ultra-valley.png` vs `before-ultra-valley.png` | Alpine peaks, sky gradient, visible track ribbon & snowbank shoulders, gantry & bollard shadows, frozen lake, 5 AI vehicles | **PASS — Visually indistinguishable.** No shadow banding or missing detail at `4×3072` (`shadowDistance: 440`, `lightFar: 1300`). |
| `final-ultra-lake.png` vs `before-ultra-lake.png` | Planar lake mountain/pine reflection, Voronoi parallax ice cracks, Fresnel sheen, golden sun disc, half-res bloom & half-res god rays | **PASS — Visually indistinguishable.** `768×768` reflections preserve crisp silhouettes under ripples & frost blur; zero halos or artifacts. |
| `after-ultra-blizzard-nitro.png` vs `before-ultra-blizzard-nitro.png` | Blizzard snow density, wind streaks, fog haze, 5-AI pack launch, dual tire tracks, nitro bloom | **PASS — Visually indistinguishable.** |
| `after-ultra-garage.png` vs `before-ultra-garage.png` | Garage lighting, paint/livery specular, rim bloom, headlight volumetric cones, soft contact shadow, UI drawer | **PASS — Visually indistinguishable.** |
| `recovery-after-2s.png` & `recovery-driving.png` (`test-results/`) | Upright truck `2s` post-recovery and driving away at `32 KM/H` on visible ice track with dual tire tracks & preserved HUD state | **PASS — Zero sinking, zero clipping, clean upright grounding.** |

## 2. Minor Existing Visual Note (Unchanged from Baseline)

- On `*-ultra-lake.png`, the grazing specular glint along the right shoreline produces a bright bloom lobe identical to `before-ultra-lake.png` (no regression). Softening shoreline Fresnel sun specular or nudging `bloomThreshold` slightly could optionally tone down that glare in a future polish pass.
- No visual downgrades, black screens, shadow flickering, broken reflections, or missing particles were observed.
