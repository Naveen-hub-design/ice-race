# ICEBOUND — Milestone 10 Implementation Report

**Milestone:** M10 — Final Optimization, Complete Quality Assurance and Release Preparation  
**Version:** `1.0.0` (Release Candidate)  
**Status:** Complete & Verified (awaiting manual RTX 3050 check & user release approval)  
**Git Actions:** None (no commits, no pushes; all M1–M9 reports preserved)

## 1. Complete Codebase Audit Findings

An audit across all `76` TypeScript/GLSL/CSS source files under `src/` checked unused code, dependencies, duplicate logic, memory leaks, disposal hygiene, event listeners, error handling, state transitions, and save behavior:

1. **Per-frame/per-tick GC allocations (FIXED):**
   - `src/physics/VehiclePhysics.ts`: `getVisualState()` allocated a new `THREE.Vector3()` and `THREE.Quaternion()` on every rendered frame → replaced with pre-allocated `visualPosScratch` and `visualQuatScratch`.
   - `src/engine/GameEngine.ts`: `stepSimulation()` (60 Hz), `computeNearestOpponent()`, and `setHubActive()` allocated `new THREE.Vector3(0, 0, 1)` repeatedly, and `startRace()` allocated spawn vector/quaternion → replaced with pre-allocated `fwdScratch`, `spawnPosScratch`, `spawnQuatScratch`, and `upAxis`.
   - `src/ai/AIRacingManager.ts`: `step()` and `resetToGrid()` allocated `new THREE.Vector3(0, 1, 0)` and `new THREE.Quaternion()` → replaced with pre-allocated `upScratch` and `resetQuatScratch`. Removed unused `void this.fwdScratch`.
2. **Swapped Vehicle Model Retention Leak (FIXED):**
   - `src/engine/GameEngine.ts`: `this.disposables.add(vehicleModel)` retained a reference to the initial `RallyTruckModel` forever even after `previewVehicle()` swapped and disposed it. Changed to `this.disposables.add(() => this.vehicleModel?.dispose())`.
3. **Locked Preview Model Leak into Menu/Racing (FIXED during visual audit):**
   - Previewing locked `Glacier Titan 6X` or `Frostblade GT-R` in Vehicle Selection and clicking `Back` (or starting a race) left the preview 3D model visible despite `APEX-X` remaining equipped. Fixed in both `MainMenuHub.show()` and `GameEngine.startRace()` to restore the actually equipped `selectedVehicleId`.
4. **720p Debug Panel Vertical Scrolling Fix (FIXED):**
   - Tightened `.debug-panel` vertical padding, section gap, button padding, `.cap-list` line height, and added a sleek thin frost scrollbar (`src/ui/styles.css`). Verified programmatically via Playwright at `1280×720`: **`weatherVisibleInPanel: true`**, **`+20px` bottom breathing room**, **`+53px` gap above `.speed-card`**.
5. **Oversized Near-Camera Snowflake (FIXED during visual audit):**
   - Added a `4.2m` camera-lens clearance push and lowered near-layer size/opacity (`1.05/0.38 → 0.72/0.28`) in `src/environment/AlpineWorldScene.ts`.
6. **Dead Scratch Code & Focus Polish (FIXED):**
   - Removed unused `prev` variable in `GameEngine.stepRaceManual()`.
   - Added `:focus-visible` states on `.mini-btn` and `.swatch-btn` in `src/ui/styles.css`.
7. **Event Listener Hygiene (VERIFIED):**
   - Every `window`/`document`/`canvas` listener in `GameEngine.ts`, `InputController.ts`, `WebGL2Backend.ts`, and `MainMenuHub.ts` has a paired removal inside `dispose()`.
8. **Legacy Modules & Dependency Note (DOCUMENTED):**
   - `FoundationScene.ts`, `LightingRig.ts`, `SnowSurfaceMaterial.ts`, and `TerrainGenerator.ts` remain intentionally as preserved M1 reference modules (`TerrainGenerator.ts` is actively tested by `tests/unit/terrainAndNoise.test.ts`).
   - `meshoptimizer` in `package.json` is not directly imported because Three.js bundles its own `MeshoptDecoder` (`three/examples/jsm/libs/meshopt_decoder.module.js`); left intact to preserve lockfile compatibility.

## 2. Files Created

- `README.md` — full user/developer documentation, controls, hardware tiers, architecture, licensing, known limitations, and release checklist.
- `tests/e2e/icebound-m10.spec.ts` — M10 QA, corrupt save recovery, repeated Garage/race loops, WebGL2 context-loss recovery, 720p/1080p visual validation, 8-case benchmark matrix, and 14 screenshot captures.
- `milestone-10-implementation-report.md`
- `milestone-10-test-report.md`
- `milestone-10-performance-report.md`
- `milestone-10-visual-audit.md`
- `milestone-10-final-release-report.md`

## 3. Files Modified

- `src/config/engineConfig.ts` — bumped version to `1.0.0` / `M10`.
- `src/physics/VehiclePhysics.ts` — zero-alloc `getVisualState()`.
- `src/engine/GameEngine.ts` — zero-alloc scratches, dynamic `vehicleModel` disposal closure, equipped-vehicle restore in `startRace()`, removed dead variable in `stepRaceManual()`.
- `src/ai/AIRacingManager.ts` — zero-alloc `upScratch`/`resetQuatScratch`, removed unused `fwdScratch`.
- `src/ui/MainMenuHub.ts` — restore equipped vehicle when leaving Garage / Vehicle Bay without equipping.
- `src/environment/AlpineWorldScene.ts` — `4.2m` camera near-plane flake clearance and refined near-snow size/opacity.
- `src/ui/styles.css` — compact 720p `.debug-panel` fit, thin frost scrollbar, `:focus-visible` outlines.
