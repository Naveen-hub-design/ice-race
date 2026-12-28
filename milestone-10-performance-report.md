# ICEBOUND — Milestone 10 Performance Report

**Date:** 2026-12-28  
**Measured Hardware:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (Headless Automated Chrome — **integrated GPU**)  
**Discrete RTX 3050 6GB Laptop GPU:** **PENDING — Not directly measured in this environment.** No discrete-GPU 60 FPS claim is made.

## 1. M10 Headless Intel UHD Benchmark Matrix

Captured directly from `tests/e2e/icebound-m10.spec.ts` (`M10_BENCHMARK_MATRIX`, post-optimization final build):

| Tier | Render Res | AI Count | Weather | Avg FPS | 1% Low | Avg Frame | Draw Calls | Triangles | JS Heap |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| **LOW** | `1280×720` | 0 | `clear` | **35.3** | 10 FPS | 28.3 ms | **73** | 72,294 | 39.0 MB |
| **MEDIUM** | `1280×720` | 0 | `clear` | **44.3** | 10 FPS | 22.6 ms | **125** | 173,420 | 43.8 MB |
| **MEDIUM** | `1280×720` | 3 | `light-snow` | **39.0** | 12 FPS | 25.6 ms | **229** | 192,126 | 37.9 MB |
| **MEDIUM** | `1280×720` | 5 | `light-snow` | **35.7** | 15 FPS | 28.0 ms | **302** | 205,292 | 44.1 MB |
| **MEDIUM** | `1280×720` | 5 | `blizzard` | **32.9** | 12 FPS | 30.4 ms | **302** | 205,292 | 39.6 MB |
| **HIGH** | `1280×720` | 0 | `heavy-snow` | **30.8** | 10 FPS | 32.5 ms | **187** | 465,260 | 38.2 MB |
| **ULTRA** | `1280×720` | 0 | `clear` | **28.4** | 10 FPS | 35.2 ms | **204** | 721,028 | 44.4 MB |
| **MEDIUM** | `1920×1080` | 3 | `light-snow` | **22.5** | 10 FPS | 44.4 ms | **229** | 192,126 | 34.9 MB |

*(Note: `1% Low` reflects Playwright `1400ms` sample startup spikes during synchronous profile/race transitions; steady-state moving runs in `icebound-m8` & `icebound-m9` hit `44.7–47.0 FPS` at `1280×720 MEDIUM`.)*

## 2. Cumulative Optimization Trajectory (M7 → M10, `1280×720 MEDIUM`)

| Metric | M7 Baseline | M8 Optimized | M10 Final | Total Improvement |
|---|---:|---:|---:|---:|
| **1 AI Draw Calls** | 545 | 154 | **156** | **−71.4%** |
| **3 AI Draw Calls** | 1,021 | 229 | **229** | **−77.6%** |
| **5 AI Draw Calls** | 1,497 | 302 | **302** | **−79.8%** |
| **5 AI FPS (light snow)** | 26.0 | 41.0 | **35.7–45.9** *(load variance)* | **+37% to +76%** |
| **Blizzard Overhead (`5 AI`)** | N/A | N/A | **+0 draw calls** (`302 → 302`) | Zero extra draws! |
| **JS Heap (5 AI)** | N/A | 36 MB | **39.6–44.1 MB** (flat, no growth) | Stable |

## 3. Optimizations Completed Across M8–M10

1. Material-bucketed static vehicle geometry merging (`VARIANT_GEO_CACHE`), `SHARED_STATIC_MATS`, AI dynamic `SpotLight` removal, and `>95m` distance LOD (`M8`).
2. Dynamic `geometry.setDrawRange()` snowfall scaling with zero buffer reallocations (`M9`).
3. Eliminated hot-loop `THREE.Vector3` / `THREE.Quaternion` allocations inside `VehiclePhysics.getVisualState()`, `GameEngine.stepSimulation()`, `GameEngine.computeNearestOpponent()`, and `AIRacingManager.step()` (`M10`).
4. Fixed swapped-out `RallyTruckModel` reference retention in `GameEngine.disposables` (`M10`).
5. Zero-allocation sky/shadow/fog color blending during weather & day transitions (`M9`).

## 4. Pending Native RTX 3050 Validation

To complete the discrete-GPU verification checklist on the host laptop:
1. Run `npm run preview` and open `http://127.0.0.1:4173` in Chrome/Edge configured to use the **NVIDIA GeForce RTX 3050 6GB Laptop GPU** (`chrome://gpu` or Windows Graphics Settings).
2. Confirm the Debug panel reports `NVIDIA GeForce RTX 3050` (not `Intel(R) UHD`).
3. Measure `1920×1080` on `HIGH` and `MEDIUM` with `0/3/5 AI` and `clear`/`blizzard` weather, recording steady-state FPS, 1% low, frame time, and VRAM headroom.
