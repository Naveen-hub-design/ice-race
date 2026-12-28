# ICEBOUND — RTX 3050 6GB Targeted GPU Optimization Report (Final Validated)

**Date:** 2026-12-28  
**Measured Hardware:** `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (driver `621.47`, `6144 MiB` VRAM), Chrome via `--use-gl=angle --use-angle=d3d11 --force_high_performance_gpu` + live `nvidia-smi` polling.  
**Host Display:** `1920×1200`, `CurrentRefreshRate: 60 Hz` (`MaxRefreshRate: 165 Hz` supported via Windows Display Settings).

## 1. Bottleneck Diagnosis (Before Changes)

Baseline `1920×1080` (`5 AI`, `heavy-snow`, `golden-sunset`) isolated the exact gap between `HIGH` (`47.4% util`, `32.8W`, `637 MiB`) and `ULTRA` (`80.7%–100% util`, `40.9–46.0W`, `1,100 MiB`):

1. **VRAM was NOT the bottleneck** (`1.10 GB / 6.0 GB` used at `ULTRA 1080p`).
2. **Shadows (`4 × 4096×4096` = `67.1M` depth texels/frame):** Over 5× `HIGH` (`3 × 2048` = `12.6M`), paired with overly wide `lightFar: 2200` and `lightMargin: 220`.
3. **Frozen lake planar `Reflector` (`1024×1024` every frame on `ULTRA`):** Rendered the full alpine scene (`~708K` tris, including snow particles & gust ribbons) every frame even when stationary or facing away (`685–1,203` reflection renders per run).
4. **Full-resolution post-processing:** `UnrealBloomPass` ran its 5-mip HDR `HalfFloat` pyramid at full `1920×1080`; `GodRaysShader` ran `16` full-screen HDR taps/pixel (`~33.2M` reads/frame).
5. **Mist overdraw & JS particle loop overhead:** `VolumetricMistSystem` ran `5` noise octaves/pixel across `3` full-lake `DoubleSide` sheets + `6` glacier plumes; `AlpineWorldScene` used `getX/Y/Z/setXYZ` per snowflake.
6. **Frame-rate cap pacing defect on `60 Hz` displays:** Initial naive `elapsedMs < minIntervalMs - 1.5` check caused `45 FPS` to silently drop to `30.0 FPS` on `60 Hz` VSync panels.

## 2. Targeted Optimizations Implemented

| System | File | Optimization | Visual Impact |
|---|---|---|---|
| Cascaded Shadows | [graphicsProfiles.ts](file:///d:/projects/race%20game/src/config/graphicsProfiles.ts), [ShadowSystem.ts](file:///d:/projects/race%20game/src/rendering/ShadowSystem.ts) | `ULTRA` `mapSize: 4096 → 3072`, `shadowDistance: 480 → 440` (`-44%` shadow texels, monotonic `0 < 1024 < 2048 < 3072` preserved); tighter `lightFar: 2200 → 1300`, `lightMargin: 220 → 140`. | Negligible — tighter frustum keeps near-vehicle shadows crisp. |
| Planar Lake Reflections | [FrozenLakeSystem.ts](file:///d:/projects/race%20game/src/environment/FrozenLakeSystem.ts), [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) | `ULTRA` `resolutionScale: 1.0 → 0.75` (`768×768`), `updateIntervalFrames: 1 → 2`, `maxDistance: 720 → 580`. Zero-alloc `THREE.Frustum` culling, stationary-camera skip (`12`-frame refresh), distance-adaptive `2×` interval beyond `240m`, force-refresh on atmosphere/profile change, particle-layer hiding during mirror pass. | Indistinguishable beneath ice ripples & frost blur; `lakeRenders` dropped `84%–92%`. |
| Bloom & God Rays | [PostProcessingPipeline.ts](file:///d:/projects/race%20game/src/rendering/PostProcessingPipeline.ts) | Half-resolution `UnrealBloomPass` mip chain (`960×540` at `1080p`, `~75%` less bandwidth). Half-resolution `godRaysTarget` RT with radial early-out, CPU `sunVisibility` zero-draw skip, `12` taps on `ULTRA` (from `16`), and additive composite merged into `ColorGradingShader`. | Emissive glow and solar shafts match baseline closely. |
| Mist & Snow Particles | [VolumetricMistSystem.ts](file:///d:/projects/race%20game/src/environment/VolumetricMistSystem.ts), [AlpineWorldScene.ts](file:///d:/projects/race%20game/src/environment/AlpineWorldScene.ts) | Replaced `ib_fbm(3) + ib_fbm(2)` with `ib_fbm(2) + ib_noise2` (`-40%` ALU) + `camDist > 760m` discard; direct `Float32Array` snow particle updates. | Soft mist wisps and blizzard density preserved. |
| Debt-Free Frame Pacing (`45 FPS` Fix) | [GameLoop.ts](file:///d:/projects/race%20game/src/core/GameLoop.ts), [settingsConfig.ts](file:///d:/projects/race%20game/src/config/settingsConfig.ts), [GameEngine.ts](file:///d:/projects/race%20game/src/engine/GameEngine.ts), [MainMenuHub.ts](file:///d:/projects/race%20game/src/ui/MainMenuHub.ts), [main.ts](file:///d:/projects/race%20game/src/main.ts) | Replaced skip-only check with debt-free accumulator (`nextFrameDueMs`, `0` busy-wait), resetting cleanly on cap changes and clamping lag spikes. Added passive `detectedRefreshHz` detection + live pacing note in Settings UI (`data-testid="fps-pacing-note"`). Added `30 FPS` as a clean uniform VSync-divisible alternative alongside `60 FPS`, `45 FPS`, and `Uncapped`. | `45 FPS` now maintains **`45.0 FPS`** via `3:2` VSync cadence on `60 Hz` (never drops to `30 FPS`), and tracks exact `45.0 FPS` across `90 / 120 / 144 / 165 Hz` (verified in unit tests). |

## 3. Refresh-Rate & VSync Limitation (Honest Documentation)

- Browser `requestAnimationFrame` is quantized strictly to integer display VSync boundaries. On a `60 Hz` panel (`16.67ms` ticks), a perfectly uniform `22.22ms` (`45 FPS`) cadence is mathematically impossible without disabling compositor VSync.
- **Implemented behavior:**
  - `60 FPS` on `60 Hz`: uniform `16.7ms` pacing (`60.0 FPS`).
  - `45 FPS` on `60 Hz`: **`3:2` VSync cadence** (`16.7ms / 16.7ms / 33.3ms` repeating → exact **`45.0 FPS`** rendered; **never** silently drops to `30 FPS`, zero busy-wait). Settings UI warns the player clearly and suggests `30 FPS`, `60 FPS`, or `Uncapped` for uniform VSync pacing.
  - `45 FPS` on `90 Hz`: exact uniform divisor (`1` frame per `2` ticks).
  - `45 FPS` on `120 / 144 / 165 Hz`: exact `45.0 FPS` average across refresh ticks with UI pacing notice.
  - `30 FPS` on `60 Hz`: exact uniform divisor (`33.3ms` constant).
  - `Uncapped`: renders every `rAF` tick.
- Note: Switching the laptop display to `165 Hz` (supported by hardware) reduces VSync quantization to `6.06ms` ticks.
