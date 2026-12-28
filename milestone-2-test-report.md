# ICEBOUND — Extreme Ice Racing
## Milestone 2 (M2): Test & Verification Report

**Date:** 2026-12-27
**Command Suite:** `npm run test:all` (`tsc --noEmit && vitest run && vite build && playwright test`)
**Overall Result:** **PASS** (0 type errors, 26/26 unit tests, clean build in `415ms`, 2/2 Playwright E2E suites in `36.4s`, **0 console errors**, **0 page errors**)

---

## 1. TypeScript Static Analysis (`npm run typecheck`)

- **Command:** `tsc --noEmit`
- **Result:** **PASS** (0 errors, 0 warnings)

---

## 2. Unit Tests (`npm run test` — Vitest v5.1.2)

- **Result:** **8/8 test files passed — 26/26 tests passed** (`436ms`)

| Test File | Tests | Focus | Status |
| --- | :---: | --- | :---: |
| `tests/unit/alpineWorldAndTrack.test.ts` | 4 | Deterministic `AlpineTerrain` seed & elevation, hero peak `> 120m`, lake basin carving, closed-loop `TrackSpline` continuity & surface types, inner/outer LOD geometries, `ColliderBuilder` descriptors & bitmask layers | PASS |
| `tests/unit/graphicsProfiles.test.ts` | 5 | Tier ordering, monotonic scaling (`LOW`→`ULTRA`), RTX 3050 `HIGH` defaults, DPR clamping | PASS |
| `tests/unit/capabilityDetector.test.ts` | 4 | Renderer classification, honest masked-GPU handling, tier recommendations | PASS |
| `tests/unit/qualityManager.test.ts` | 3 | Warmup guard, streak hysteresis, dynamic scale step-down before tier downgrade, manual override | PASS |
| `tests/unit/performanceMonitor.test.ts` | 3 | FPS, avg/min/max/p99/1% low accuracy, ring-buffer wrap & reset | PASS |
| `tests/unit/gameLoop.test.ts` | 1 | Fixed-timestep accumulation & spiral-of-death cap | PASS |
| `tests/unit/terrainAndNoise.test.ts` | 3 | M1 seeded noise & foundation terrain geometry integrity | PASS |
| `tests/unit/coreUtilities.test.ts` | 3 | `EventBus`, `DisposableRegistry` LIFO disposal, math helpers | PASS |

---

## 3. Production Build (`npm run build` — Vite v8.4.6)

- **Result:** **PASS** (`415ms`)

| Output Asset | Size | Gzip | Notes |
| --- | ---: | ---: | --- |
| `dist/index.html` | `1.03 kB` | `0.58 kB` | Responsive shell + SVG favicon |
| `dist/assets/index-*.css` | `7.27 kB` | `2.11 kB` | Frost-glass UI & 5-col camera bar |
| `dist/assets/index-*.js` | `112.54 kB` | `34.47 kB` | M1 + M2 engine, shaders, terrain, track, lake, props |
| `dist/assets/three-vendor-*.js` | `827.13 kB` | `220.83 kB` | Three.js + `CSM` + `Reflector` + `EffectComposer` + loaders |
| `dist/assets/basis_transcoder-*.js` | `57.52 kB` | — | KTX2 transcoder glue |
| `dist/assets/basis_transcoder-*.wasm` | `527.33 kB` | `248.94 kB` | KTX2 transcoder WASM |
| `dist/assets/rapier-vendor-*.js` | `4,334.93 kB` | `1,669.80 kB` | Lazy-loaded vendor chunk (unused at startup) |

---

## 4. Browser E2E Verification (`npm run test:e2e` — Playwright v1.66.1)

- **Browser:** Google Chrome (ANGLE D3D11 backend, `1280×720` default viewport)
- **Detected GPU:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`classification: integrated`, `recommendedTier: MEDIUM`)
- **Result:** **2/2 passed** (`36.4s` total)
  - `tests/e2e/icebound-m1.spec.ts` — **PASS** (`22.3s`) — M1 regression checks (WebGL2 init, `half-float` HDR target, `LOW` vs `ULTRA`, atmospheres, debug toggle, resize, zero console/page errors)
  - `tests/e2e/icebound-m2.spec.ts` — **PASS** (`11.6s`) — M2 checks (CSM cascades/mode/fade, real planar lake reflection renders, prop/track/collider counts, all 4 profiles, all 5 camera presets, zero console/page errors)

### Measured Profile Telemetry (Automated Chrome on Intel UHD iGPU)

| Profile | FPS (iGPU) | Triangles | Draw Calls | CSM Cascades | Lake Reflection | Throttle |
| --- | ---: | ---: | ---: | --- | --- | --- |
| `LOW` | `39.4` | `58,674` | `27` | OFF (fallback dir light) | OFF (analytical Fresnel) | — |
| `MEDIUM` | `47.0` | `256,771` | `90` | `2 × 1024px` (`210m`) | `461 × 461px` | every 4 frames |
| `HIGH` | `34.4` | `274,623` | `75` | `3 × 2048px` (`320m`) | `666 × 666px` | every 2 frames |
| `ULTRA` | `41.2` | `687,907` | `112` | `4 × 4096px` (`420m`) | `1024 × 1024px` | every frame |

*(Note: Individual profile FPS numbers reflect short ~500 ms capture windows on the integrated Intel UHD GPU in automated Chrome, so transient frame variance occurs during camera/profile switches. Reference `60 FPS` validation on the discrete `NVIDIA GeForce RTX 3050 6GB Laptop GPU` remains to be measured interactively.)*

### Verified World Telemetry (`HIGH` profile)
- **Track Length:** `1,022 m` closed loop (`4` checkpoints including start/finish)
- **Instanced Props (`HIGH`):** `120` rocks, `60` ice boulders, `28` glacier spires, `95` snow mounds, `170` alpine pines, `280` trackside markers
- **Physics Colliders:** `4,225` heightfield samples (`64×64`), `280` track boundary wall segments, `148` static obstacle cylinders, `1` frozen lake slab

### Verified Checklist
- [x] Deterministic terrain generation verified via Vitest
- [x] Track spline continuity, banking bounds & surface sections verified
- [x] Track boundary & collider generation with bitmask layers verified
- [x] `LOW`, `MEDIUM`, `HIGH`, `ULTRA` profile switching verified in Chrome
- [x] Real `Reflector` planar reflection initialization & render counter verified
- [x] Real `Three.js CSM` initialization, split mode & fade verified
- [x] All 5 camera presets (`1`–`5`) and viewport resizing verified
- [x] **0** console errors, **0** uncaught page errors
