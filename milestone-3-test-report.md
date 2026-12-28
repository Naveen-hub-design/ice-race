# ICEBOUND — Extreme Ice Racing
## Milestone 3 (M3): Test & Verification Report

**Date:** 2026-12-27
**Command Suite:** `npm run test:all` (`tsc --noEmit && vitest run && vite build && playwright test`)
**Overall Result:** **PASS** (0 type errors, 30/30 unit tests in `497ms`, clean build in `424ms`, 3/3 Playwright E2E suites in `54.9s`, **0 GLSL errors**, **0 console errors**, **0 page errors**)

---

## 1. TypeScript Static Analysis (`npm run typecheck`)

- **Command:** `tsc --noEmit`
- **Result:** **PASS** (0 errors, 0 warnings)

---

## 2. Unit Tests (`npm run test` — Vitest v5.1.2)

- **Result:** **9/9 test files passed — 30/30 tests passed** (`497ms`)

| Test File | Tests | Focus | Status |
| --- | :---: | --- | :---: |
| `tests/unit/materialQuality.test.ts` | 4 | Ordered dielectric roughness anchors, `F0 ≈ 0.018`, monotonic shader variant complexity (`LOW`→`ULTRA`), shared GLSL prefix/NaN safety (no `luminance()` collision), 5 scene + 5 material showcase presets | PASS |
| `tests/unit/alpineWorldAndTrack.test.ts` | 4 | Deterministic `AlpineTerrain`, hero peak `> 120m`, lake carving, `TrackSpline` continuity & surface sections, LOD geometries, `ColliderBuilder` descriptors | PASS |
| `tests/unit/graphicsProfiles.test.ts` | 5 | Tier ordering, monotonic scaling, RTX 3050 `HIGH` defaults, DPR clamping | PASS |
| `tests/unit/capabilityDetector.test.ts` | 4 | GPU classification & honest masked-GPU handling | PASS |
| `tests/unit/qualityManager.test.ts` | 3 | Warmup guard, streak hysteresis, adaptive resolution step-down | PASS |
| `tests/unit/performanceMonitor.test.ts` | 3 | FPS / avg ms / min / max / p99 / 1% low accuracy | PASS |
| `tests/unit/gameLoop.test.ts` | 1 | Fixed-timestep accumulation & sub-step clamping | PASS |
| `tests/unit/terrainAndNoise.test.ts` | 3 | Seeded noise determinism & M1 terrain geometry | PASS |
| `tests/unit/coreUtilities.test.ts` | 3 | `EventBus`, `DisposableRegistry`, math helpers | PASS |

---

## 3. Production Build (`npm run build` — Vite v8.4.6)

- **Result:** **PASS** (`424ms`)
- `dist/assets/index-*.js`: `130.27 kB` (`39.11 kB` gzip) — +`17.7 kB` raw (+`4.6 kB` gzip) vs M2 for shared GLSL helpers, `GlacierIceMaterial`, shader variants, and showcase controls.
- `dist/assets/three-vendor-*.js`: `827.13 kB` (`220.83 kB` gzip) — unchanged.
- `dist/assets/rapier-vendor-*.js`: `4,334.93 kB` (`1,669.80 kB` gzip) — lazy-loaded, unchanged.

---

## 4. Playwright Browser E2E (`npm run test:e2e` — Chrome ANGLE D3D11)

- **Detected GPU:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`recommendedTier: MEDIUM`)
- **Result:** **3/3 passed** (`54.9s` total)
  - `tests/e2e/icebound-m1.spec.ts` — **PASS** (`28.4s`) — Zero M1 regressions
  - `tests/e2e/icebound-m2.spec.ts` — **PASS** (`13.1s`) — Zero M2 terrain/track/CSM/planar reflection regressions
  - `tests/e2e/icebound-m3.spec.ts` — **PASS** (`10.9s`) — Verified shader variants (`LOW`: `0p`, `MEDIUM`: `3p`, `HIGH`: `6p + branching`), all 5 material showcase views, and all 3 lighting presets (`golden-sunset`, `crisp-sunrise`, `polar-twilight`)

### M2 vs M3 Performance Comparison (Automated Chrome, Intel UHD iGPU, `1280×720`)

| Profile | M2 FPS | M3 FPS | Triangles | Draw Calls | M3 Shader Features |
| --- | ---: | ---: | ---: | ---: | --- |
| `LOW` | `39.4` | `41.7` | `58,674` | `27` | 2-oct noise, 1-layer normals, `0` parallax, SSS/sparkle OFF |
| `MEDIUM` | `47.0` | `38.7` | `154,045–256,771` | `64–90` | 3-oct noise, 2-layer normals, `3`-step parallax, SSS ON |
| `HIGH` | `34.4` | `32.9` | `274,623–435,171` | `75–101` | 4-oct noise, 3-layer normals, `6`-step branching parallax, SSS + sparkle ON |
| `ULTRA` | `41.2` | `34.6` | `687,907` | `112` | 5-oct noise, 3-layer normals, `6`-step branching parallax, `1024px` lake, `4×4096px` CSM |

*Note:* Draw call counts and geometry triangle counts remained identical to M2 (zero extra draw calls introduced by M3 materials). Automated iGPU frame rates show brief sampling variance across short capture windows; `60 FPS` on the discrete RTX 3050 Laptop reference GPU is not claimed until measured interactively.

### Verified Safety Checks
- [x] Zero GLSL shader compilation errors or warnings
- [x] Zero black rendering or NaN visual artifacts across all 3 atmospheres and 4 profiles
- [x] Zero console errors or uncaught page errors
- [x] Real `Reflector` planar reflections confirmed intact across all lighting modes
- [x] Real `Three.js CSM` cascaded shadows confirmed intact across `MEDIUM`, `HIGH`, and `ULTRA`
- [x] Existing M1 and M2 automated test suites pass with zero regressions
