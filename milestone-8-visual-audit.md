# ICEBOUND — Milestone 8 Visual Audit

**Date:** 2026-12-28  
**Capture Resolution:** `1280×720` (`MEDIUM` profile, `Intel(R) UHD Graphics`)  
**Screenshots Reviewed:** 10/10 inspected directly via image review.

## 1. Visual Inspection Summary

| # | Screenshot | Status | Observations |
|---:|---|---|---|
| 1 | `test-results/m8-main-menu.png` | **PASS** | Clean left frosted-glass navigation rail (`Play` through `Credits`), live sunset-lit alpine valley, drifting snow, glowing start beacons, idling `APEX-X` framed in open right side. Debug dock hidden. |
| 2 | `test-results/m8-garage.png` | **PASS** | Crisp Garage Customization drawer with 8 paint swatches, 4 liveries (locked badges shown), wheel finish, rim color, accent color, headlight tint, `Save Look`/`Restore`/`Reset`, and right-side orbit hint. |
| 3 | `test-results/m8-vehicle-selection.png` | **PASS** | Sleek blue `Frostblade GT-R` coupe preview rendered live with distinct lower roofline and wide rear aero wing, clear `SPD/ACC/GRP/DRF` bars, lock states, and recessed beadlock forged 6-spoke wheels. |
| 4 | `test-results/m8-customization.png` | **PASS** | Crimson body paint, ice cyan livery/hub accents, and forged bronze 6-spoke beadlock rally rims render crisply with live headlight cones and `Customization saved to profile.` confirmation. |
| 5 | `test-results/m8-settings.png` | **PASS** | Audio/Graphics/Display/Gameplay/Save Backup sections neatly aligned; `MEDIUM` quality tier accurately highlights the detected Intel UHD GPU; exported JSON visible cleanly in textarea. |
| 6 | `test-results/m8-race-selection.png` | **PASS** | Blurred alpine backdrop behind crisp `ICEBOUND` Race Setup card (`Quick Race`/`Time Trial`, `1/3/5 AI`, `Easy/Normal/Hard`, `1/2/3 Laps`, `Start Race`, `Resume Driving`). |
| 7 | `test-results/m8-race-results.png` | **PASS** | Singular `1 LAP` pluralization fixed, `VICTORY — P1` with `Rematch`, `Race Setup`, and `Main Menu` buttons. Top-right amber achievement unlock toast wraps cleanly at `max-width: 380px`. |
| 8 | `test-results/m8-profile.png` | **PASS** | Compact `500px` drawer showing real post-race stats (`1` race, `1` win, `1` podium, `1` clean race, `3/3` vehicles, `4/4` liveries) with both vehicles unobstructed on the right stage. |
| 9 | `test-results/m8-achievements.png` | **PASS** | 4/6 achievements cleanly marked `UNLOCKED` (`First Finish`, `First Victory`, `Clean Racer`, `Lap Record`); `Ice Drifter` and `Nitro Specialist` legitimately remain `LOCKED`. |
| 10 | `test-results/m8-five-ai-optimized.png` | **PASS** | All 6 vehicles visible racing through the start/finish gantry with zero mesh overlaps or missing parts, distinct liveries/silhouettes, clean HUD (`P6/6`, `34 FPS`, `M8` tag, `▲ E. Moreau · 19m`). |

## 2. Issues Found & Fixed During Audit

1. **Debug drawer bleeding onto Main Menu/Garage:** `.debug-dock` set `display: flex`, overriding the browser's `[hidden]` default. Added `.debug-dock[hidden] { display: none; }` in `src/ui/styles.css`.
2. **Flat wheel rim faces:** Solid `rimCyl` occluded the forged spokes. Rebuilt as an open recessed barrel + backplate + dual beadlock torus lips + proud 6-spoke forged arms.
3. **Settings `qualityTier` defaulting to `HIGH` on Intel UHD:** Synced unsaved initial `settings.qualityTier` to `capabilities.recommendedTier` in `GameEngine.initialize()`.
4. **Garage/Menu camera framing:** Shifted `controls.target` camera-left (`-rightX * 1.55 / 1.35`) so vehicles sit clearly in the open right stage beside the drawers.
5. **Wide full-screen unlock toast & wide profile drawer:** Constrained `.achievement-toast` (`max-width: 380px`, `line-height: 1.45`) and narrowed `.hub-drawer.hub-wide` (`min(500px, calc(100vw - 40px))`).
6. **`1 LAPS` pluralization:** Fixed in `src/ui/RaceOverlays.ts`.

## 3. Remaining Minor Visual Opportunities

- Procedural alpine pines remain stylized low-poly silhouettes; upgrading bark/branch foliage belongs to a future environment art pass.
- Tire contact decals on `m8-main-menu.png` sit slightly beneath the chassis shadow nicely, though adding a dedicated circular Garage spotlight/turnplate ring in a future polish pass could elevate vehicle presentation further.
