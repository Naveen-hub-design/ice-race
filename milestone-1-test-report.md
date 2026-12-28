# ICEBOUND — Extreme Ice Racing
## Milestone 1 (M1): Test & Verification Report

**Date:** 2026-12-27
**Command Suite:** `npm run test:all` (`tsc --noEmit && vitest run && vite build && playwright test`)
**Overall Result:** **PASS** (0 type errors, 22/22 unit tests, clean production build, 1/1 E2E suite, 0 console errors, 0 page errors)

---

## 1. TypeScript Static Analysis (`npm run typecheck`)

- **Command:** `tsc --noEmit`
- **Strict Flags Enabled:** `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess`, `isolatedModules`
- **Result:** **PASS** (0 errors, 0 warnings)

---

## 2. Unit Tests (`npm run test` — Vitest v5.1.2)

- **Environment:** `node`
- **Result:** **7/7 test files passed — 22/22 tests passed** (`1.76s`)

| Test File | Tests | Coverage Focus | Status |
| --- | :---: | --- | :---: |
| `tests/unit/graphicsProfiles.test.ts` | 5 | Tier ordering, monotonic scaling (`LOW`→`ULTRA`), RTX 3050 `HIGH` defaults, adjacency helpers, pixel ratio clamping | PASS |
| `tests/unit/capabilityDetector.test.ts` | 4 | Renderer string classification (discrete/integrated/software/unexposed), honest fallback, `LOW`/`MEDIUM`/`HIGH` recommendation heuristics | PASS |
| `tests/unit/qualityManager.test.ts` | 3 | Warmup guard, streak hysteresis, dynamic scale step-down before tier downgrade, cooldown, manual override | PASS |
| `tests/unit/performanceMonitor.test.ts` | 3 | Empty state, FPS / avg ms / min / max / p99 / 1% low accuracy, circular buffer wrap-around & reset | PASS |
| `tests/unit/gameLoop.test.ts` | 1 | Fixed-step accumulator determinism & `maxSubSteps` spiral-of-death cap | PASS |
| `tests/unit/terrainAndNoise.test.ts` | 3 | Seeded noise determinism & bounds, lake basin flattening, indexed `BufferGeometry` & normalized normals | PASS |
| `tests/unit/coreUtilities.test.ts` | 3 | `EventBus` subscribe/emit/off/clear, `DisposableRegistry` LIFO once-only disposal, `sunDirectionFromAngles` & math helpers | PASS |

---

## 3. Production Build (`npm run build` — Vite v8.4.6)

- **Result:** **PASS** (built in `1.21s`)

| Output Asset | Size | Gzip | Notes |
| --- | ---: | ---: | --- |
| `dist/index.html` | `1.03 kB` | `0.58 kB` | Inline SVG favicon, responsive viewport |
| `dist/assets/index-*.css` | `7.21 kB` | `2.10 kB` | Frost-glass responsive UI |
| `dist/assets/index-*.js` | `79.53 kB` | `24.55 kB` | Application & custom shaders |
| `dist/assets/three-vendor-*.js` | `799.58 kB` | `213.46 kB` | Three.js + post-processing + loaders |
| `dist/assets/basis_transcoder-*.js` | `57.52 kB` | — | KTX2/Basis transcoder JS glue |
| `dist/assets/basis_transcoder-*.wasm` | `527.33 kB` | `248.94 kB` | KTX2/Basis WASM transcoder |
| `dist/assets/rapier-vendor-*.js` | `4,334.93 kB` | `1,669.80 kB` | Lazy-loaded only when `PhysicsEngine.initialize()` is called |

*Note:* Vite emitted a chunk-size advisory warning for the lazy-loaded `rapier-vendor` chunk; this chunk is not loaded during M1 startup.

---

## 4. Browser E2E Tests (`npm run test:e2e` — Playwright v1.66.1)

- **Browser:** Google Chrome (ANGLE D3D11 backend, `1280×720` default viewport)
- **Server:** Vite preview (`http://127.0.0.1:4173`)
- **Result:** **PASS** (`1 passed` in `32.7s`, test duration `22.7s`)

### Observed Hardware & Pipeline Telemetry (Automated Chrome)
```json
{
  "renderer": "ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)",
  "debugRendererInfoExposed": true,
  "classification": "integrated",
  "recommendedTier": "MEDIUM",
  "maxTextureSize": 16384,
  "initialPipeline": {
    "postProcessingActive": true,
    "renderTargetType": "half-float",
    "bloomActive": true,
    "colorGradingActive": true,
    "fallbackReason": null
  },
  "lowTriangles": 14506,
  "ultraTriangles": 136411
}
```

### Verified Scenarios
- [x] Application boots and transitions from `loading-screen` to `running` state (`is-hidden`)
- [x] WebGL2 backend initializes with valid canvas dimensions and hardware capabilities
- [x] Scene renders non-blank imagery with valid draw calls and triangle counts (`> 1000`)
- [x] `LOW` profile disables post-processing (`direct` target), disables shadows, lowers scale (`0.65x`), drops triangles to `14,506` (`18` draw calls)
- [x] `ULTRA` profile enables HDR `half-float` post-processing, bloom, color grading, `4096px` `pcf-soft` shadows, raises triangles to `136,411` (`47` draw calls)
- [x] Atmosphere presets switch cleanly (`golden-sunset`, `crisp-sunrise`, `polar-twilight`)
- [x] Debug panel toggle hides and restores diagnostics cleanly
- [x] Responsive viewport resize (`1280×720` → `960×540` → `1280×720`) updates canvas and engine viewport state
- [x] **0** console errors, **0** uncaught page errors

---

## 5. Visual Verification Screenshots

All five captured screenshots were visually inspected after the polish pass:

- `test-results/m1-initial-sunset.png` — Default `MEDIUM` profile, Golden Sunset (`~25.1 FPS` on iGPU, `38,107` tris, `47` draws)
- `test-results/m1-profile-low.png` — `LOW` profile direct output (`~26.1 FPS`, `14,506` tris, `18` draws, ACES/sRGB parity confirmed)
- `test-results/m1-atmosphere-sunrise.png` — `ULTRA` profile, Crisp Sunrise (`~26.1 FPS`, `136,411` tris, `47` draws, crisp sky & snow contrast)
- `test-results/m1-atmosphere-twilight.png` — `ULTRA` profile, Polar Twilight (`~26.3 FPS`, strong cyan ridge SSS, warm low horizon sun)
- `test-results/m1-clean-viewport.png` — `HIGH` profile, Golden Sunset with debug panel closed (`~31 FPS` on iGPU, clean HUD)

### Visual Observations
- Soft circular snow particles render cleanly with no hard square artifacts.
- Snow micro-sparkle glints appear organically without regular grid striping.
- Slate granite rocks and faceted glacier ice shards show crisp directional lighting and soft shadows across the frozen basin.
- All telemetry rows align neatly on single lines inside the debug drawer.
- **Minor known item for M2:** Under the extreme `4.5°` twilight angle, the temporary `ShadowMaterial` disc shows slight seam alignment against curved foreground terrain dunes; M2 replaces this with direct CSM shadow sampling inside the terrain shader.

---

## 6. Pending Verification Item

- Interactive verification specifically targeting the discrete **NVIDIA GeForce RTX 3050 6GB Laptop GPU** (confirming 60 FPS headroom on `HIGH` with real GPU scheduling, since Playwright's Chrome session defaulted to the Intel UHD integrated GPU).
