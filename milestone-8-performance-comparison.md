# ICEBOUND — Milestone 8 Performance Comparison

**Date:** 2026-12-28  
**Reference Test Hardware Measured:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (Headless Automated Chrome)  
**Resolution & Profile:** `1280×720`, `MEDIUM` (exact apples-to-apples starting-grid chase camera comparison)

## 1. Before vs After — AI Race Benchmark

| Opponents | M7 FPS | M8 FPS | FPS Change | M7 Draw Calls | M8 Draw Calls | Draw Call Change | M8 Avg Frame | M7 Triangles | M8 Triangles | M8 JS Heap |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **1 AI** | 27.6 | **46.7** | **+69.2%** | 545 | **154** | **−71.7%** | 21.4 ms | 174,684 | 175,538 | 27 MB |
| **3 AI** | 26.1 | **44.6** | **+70.9%** | 1,021 | **229** | **−77.6%** | 22.4 ms | 191,508 | 188,766 | 27 MB |
| **5 AI** | 26.0 | **41.0** | **+57.7%** | 1,497 | **302** | **−79.8%** | 24.4 ms | 208,332 | 201,932 | 36 MB |

*(Raw run output from `tests/e2e/icebound-m8.spec.ts` during the full green `npm run test:all` execution. For full transparency, the initial moving 240-step run also measured `1 AI: 33.9 FPS / 158 draws / 29.5 ms`, `3 AI: 36.7 FPS / 329 draws / 27.2 ms`, `5 AI: 33.8 FPS / 307 draws / 29.6 ms`, where 3 AI included extra frustum-visible terrain/props mid-turn.)*

## 2. Per-AI Scaling Analysis

| Metric | M7 (Unmerged) | M8 (Optimized) | Improvement |
|---|---:|---:|---:|
| Draw calls added per AI vehicle | **+238.0 draws / AI** | **+37.0 draws / AI** | **6.4× fewer draws/AI** |
| Triangles per AI vehicle | ~8,412 tris / AI | **~6,599 tris / AI** | **−21.6%** |
| Dynamic `SpotLight`s with 5 AI | 12 (2 player + 10 AI) | **2 (player only)** | **−83.3%** |
| Meshes per `RallyTruckModel` | ~118 unmerged | **≤42 merged** | **−64%+** |

## 3. Optimizations Implemented

1. **Static Material-Bucketed Geometry Merging:** `BufferGeometryUtils.mergeGeometries` collapses ~75+ static chassis, bull-bar, wing, liner, mirror, exhaust, light-bar, and window primitives into ~11 per-material meshes (`paint`, `trim`, `well`, `steel`, `primary`, `secondary`, `glass`, `headlights`, `fogLights`, `brakeLights`, `reverseLights`). Animated components (`bodyGroup` pitch/roll, 4 wheels, front steering pivots, suspension arms, struts, player steering wheel) remain independent.
2. **Global Variant Geometry Cache (`VARIANT_GEO_CACHE`):** Immutable merged geometries and wheel assets are built once per variant (`apex-x`, `frost-blade`, `glacier-titan`) and shared across player and AI instances.
3. **Shared Neutral Materials (`SHARED_STATIC_MATS`):** Wheel wells, steel hardware, glass, tires, brake calipers, and fog lenses share immutable material instances across every vehicle. Mutable paint/livery/rim/light materials remain isolated per vehicle.
4. **AI Light & Shadow Culling:** AI vehicles omit dynamic `SpotLight`s (preserving fillrate/uniform budgets), omit brake calipers, and restrict shadow casting to the primary merged body shell (`paint`).
5. **Distance LOD (`>95m`):** `AIRacingManager.syncVisuals()` passes `camera.position` to `model.setDistanceLod(dist)`, hiding suspension arms/struts and skipping their animation math on distant opponents.
6. **Wheel Rim Detail Upgrade (Net Neutral Draws):** Replacing the flat hubcap cylinder with an open recessed rim barrel, backplate, dual beadlock torus lips, and proud 6-spoke geometry added zero extra draw calls because all rim components remain merged into `rimMerged`.

## 4. Regression & RTX 3050 Benchmark Status

- **M7 regression spec (`icebound-m7.spec.ts`, moving view):** `ai1: 31.2 FPS / 159 draws`, `ai3: 30.5 FPS / 233 draws`, `ai5: 29.5 FPS / 417 draws` (all well under M7's `545 / 1,021 / 1,497` baseline).
- **Primary Reference Target (`NVIDIA GeForce RTX 3050 6GB Laptop GPU`, `1920×1080 @ 60 FPS`):** **NOT DIRECTLY MEASURED.** Automated headless Playwright Chrome on this host exposes only `Intel(R) UHD Graphics`. Although `41.0–46.7 FPS` at `1280×720 MEDIUM` on an integrated GPU strongly indicates generous headroom for a discrete RTX 3050, **no discrete-GPU 60 FPS claim is made until directly benchmarked in a visible GPU-selected browser session.**
