# ICEBOUND — RTX 3050 6GB Thermal Benchmark: Before vs After

**Date:** 2026-12-28  
**Hardware:** `NVIDIA GeForce RTX 3050 6GB Laptop GPU` (driver `621.47`, `6144 MiB` VRAM, polled via `nvidia-smi` every `500 ms`)  
**Display Target:** **`1920×1200`** (`1536×960` CSS × `1.25` DPR), **`ULTRA`**, **`60 FPS` cap**, `WebGL2`, `golden-sunset`, `12 s` (`menu`/`garage`) / `14 s` (racing scenarios)  
**Measurement Note:** Earlier `1920×1080` benchmarks are listed separately in **Section 4** and are **never mixed** with the new `1920×1200` gameplay measurements below.

---

## 1. Overall Summary (`1920×1200 ULTRA 60 FPS` — `before-clean` vs `after-rtx-h` 7/7 Clean)

> **Honest measurement distinction:**  
> - **`before-clean`** ran in **visible Chrome** (`headless: false`, DWM composited) on the RTX 3050 with all 7 scenarios locked at `~60.0 FPS`.  
> - **`after-clean`** ran in **visible Chrome** (`headless: false`) and stayed unthrottled on 4/7 scenarios (`menu`, `garage`, `normal-race`, `ai5-light`) before Chrome's unattended `1016.7 ms` `1 Hz` `rAF` idle throttle kicked in on scenarios 5–7.  
> - **`after-rtx-h`** ran the **final built bundle** (including the `AlpineTerrainMaterial.ts` `alpMedUv` domain-match fix) on the **exact same RTX 3050 D3D11 GPU** (`headless: true`), completing **7/7 scenarios cleanly at `59.5–60.0 FPS`**. Note that `headless: true` omits ~`1–2 W` / `~3–4 pp` Windows DWM visible-window compositing overhead, clearly visible when cross-checked against `after-clean` in **Section 2**.

| Metric (7-scenario range / total) | Before (`before-clean`, visible) | After (`after-rtx-h`, D3D11 RTX 3050) | Delta |
|---|---:|---:|---:|
| **GPU utilization (avg per scenario)** | `64.8% – 75.3%` | **`42.4% – 54.9%`** | **`-18.1` to `-22.4 pp`** (`-27%` to `-35%`) |
| **GPU temperature (avg / peak across run)** | `63.7 → 80.5°C` (max `81.1°C`) | **`65.0 → 76.1°C`** (max `76.4°C`) | **`-4.4°C` avg / `-4.7°C` peak** |
| **GPU power draw (avg per scenario)** | `38.8W – 45.1W` | **`30.9W – 38.6W`** | **`-5.7W` to `-8.4W`** (`-13%` to `-20%`) |
| **GPU graphics clock (avg, racing)** | `1585 – 1620 MHz` | **`1657 – 1672 MHz`** | **`+49` to `+84 MHz`** (less power throttle) |
| **VRAM usage (avg)** | `1,520 – 1,605 MiB` | **`1,488 – 1,560 MiB`** | `~25%` of `6,144 MiB` |
| **Average FPS** | `58.7 – 60.1 FPS` | **`59.5 – 60.0 FPS`** | Locked `60 FPS` |
| **1% low FPS (`1000 / p99Ms`)** | `58.1 – 58.5 FPS` | **`57.8 – 58.8 FPS`** | Stable |
| **Frame time (`p50 / p99`)** | `16.7 / 17.1–17.2 ms` | **`16.6–16.7 / 17.0–17.3 ms`** | Locked `16.7 ms` |
| **`SwPowerCap` throttle ticks (total)** | `92 / 162` (`56.8%`) | **`15 / 162` (`9.3%`)** | **`-84%` power-cap events** |
| **Thermal throttling (`SwThermal` / `HwThermal`)** | **`0 / 162`** | **`0 / 162`** | **Zero thermal throttling** |

---

## 2. Clean Visible-Chrome 1:1 Pairs (`before-clean` vs `after-clean`, `headless: false`)

Exact same visible Chrome window, DPR (`1.25×`), `1536×960` CSS (`1920×1200` render), and RTX 3050 D3D11 backend on the 4 scenarios where visible Chrome remained unthrottled (`maxDt: 17.1–66.9 ms`, `0–1 GpuIdle`):

| Scenario | GPU Util (Before → After) | Power (Before → After) | Temp avg (Before → After) | GrClk (Before → After) | `SwPowerCap` (Before → After) | FPS / 1% Low (After) |
|---|---|---|---|---|---|---|
| **Main Menu** | `64.8% → 49.0%` (`-15.8 pp`) | `38.8W → 33.1W` (`-5.7W`) | `63.7°C → 67.2°C`* | `1606 → 1611 MHz` | `2/21 → 0/21` | `59.4 / 58.1` |
| **Garage** | `67.5% → 49.9%` (`-17.6 pp`) | `42.6W → 35.2W` (`-7.4W`) | `70.1°C → 70.7°C`* | `1655 → 1674 MHz` | `10/21 → 0/21` | `60.0 / 58.8` |
| **Normal Race (0 AI, light)** | `72.6% → 54.1%` (`-18.5 pp`) | `42.5W → 37.1W` (`-5.4W`) | `73.4°C → 72.3°C` (`-1.1°C`) | `1620 → 1672 MHz` | `10/24 → 1/24` | `60.0 / 58.8` |
| **Five-AI Race (light)** | `70.3% → 55.6%` (`-14.7 pp`) | `44.8W → 37.4W` (`-7.4W`) | `75.4°C → 74.5°C` (`-0.9°C`) | `1585 → 1670 MHz` | `15/24 → 3/24` | `60.0 / 59.2` |

`*` Short `12 s` runs inherit starting heatsink temperature from the preceding run (`after-clean` started slightly warmer: `60.3°C` min vs `54.8°C` min in `before-clean`). Notice power dropped **`-5.4W` to `-7.4W`** and `SwPowerCap` dropped **`37/90 → 4/90` (`-89%`)** under identical visible-Chrome conditions!

---

## 3. Full 7-Scenario `1920×1200 ULTRA 60 FPS` Breakdown (`before-clean` vs `after-rtx-h`)

| Scenario | Avg FPS (B → A) | 1% Low (B → A) | Lake Δ (B → A) | Draws (B → A) | Util avg (B → A) | MemUtil (B → A) | Power avg (B → A) | Temp avg / max (B → A) | GrClk (B → A) | `SwPowerCap` (B → A) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`menu`** | `59.4 → 59.5` | `58.1 → 58.8` | `60 → 60` | `146 → 146` | `64.8% → 42.4%` | `13.4% → 12.0%` | `38.8W → 30.9W` | `63.7/67.0 → 65.0/67.3°C` | `1606 → 1613` | `2/21 → 0/21` |
| **`garage`** | `60.0 → 60.0` | `58.1 → 58.5` | `60 → 60` | `150 → 150` | `67.5% → 45.9%` | `14.0% → 13.4%` | `42.6W → 34.2W` | `70.1/72.0 → 68.5/69.8°C` | `1655 → 1680` | `10/21 → 0/21` |
| **`normal-race`** | `60.0 → 60.0` | `58.1 → 58.5` | `421 → 333` | `205 → 203` | `72.6% → 50.0%` | `15.8% → 14.4%` | `42.5W → 36.2W` | `73.4/74.7 → 71.6/73.1°C` | `1620 → 1672` | `10/24 → 1/24` |
| **`ai5-light`** | `60.0 → 60.0` | `58.1 → 58.8` | `303 → 170` | `208 → 209` | `70.3% → 51.0%` | `15.8% → 14.8%` | `44.8W → 37.1W` | `75.4/76.6 → 73.1/74.0°C` | `1585 → 1669` | `15/24 → 0/24` |
| **`ai5-heavy`** | `60.1 → 60.0` | `58.1 → 58.8` | `420 → 286` | `184 → 265` | `65.6% → 47.5%` | `15.0% → 13.9%` | `42.0W → 35.6W` | `76.8/78.1 → 74.4/75.7°C` | `1617 → 1666` | `13/24 → 5/24` |
| **`blizzard-nitro`** | `58.7 → 60.0` | `58.1 → 58.5` | `270 → 271` | `318 → 314` | `75.3% → 54.9%` | `14.6% → 14.5%` | `44.3W → 38.6W` | `78.7/79.3 → 76.0/76.3°C` | `1590 → 1657` | `21/24 → 5/24` |
| **`lake`** | `60.0 → 60.0` | `58.5 → 57.8` | `70 → 71` | `158 → 162` | `74.8% → 53.0%` | `15.9% → 14.7%` | `45.1W → 37.8W` | `80.5/81.1 → 76.1/76.4°C` | `1608 → 1667` | `21/24 → 4/24` |

*(Excluded throttled runs: `after-clean` scenarios 5–7 and `after-final` scenarios 1–7 recorded `maxDt: 1016.6–1017.2 ms` and `GpuIdle: 16–21/25` due to Chrome's unattended `1 Hz` `rAF` throttle; they are deliberately omitted from performance deltas.)*

---

## 4. Distinction From Earlier `1920×1080` Benchmarks

Do not confuse the new **`1920×1200`** thermal investigation runs above with the earlier **`1920×1080`** optimization milestone runs (documented in [gpu-benchmark-before-after.md](file:///d:/projects/race%20game/gpu-benchmark-before-after.md)):

| Benchmark Set | Resolution | Pixel Count | Chrome Mode | Key Baseline → Result |
|---|---|---|---|---|
| **Earlier GPU Opt (M10+)** | `1920×1080` | `2,073,600 px` | Headless D3D11 RTX 3050 | `ULTRA 60`: `80.7% → 69.3%` util, `40.9W → 27.3W` power, `685 → 73` lake renders |
| **This Thermal Investigation** | `1920×1200` (`1.25×` DPR) | `2,304,000 px` (`+11.1%` px) | Visible (`4/7` clean after) + D3D11 (`7/7` clean after) RTX 3050 | `ULTRA 60` (`lake`): `74.8% → 53.0%` util, `45.1W → 37.8W`, `80.5 → 76.1°C`, `SwPowerCap 92 → 15/162` |
| **Playwright E2E Suite** | `1280×720` / `1920×1080` | Varied | Headless **`Intel(R) UHD Graphics`** | Functional regression only (`12/12` pass); **NOT** RTX 3050 data |
