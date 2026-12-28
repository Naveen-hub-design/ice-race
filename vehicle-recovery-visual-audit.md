# ICEBOUND — Vehicle Recovery Visual Audit (Revised)

**Date:** 2026-12-28  
**Capture Source:** Headless Chrome (`1280×720`, `MEDIUM`, `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`)

## 1. Inspected Captures

All 6 required screenshots from the latest verified `icebound-recovery.spec.ts` run (plus `m7-race-start.png`) were visually inspected:

| # | Screenshot | Visual Verification Result |
|---:|---|---|
| 1 | `test-results/recovery-overturned.png` | **PASS.** Truck rests cleanly on its side directly on the **newly visible** sculpted snow/ice track ribbon (`upY: -0.008`, `groundHitY: 0.48`, `bottomY: 0.94`), `0 KM/H`, `P1/6`, `LAP 1/2`, `00:02.4`, amber `OVERTURNED — PRESS R TO RESET (AUTO 1.3s)` banner visible, crisp ground contact shadow. Zero sinking below the visible track surface. |
| 2 | `test-results/recovery-position-orientation.png` | **PASS.** Cyan Rapier debug wireframe snugly encloses the upright truck (`upY: 1.0`, `clearance: 0.57m`, `4/4` wheel contacts). `VEHICLE RECOVERED` toast shown; `P1/6`, `LAP 1/2`, `00:05.9` preserved. |
| 3 | `test-results/recovery-upright.png` | **PASS.** Clean upright resting pose with wireframe disabled, `0 KM/H`, `4/4` grounded tires meeting the visible track surface cleanly, `00:06.8` preserved. |
| 4 | `test-results/recovery-after-2s.png` | **PASS.** **2 full seconds later (`00:10.0`)**: truck remains rock-solid upright (`upY: 1.0`, `clearance: 0.55m`, `4/4` contacts) after stabilization expires. No tilt drift, no sinking, no bounce. |
| 5 | `test-results/recovery-driving.png` | **PASS.** Driving smoothly away at `32 KM/H` (Gear `2`), symmetric dual tire tracks laid directly onto the visible ice ribbon (`00:13.3` preserved). |
| 6 | `test-results/recovery-ai-surround.png` | **PASS.** Recovered cleanly behind 5 active AI vehicles on the starting straight (`upY: 0.999`, `clearance: 0.55m`, `4/4` contacts). No overlap with AI rivals or gantry pillars; white starting-grid brackets sit cleanly atop the newly visible snow track ribbon. |
| + | `test-results/m7-race-start.png` | **PASS.** Regression check confirms the fixed upward-wound `AlpineTrackSurface` ribbon renders across the valley straight with snow shoulders, glowing bollards, crisp truck shadows, and nitro plumes. |

## 2. Notable Visual Observations

- **Major visual upgrade from track-winding fix:** Previously, the entire track ribbon was backface-culled (`visUp: 0, visDown: 1967`). Fixing triangle winding restored the continuous snow/ice racing corridor, snowbank shoulders, and alignment of tires, shadows, tire tracks, and grid markings across the entire circuit.
- **Minor aesthetic polish note (non-blocking):** On the frozen-lake crossing, the smooth blue-grey track ribbon visually contrasts against the sharper Voronoi ice cracks of the adjacent planar-reflected lake mesh. Blending track ice opacity/cracks over the lake section could further improve visual continuity in a future polish pass.
- **No remaining clipping/sinking defects observed** in upright, 2s-settled, driving, or 5-AI-surround captures. Side-lying/upside-down roof/wing protrusions (`+0.23m–0.35m` beyond collider box) remain unchanged intentionally to preserve M8.1 mass/inertia calibration.
