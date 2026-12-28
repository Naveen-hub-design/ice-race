# ICEBOUND — Milestone 10 Visual Audit

**Date:** 2026-12-28  
**Resolutions Audited:** `1280×720` and `1920×1080` (`MEDIUM` profile, `Intel(R) UHD Graphics`)  
**Screenshots Reviewed:** **14/14** captured and inspected directly (plus 4 re-verified post-fix).

## 1. Visual Audit Table

| # | Screenshot | Res | Status | Notes |
|---:|---|---:|---|---|
| 1 | `test-results/m10-main-menu-720p.png` | `720p` | **PASS** *(re-verified)* | Clean left rail, golden sunset valley, idling `APEX-X`, giant near-lens snow disc eliminated after `4.2m` camera clearance fix. |
| 2 | `test-results/m10-main-menu-1080p.png` | `1080p` | **PASS** *(re-verified)* | Crisp scaling at Full HD; correctly displays equipped **`APEX-X Arctic`** (white/orange/cyan) after exiting locked `Glacier Titan` preview. |
| 3 | `test-results/m10-garage-apex-x.png` | `720p` | **PASS** | `APEX-X Arctic` with real physics specs (`166 km/h`, `6.79 m/s²`, `100%`, `STD`, `1650 kg`). |
| 4 | `test-results/m10-garage-frost-blade.png` | `720p` | **PASS** | Sleek blue `Frostblade GT-R` coupe (`177 km/h`, `8.02 m/s²`, `108%`, `-5%`, `1480 kg`), beadlock 6-spoke wheels crisp. |
| 5 | `test-results/m10-garage-glacier-titan.png` | `720p` | **PASS** | Heavy obsidian/gold `Glacier Titan 6X` with steel roof rack (`156 km/h`, `5.54 m/s²`, `96%`, `+14%`, `1920 kg`). |
| 6 | `test-results/m10-settings-1080p.png` | `1080p` | **PASS** | Full HD Settings drawer cleanly aligned with zero clipping/overflow; generous right-side 3D viewport. |
| 7 | `test-results/m10-debug-720p.png` | `720p` | **PASS** *(re-verified)* | **All 4 top sections (`Graphics Profile`, `Display & Resolution`, `Atmosphere & Exposure`, and complete `Dynamic Weather` incl. `Snow Cover 0%`) fit above the fold** (`+20px` bottom slack, `+53px` clearance above `.speed-card`). |
| 8 | `test-results/m10-clear-racing.png` | `720p` | **PASS** | Sharp peaks, clear visibility, crisp track markers, fresh rear tire tracks. |
| 9 | `test-results/m10-heavy-snow-racing.png` | `720p` | **PASS** | Dense haze & drifting snow at `49 km/h`, strong rear spray plumes, readable beacons. |
| 10 | `test-results/m10-blizzard-racing.png` | `720p` | **PASS** | Atmospheric storm driving at `63 km/h` (`53 FPS`), low visibility with clear track framing. |
| 11 | `test-results/m10-ai-racing.png` | `720p` | **PASS** *(re-verified)* | Player **`APEX-X Arctic`** cleanly trailing all 5 distinct AI vehicles through the start/finish gantry (`P6/6`, `▲ E. Moreau · 11m`, zero overlaps). |
| 12 | `test-results/m10-time-trial.png` | `720p` | **PASS** | Clean `TT` mode HUD, unobstructed driving view. |
| 13 | `test-results/m10-nitro-drift.png` | `720p` | **PASS** | Frozen lake real planar mountain reflections, parallax cyan-edged Voronoi cracks, active `POLISHED ICE` badge & drifting spray (`53 FPS`). |
| 14 | `test-results/m10-race-results.png` | `720p` | **PASS** | `VICTORY — P1`, all 6 racers (`P1–P6`) with distinct swatches, singular `1 LAP` label, `Rematch`/`Race Setup`/`Main Menu`, compact top-right unlock toast. |

## 2. Visual Defects Caught & Resolved in M10

1. **Preview vehicle bleeding onto Menu & Race:** Fixed in `MainMenuHub.show()` and `GameEngine.startRace()`.
2. **Oversized soft snowflake floating near camera lens:** Fixed with `4.2m` camera clearance push and tightened layer-2 particle size/opacity in `AlpineWorldScene.ts`.
3. **720p Debug panel cutting off `Snow Cover` row by `12px`:** Fixed via compact section/list spacing in `styles.css` (`weatherBottomDiff: -12 → +20px`).
