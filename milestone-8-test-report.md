# ICEBOUND — Milestone 8 Test Report

**Date:** 2026-12-28  
**Environment:** Windows, Node / Vite `8.4.6`, Vitest `5.1.2`, Playwright `1.66.1` (Headless Chrome → `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`)

## 1. Test Pipeline Summary

| Stage | Command | Result | Details |
|---|---|---|---|
| TypeScript check | `tsc --noEmit` | **PASS** | 0 errors (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`) |
| Unit tests | `vitest run` | **PASS** | **15/15 files, 65/65 tests** (`1.32s`) |
| Production build | `tsc --noEmit && vite build` | **PASS** | Clean build in `488ms` (`98` modules; expected `rapier-vendor` chunk warning) |
| E2E regression & M8 suite | `playwright test --reporter=list` | **PASS** | **9/9 suites passed** (`2.5m`), **0 console errors, 0 page errors** |

## 2. Unit Test Results (New M8 Suite)

`tests/unit/m8ProgressionAndOptimization.test.ts` (**7/7 passed, `106ms`**):
- Safe default profile creation & automatic corrupted JSON recovery (`recoveredFromCorrupt: true`).
- Legacy v0 flat save migration, invalid vehicle/livery/lap rejection, settings clamping.
- JSON export/import roundtrip & malformed JSON rejection.
- Customization persistence across reload, locked vehicle (`frost-blade`) & locked livery (`nordic-gold`) blocking, option sanitization.
- All 6 real gameplay achievements (`first-finish`, `first-victory`, `ice-drifter`, `nitro-specialist`, `clean-racer`, `lap-record`), vehicle & livery unlocks, separate Time Trial PB vs Quick Race best lap tracking.
- Settings validation and bounds checking.
- Static geometry merging verification (`<= 42` meshes per vehicle across all 3 variants, down from ~118), customization material isolation between instances, `>95m` distance LOD arm/strut toggling, and safe `dispose()` preserving `VARIANT_GEO_CACHE`.

## 3. Full Playwright E2E Suite Results (9/9 Passed)

| Suite | Duration | Status | Key Verified Telemetry |
|---|---:|---|---|
| `icebound-display.spec.ts` | `14.6s` | **PASS** | `720p/1080p/1440p/4K` presets, render scale `1152×648`, integrated GPU 4K cap (`1920×1080`), aspect letterbox `960×540` inside `960×720`. |
| `icebound-m1.spec.ts` | `27.7s` | **PASS** | WebGL2 half-float bloom/grading active, `Intel(R) UHD Graphics` (`MEDIUM`), `LOW: 68,932 tris` / `ULTRA: 714,278 tris`. |
| `icebound-m2.spec.ts` | `15.4s` | **PASS** | Track `1,022m`, 280 markers, real CSM (`2/3/4` cascades), planar lake (`461/666/1024`), colliders (`280/148/9409`). |
| `icebound-m3.spec.ts` | `13.5s` | **PASS** | Material shader variants (`parallax 0/3/6`), branching cracks, showcase close-ups, 3 lighting presets. |
| `icebound-m4.spec.ts` | `15.2s` | **PASS** | Height fog, mist (`0/1/8/9`), god rays (`0/6/10/16`), snow layers (`1800 HIGH`, `3200 ULTRA`), `1080p` & capped `4K`. |
| `icebound-m5.spec.ts` | `22.4s` | **PASS** | 4/4 wheel contact, `62.5 km/h` accel, `19.8°` steer, `-4.65 m/s` reverse, `21.2°` lake drift, `debugOverlapGapPx: 53`. |
| `icebound-m6.spec.ts` | `10.3s` | **PASS** | Spray (`54/780`), tire tracks (`100 segs / 345 KB`), nitro (`72.5%`, `52.9 km/h`), lake drift (`19.1°`), clean reset (`0` particles / `0` tracks). |
| `icebound-m7.spec.ts` | `12.3s` | **PASS** | 4-racer grid, AI avg `41.3 km/h`, Time Trial `0` AI, results `P1`. M7's own draw-call telemetry improved automatically (`ai1: 159`, `ai3: 233`, `ai5: 417`). |
| `icebound-m8.spec.ts` | `17.5s` | **PASS** | Main Menu & keyboard nav, locked `Frostblade` preview, Crimson/Bronze/Amber/Cyan save + Settings save verified across `page.reload()`, JSON export, 1/3/5 AI benchmarks (`154/229/302` draws, `46.7/44.6/41.0 FPS`), race finish → `RESULTS` (`first-finish` + real profile stats), Profile & Achievements screens. |

## 4. Build Notes

- `rapier-vendor` chunk emits Vite's standard `>1200 kB` informational warning (`4,334.93 kB`, `1,669.80 kB` gzip). No errors.
- `icebound-m8.spec.ts` finishes the race via scripted checkpoint teleportation solely to test `RACING → FINISHED → RESULTS → Profile → Achievements` deterministically (resulting in an honest `00:01.4` race time inside the test snapshot). Manual driving physics were separately verified by `icebound-m5.spec.ts` and `icebound-m6.spec.ts`.

## 5. Manual Verification Checklist

- [x] Brand-new player starts at Main Menu with `APEX-X` only unlocked and `0/6` achievements.
- [x] Vehicle customization (`alpine-crimson`, `forged-bronze`, `rally-amber`, `ice-cyan`) survives `page.reload()`.
- [x] Settings (`masterVolume: 0.60`, `snowIntensity: 1.25`) survive `page.reload()` and export cleanly as JSON.
- [x] Quality tier on unsaved launch matches real detected GPU tier (`MEDIUM` on Intel UHD, never forced `HIGH`).
- [x] Race completion updates `totalRaces`, `wins`, `podiums`, `cleanRaces`, unlocks earned vehicles/liveries/achievements, and preserves them when returning to Main Menu.
- [x] All 8 prior M1–M7 & Display suites pass unchanged via `/?freerun=1`.
- [ ] Direct interactive benchmark on discrete `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (not accessible from headless automated Chrome).
