# ICEBOUND — Final Release Report (M10)

**Project:** ICEBOUND — Extreme Ice Racing  
**Version:** `1.0.0` (Release Candidate)  
**Date:** 2026-12-28  
**Git Status:** Uncommitted working tree (no commits, no tags, no pushes performed)

---

## 1. Release Readiness Assessment

**Status: RELEASE CANDIDATE — Ready for human discrete-GPU sign-off & release.**

Every automated technical, rendering, physics, AI, VFX, weather, UI, save-reliability, and regression check passes with **zero errors**, **zero console errors**, and **zero page errors**. Only one manual environment check remains honestly pending: a native visible-window benchmark on the discrete **`NVIDIA GeForce RTX 3050 6GB Laptop GPU`** (`1920×1080 @ 60 FPS` cannot be measured inside headless automated Chrome, which selects `Intel(R) UHD Graphics`).

---

## 2. What Was Optimized

- **Vehicle draw-call reduction (M8):** Material-bucketed static geometry merging + `VARIANT_GEO_CACHE` + `SHARED_STATIC_MATS` + AI dynamic `SpotLight` removal + `>95m` distance LOD reduced 5-AI draw calls from **`1,497` → `302` (`−79.8%`)**.
- **Hot-loop GC elimination (M10):** Removed per-frame/per-tick `new THREE.Vector3()` and `new THREE.Quaternion()` allocations in `VehiclePhysics.ts`, `GameEngine.ts`, and `AIRacingManager.ts`.
- **Dynamic snowfall efficiency (M9):** `geometry.setDrawRange()` scales active snow particles with zero buffer reallocations; ridge gust ribbons scale `0/2/4/6` by tier.
- **Zero-allocation weather/day blending (M9–M10):** Pre-allocated color/vector scratches across `AtmosphereSystem.ts` and `ShadowSystem.ts`, throttled PMREM rebaking.

## 3. What Was Fixed in M10

1. Disposed active vehicle via closure (`() => this.vehicleModel?.dispose()`) so Garage swaps never retain old `RallyTruckModel` references.
2. Restored the equipped `selectedVehicleId` when leaving Garage / Vehicle Bay without equipping or calling `startRace()`, eliminating locked-vehicle preview leaks.
3. Fixed the `720p` debug panel vertical fit so `Dynamic Weather` controls and all 5 telemetry rows sit completely above the fold (`+20px` slack, `+53px` clearance above `.speed-card`).
4. Added `4.2m` camera near-plane snowflake clearance and refined near-snow size/opacity to eliminate oversized foreground discs.
5. Removed dead variable in `GameEngine.stepRaceManual()` and unused `fwdScratch` in `AIRacingManager.ts`; added `:focus-visible` states on `.mini-btn` and `.swatch-btn`.
6. Fixed `isHidden()` guard in `icebound-m10.spec.ts`.

## 4. Full Testing Results

- **`tsc --noEmit`:** `0` errors
- **Vitest:** **`17/17` files, `73/73` tests passed** (`1.37s`)
- **Vite Production Build:** clean (`478ms`, `100` modules)
- **Playwright E2E (`M1–M10 + Display`):** **`11/11` suites passed**, `0` unexpected console errors, `0` page errors
- **Visual Audit:** **`14/14` M10 screenshots** (`720p` & `1080p`) inspected directly; all 3 audit defects resolved and re-verified.

## 5. Key Measured Performance (`Intel(R) UHD Graphics`, Headless Chrome)

- `1280×720 LOW` (`0 AI`, `clear`): **`35.3 FPS`**, `73 draws`, `72,294 tris`
- `1280×720 MEDIUM` (`0 AI`, `clear`): **`44.3 FPS`**, `125 draws`, `173,420 tris`
- `1280×720 MEDIUM` (`3 AI`, `light-snow`): **`39.0 FPS`**, `229 draws`, `192,126 tris`
- `1280×720 MEDIUM` (`5 AI`, `light-snow`): **`35.7 FPS`**, `302 draws`, `205,292 tris`
- `1280×720 MEDIUM` (`5 AI`, `blizzard`): **`32.9 FPS`**, `302 draws`, `205,292 tris` *(+0 draw calls!)*
- `1280×720 HIGH` (`0 AI`, `heavy-snow`): **`30.8 FPS`**, `187 draws`, `465,260 tris`
- `1280×720 ULTRA` (`0 AI`, `clear`): **`28.4 FPS`**, `204 draws`, `721,028 tris`
- `1920×1080 MEDIUM` (`3 AI`, `light-snow`): **`22.5 FPS`**, `229 draws`, `192,126 tris`

## 6. Remaining Limitations

1. **RTX 3050 6GB `1920×1080 @ 60 FPS`:** Pending manual visible-browser measurement on discrete GPU.
2. **Single alpine track event** (`Alpine Valley Open`, `1,022m`) ready for future circuit additions.
3. **Browser VSync** bound to `requestAnimationFrame`.
4. **Procedural audio only** (no continuous background music stems).
5. **Shader/sheet approximations** documented honestly for god rays, lake mist, ridge gusts, snow accumulation, and glacier SSS.
6. **Preserved M1 reference modules** (`FoundationScene.ts`, `LightingRig.ts`, `SnowSurfaceMaterial.ts`, `TerrainGenerator.ts`).

## 7. Complete Milestone Deliverable Index

- [README.md](file:///d:/projects/race%20game/README.md)
- [milestone-10-implementation-report.md](file:///d:/projects/race%20game/milestone-10-implementation-report.md)
- [milestone-10-test-report.md](file:///d:/projects/race%20game/milestone-10-test-report.md)
- [milestone-10-performance-report.md](file:///d:/projects/race%20game/milestone-10-performance-report.md)
- [milestone-10-visual-audit.md](file:///d:/projects/race%20game/milestone-10-visual-audit.md)
- All earlier reports `milestone-1-*` through `milestone-9-*` preserved untouched.

---

**Awaiting your explicit approval before any Git commit, tag, push, or release action.**
