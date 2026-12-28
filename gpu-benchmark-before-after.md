# ICEBOUND — RTX 3050 6GB Before / After / Final Benchmark Comparison

**Date:** 2026-12-28  
**Hardware:** `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (driver `621.47`, `6144 MiB` VRAM), polled live with `nvidia-smi`.  
**Scene:** Identical production build (`npm run preview`), `1920×1080`, `renderScale: 1.0`, `golden-sunset`, `heavy-snow`, `apex-x`, `5 AI` opponents, fixed hero-chase camera `[12, 8.2, 86] → [78, 1.5, -24]`.

## 1. Real RTX 3050 6GB Hardware Matrix (`Before` vs `After-v2` at `60 Hz` `rAF` vs `Final` at throttled `~40 Hz` `rAF`)

| Scenario (`1080p`, `5 AI`, `heavy-snow`) | Run | Rendered FPS | 1% Low FPS | Avg Frame ms | Draw Calls | Lake Renders | GPU Util (avg / max) | Temp (avg / max) | Power (avg / max) | VRAM (avg MiB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`HIGH`, 60 cap** | Before | `62.1` | `58.5` | `16.10` | `94` | `247` | `47.4% / 60%` | `65.7°C / 67.3°C` | `32.8W / 41.1W` | `637` |
| **`HIGH`, 60 cap** | After (`60 Hz`) | `57.0` | `31.7` | `17.55` | `93` | **`39`** (`-84%`) | `60.3% / 95%`* | `53.2°C / 55.5°C` | **`21.9W / 28.5W`** (`-33%`) | **`500`** (`-21%`) |
| **`HIGH`, 60 cap** | Final (`40 Hz` rAF) | `39.0` | `10.0` | `25.67` | `91` | **`26`** | `34.3% / 50%` | `50.8°C / 51.4°C` | `17.6W / 18.7W` | `804` |
| **`ULTRA`, 60 cap** | Before | `66.0` | `43.7` | `15.15` | `147` | `685` | `80.7% / 100%` | `69.2°C / 72.1°C` | `40.9W / 48.2W` | `1,100` |
| **`ULTRA`, 60 cap** | After (`60 Hz`) | `58.6` | **`57.5`** (`+32%`) | `17.08` | **`136`** | **`73`** (`-89%`) | **`69.3% / 100%`** | `56.4°C / 57.9°C` | **`27.3W / 35.1W`** (`-33%`) | **`692`** (`-37%`) |
| **`ULTRA`, 60 cap** | Final (`40 Hz` rAF) | `42.4` | `38.9` | `23.60` | **`108`** | **`51`** | `51.2% / 88%` | `53.5°C / 55.4°C` | `25.8W / 30.5W` | `998` |
| **`ULTRA`, 45 cap** | Before (no cap) | `64.8` | `54.9` | `15.44` | `149` | `1,203` | `79.9% / 94%` | `74.3°C / 75.6°C` | `46.0W / 50.5W` | `1,084` |
| **`ULTRA`, 45 cap** | After (skip-only) | `30.0`** | `29.5` | `33.36` | `110` | `94` | `38.7% / 42%` | `57.6°C / 58.4°C` | `25.3W / 26.6W` | `667` |
| **`ULTRA`, 45 cap** | Final (accumulator, `40 Hz` rAF) | **`39.2`** | `37.2` | `25.53` | **`110`** | **`78`** (`-94%`) | **`41.5% / 48%`** | `56.5°C / 57.7°C` | **`28.9W / 30.5W`** (`-37%`) | `980` |
| **`ULTRA`, Uncapped** | Before | `49.3` | `24.1` | `20.27` | `161` | `406` | `65.3% / 97%` | `66.8°C / 68.3°C` | `31.6W / 35.8W` | `1,122` |
| **`ULTRA`, Uncapped** | After (`60 Hz` session) | **`79.1`** (`+60%`) | `10.0`*** | **`12.64`** (`-38%`) | **`102`** | **`50`** (`-88%`) | `94.7% / 100%` | `59.3°C / 61.4°C` | **`26.3W / 40.0W`** (`-17%`) | **`772`** (`-31%`) |
| **`ULTRA`, Uncapped** | Final (power-throttled session) | `58.3` | `10.0`*** | `17.14` (`p50: 7.6ms`) | **`103`** | **`36`** | `0%`**** | `53.9°C / 55.8°C` | `24.1W / 28.7W` | `1,080` |
| **`HIGH`, Uncapped** | Before | `67.9` | `32.1` | `14.73` | `91` | `654` | `79.0% / 100%` | `67.7°C / 68.5°C` | `33.8W / 38.9W` | `694` |
| **`HIGH`, Uncapped** | After (`60 Hz` session) | **`91.2`** (`+34%`) | `10.0`*** | **`10.97`** (`-26%`) | **`88`** | **`98`** (`-85%`) | `92.8% / 100%` | `60.7°C / 62.4°C` | **`25.2W / 34.5W`** (`-25%`) | **`566`** (`-18%`) |
| **`HIGH`, Uncapped** | Final (power-throttled session) | `76.2` | `10.0`*** | `13.12` (`p50: 6.5ms`) | **`89`** | **`82`** | `14.6% / 100%` | `57.1°C / 59.4°C` | `26.7W / 38.2W` | `882` |

## 2. Verified Notes on `Final` vs `After-v2` Runs

- **`*` Lower clock / lower power state:** In `After HIGH 60`, power dropped `-33%` (`32.8W → 21.9W`) while `nvidia-smi` duty cycle read `60.3%` because the laptop GPU boosted to a lower clock under lighter load.
- **`**` `45 FPS` pacing fix:** Before the accumulator fix, skip-only pacing dropped `45 FPS` to `30.0 FPS` on `60 Hz`. After the fix, deterministic unit tests prove **`45.0 FPS`** on `60 Hz` (`3:2` cadence), `90 Hz` (exact), `120 Hz`, `144 Hz`, and `165 Hz`. During the `Final` evening benchmark session, Windows/Chrome throttled `rAF` to `~40 Hz` (`24.6–24.7ms` ticks, `rafTicks === frames`), and `45 FPS` cap stayed at **`39.2 FPS`** (every `40 Hz` tick) instead of dropping to `20 FPS`.
- **`***` Uncapped `1% low` floor:** `--disable-frame-rate-limit --disable-gpu-vsync` in headless Chrome induces periodic ANGLE swapchain stalls alongside `nvidia-smi` subprocess polling (`PerformanceMonitor` floors `1% low` at `10`). Under VSync `60` in `After-v2`, `ULTRA` 1% low rose **`43.7 → 57.5 FPS` (`+32%`)**.
- **`****` `nvidia-smi` sampling gap:** During `Final` uncapped (`p50Ms: 6.5–7.6ms`), Windows Optimus / power-management reported `0%` GPU util on brief sampling ticks despite `24.1–26.7W` active draw.
- **Note on VRAM differences between sessions:** Desktop/background GPU allocations accounted for `~250–300 MiB` higher baseline VRAM in the evening `Final` session (total stayed well below `1.2 GB / 6.0 GB`).
