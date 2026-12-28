# ICEBOUND — Milestone 8 Implementation Report

**Milestone:** M8 — Optimization, Garage, Progression and Game Polish  
**Version:** `0.8.0`  
**Status:** Complete & Verified (awaiting approval before M9)  
**Git Actions:** None (no commits, no pushes; all M1–M7 reports preserved)

## 1. Objectives & Summary

M8 transforms ICEBOUND from a racing prototype into a replayable standalone racing game while resolving M7's primary rendering bottleneck (draw-call inflation with multiple AI vehicles):

1. **Draw-call & Rendering Optimization (Highest Priority):** Static vehicle submeshes merged per material bucket via `BufferGeometryUtils.mergeGeometries`, cached globally per vehicle variant (`VARIANT_GEO_CACHE`), shared immutable neutral materials (`SHARED_STATIC_MATS`), AI dynamic `SpotLight` removal, caliper/shadow culling for AI, and `>95m` distance LOD hiding wheel suspension arms/struts. **5-AI draw calls dropped from `1,497` to `302` (`−79.8%`)** and FPS jumped from `26.0` to `41.0` (`+57.7%`) on `Intel(R) UHD Graphics` at `1280×720 MEDIUM`.
2. **Standalone Main Menu & Navigation:** `/` now launches into a frosted-glass left-rail Main Menu over the live idling vehicle and sunset alpine valley (`Play`, `Quick Race`, `Time Trial`, `Garage`, `Vehicle Selection`, `Settings`, `Records`, `Credits`) with keyboard (`ArrowUp`/`ArrowDown`, `Enter`, `Escape`) and mouse navigation. The developer free-run regression route is preserved at `/?freerun=1`.
3. **Garage, Vehicle Selection & Live Customization:** 3 distinct shared-geometry vehicle variants (`APEX-X Arctic`, `Frostblade GT-R`, `Glacier Titan 6X`), interactive OrbitControls inspection (`Drag to rotate · Scroll to zoom`), unlock conditions, performance stat bars, and 6 customization categories (`Body Paint`, `Livery`, `Wheel Finish`, `Rim Color`, `Accent Color`, `Headlight Tint`) with `Save Look`, `Restore`, and `Reset` actions. Shared neutral materials are never mutated per vehicle.
4. **Progression, Achievements & Versioned Save System:** `SaveDataV1` (`icebound_save_v1`) handles versioned persistence, schema validation, legacy v0 migration, corrupted JSON recovery, safe defaults, and JSON export/import. Six real achievements (`First Finish`, `First Victory`, `Ice Drifter`, `Nitro Specialist`, `Clean Racer`, `Lap Record`) and vehicle/livery unlocks trigger strictly from gameplay events.
5. **Persistent Settings & Audio Polish:** Volume sliders (`Master`, `Engine`, `Effects`, `Ambience`), graphics tier, display resolution, internal render scale, VSync note (`requestAnimationFrame`), default camera, motion/shake effects toggle, snow particle intensity, language-ready `locale: 'en'`, procedural UI cues (`click`, `select`, `customize`, `transition`), and save backup export/import.

## 2. Files Created

| File | Responsibility |
|---|---|
| `src/config/vehiclesCatalog.ts` | 3 vehicle variants with handling specs & unlock labels; 6 customization option catalogs; `sanitizeCustomization()`, `resolveCustomizationToLivery()`. |
| `src/config/settingsConfig.ts` | `GameSettings` schema, defaults, and `sanitizeSettings()` validation bounds. |
| `src/progression/SaveSystem.ts` | Versioned `SaveDataV1` (`icebound_save_v1`), `createDefaultSave()`, `migrateAndValidateSave()`, `loadSave()` with corrupted JSON recovery, `persistSave()`, `exportSaveJson()`, `importSaveJson()`. |
| `src/progression/ProgressionManager.ts` | Persistent stats, event best lap / Time Trial records, vehicle & livery unlock evaluation, 6 real gameplay achievements, toast unlock queue. |
| `src/ui/MainMenuHub.ts` | Main Menu rail, Vehicle Selection, Garage Customization, Settings, Records/Profile/Achievements, and Credits panels with keyboard navigation. |
| `tests/unit/m8ProgressionAndOptimization.test.ts` | 7 unit tests covering save/load, migration, corruption recovery, export/import, unlock gates, customization isolation, achievements, settings bounds, merged mesh counts, and distance LOD. |
| `tests/e2e/icebound-m8.spec.ts` | End-to-end suite verifying Main Menu, keyboard nav, Vehicle Selection, Garage customization + Settings persistence across reload, Export JSON, apples-to-apples 1/3/5 AI benchmarks, race completion, Results, Profile, Achievements, and 10 screenshots. |

## 3. Files Modified

| File | Changes |
|---|---|
| `src/vehicles/RallyTruckModel.ts` | Merged static body into ~11 material-bucketed geometries via `mergeGeometries`; merged tire shoulders and recessed open-barrel beadlock 6-spoke forged alloy rims; `VARIANT_GEO_CACHE` for `apex-x`, `frost-blade`, `glacier-titan`; `SHARED_STATIC_MATS`; AI dynamic `SpotLight`/caliper/trim-shadow removal; `applyCustomization()`; `setDistanceLod(>95m)`; variant-aware steering wheel height; safe `dispose()` preserving cached shared assets. |
| `src/ai/AIRacingManager.ts` | Cycles AI across all 3 shared-geometry variants (`apex-x`, `frost-blade`, `glacier-titan`) with `isAI: true` and passes `cameraPos` into `model.setDistanceLod(dist)`. |
| `src/audio/VehicleAudioSystem.ts` | Added `setVolumes(master, engine, effects, music)`, `getVolumes()`, and procedural `playUiCue('click' | 'select' | 'customize' | 'transition')` wired through existing mute/volume controls. |
| `src/effects/VehicleVfxManager.ts` | Added `reattachToTruck(nextModel)` so swapping the player's vehicle variant in the Garage moves `exhaustRig` and `headlightCones` cleanly without leaks. |
| `src/engine/CameraController.ts` | Added `setShowcaseMode('none' | 'menu' | 'garage')` and `updateShowcase()` with slow title-screen orbit and right-stage offset framing so vehicles sit unobstructed beside the left-hand drawers; enabled interactive OrbitControls rotate/zoom in Garage. |
| `src/environment/AlpineWorldScene.ts` | Added `setSnowIntensityScale(scale)` modulating drifting snow opacity and wind speed from persistent settings. |
| `src/engine/GameEngine.ts` | Wired `ProgressionManager`, `?freerun=1` boot detection, initial unsaved `qualityTier` sync to `capabilities.recommendedTier`, live `previewVehicle()`/`selectVehicle()`/`saveCustomization()`, persistent settings & save export/import, gameplay stat/collision/achievement tracking, AI `cameraPos` LOD forwarding, and `motionEffects` shake scaling. |
| `src/ui/RaceOverlays.ts` | Added `setPresetMode()`, `onOpenMainMenu`, `Rematch` / `Race Setup` / `Main Menu` result actions, and fixed `1 LAPS` → `1 LAP` pluralization. |
| `src/ui/DrivingHud.ts` | Added `MENU` button, `Main Menu` pause action, and `achievement-toast` notification overlay with auto-hide timer. |
| `src/ui/GameShell.ts` | Added `setVisible(visible)` to hide HUD chrome on Menu/Garage screens. |
| `src/ui/DebugPanel.ts` | Added `setVisible(visible)` to hide debug dock on Menu/Garage screens (still toggleable via backtick). |
| `src/ui/styles.css` | Added M8 Hub, Rail, Drawer, Vehicle Cards, Swatches, Settings, Records, Achievement Cards, compact top-right Toast styles, and `.debug-dock[hidden] { display: none; }`. |
| `src/main.ts` | Instantiated `MainMenuHub`, synced hub/shell/HUD/debug visibility, wired `saveChange` & `achievementUnlocked` events, exposed M8 hooks on `window.__ICEBOUND__`, and updated initial boot state. |
| `src/config/engineConfig.ts` | Bumped `version` to `0.8.0` and `milestone` to `M8`. |
| `tests/e2e/icebound-{display,m1,m2,m3,m4,m5,m6,m7}.spec.ts` | Changed `page.goto('/')` to `page.goto('/?freerun=1')` to test the preserved developer free-run route while `/` launches into the Main Menu. |

## 4. Architecture Notes

### Vehicle Customization Isolation
Each `RallyTruckModel` keeps mutable livery materials (`paintMat`, `trimMat`, `primaryMat`, `secondaryMat`, `rimMat`, `headlightLensMat`, `brakeLightMat`, `reverseLightMat`) per instance while sharing immutable neutral geometry (`VARIANT_GEO_CACHE`) and neutral materials (`SHARED_STATIC_MATS`: wheel wells, steel, glass, tire rubber, calipers, fog lenses). Editing swatches in the Garage updates only the previewed vehicle and never leaks across AI or peer instances.

### Save System & Schema Migration
- Key: `icebound_save_v1`, `schemaVersion: 1`.
- Corrupted JSON triggers automatic recovery to `createDefaultSave()` and persists a clean baseline.
- Legacy v0 flat objects migrate cleanly into nested `profile`, validating finite positive stats, stripping invalid/unknown IDs, resetting locked or unknown `selectedVehicleId` to `'apex-x'`, and clamping all numeric settings.
- Export/Import uses validated JSON with graceful rejection of malformed input.

## 5. Known Limitations & Honest Notes

1. **Handling specs in `vehiclesCatalog.ts` are currently metadata & UI stat bars:** `VehiclePhysics.ts` continues using the validated M5 `APEX-X` Rapier physics parameters so M5–M7 handling regressions are untouched; per-variant Rapier physics tuning (`topSpeedScale`, `massKg`, `powderGripBonus`) is cleanly defined in `vehiclesCatalog.ts` and ready to wire when approved.
2. **Menu/Garage background music:** Procedural `musicVolume` / `Ambience` slider and gain tracking are persisted and wired, while continuous background music stems are omitted (only procedural UI/vehicle Web Audio cues are active — zero unlicensed assets).
3. **Browser VSync control:** WebGL browsers synchronize presentation via `requestAnimationFrame`; the VSync setting is stored and clearly labeled `VSync (Browser rAF Sync)`.
4. **RTX 3050 benchmark status:** Automated Playwright Chrome always selects `Intel(R) UHD Graphics`. Direct `1920×1080 @ 60 FPS` measurement on the RTX 3050 6GB Laptop GPU has **not** been executed in this headless run and is therefore not claimed as achieved.
5. **Single track event:** `RACE_EVENTS` currently contains 1 event (`Alpine Valley Open`); the event-keyed `bestLapByEvent` / `timeTrialBestByEvent` maps are ready for additional tracks.
