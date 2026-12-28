# ICEBOUND — Milestone 8.1 Vehicle Comparison Report

**Source:** Direct real **Rapier 3D (`0.21.0`)** simulation output from `tests/unit/m81VehiclePhysics.test.ts` (`M81_RAPIER_COMPARISON`).  
**Conditions:** Identical track segment, spawn pose, initial speed (`0 km/h`, `20`-tick settle), fixed timestep (`1/60s = 60 Hz`), and identical input profiles. No fabricated values.

## 1. Configured Physics Specifications

| Property | **APEX-X Arctic** (Baseline) | **Frostblade GT-R** | **Glacier Titan 6X** |
|---|---:|---:|---:|
| Rigid-Body Mass (`body.mass()`) | **1,650 kg** | **1,480 kg** (−10.3%) | **1,920 kg** (+16.4%) |
| `topSpeedScale` | `1.00` | `1.07` | `0.94` |
| Max Top Speed | **166 km/h** (`46.0 m/s`) | **177 km/h** (`49.2 m/s`) | **156 km/h** (`43.2 m/s`) |
| `accelScale` | `1.00` | `1.06` | `0.95` |
| Peak Engine Force | `11,200 N` | `11,872 N` | `10,640 N` |
| Power-to-Weight (`F / m`) | **6.79 m/s²** | **8.02 m/s²** (+18.1%) | **5.54 m/s²** (−18.4%) |
| `handlingScale` | `1.00` (`100%`) | `1.08` (`108%`) | `0.96` (`96%`) |
| `powderGripBonus` | `0.00` (`STD`) | `−0.05` (`−5%`) | `+0.14` (`+14%`) |
| Suspension Stiffness | `34.0` | `31.0` | `38.7` |
| Drift Yaw Scale | `1.00` | `1.14` | `0.89` |
| Yaw Stability Damping Scale | `1.00` | `0.93` | `1.15` |

## 2. Measured Rapier 3D Simulation Results

| Test Metric | **Frostblade GT-R** | **APEX-X Arctic** | **Glacier Titan 6X** |
|---|---:|---:|---:|
| Actual `body.mass()` after switch | **1,480 kg** | **1,650 kg** | **1,920 kg** |
| Compacted Snow `0 → 3.0s` (`180` ticks, full throttle) | **70.4 km/h** (+21.0%) | **58.2 km/h** | **49.1 km/h** (−15.6%) |
| Compacted Snow `0 → 5.0s` (`300` ticks, full throttle) | **104.1 km/h** (+20.9%) | **86.1 km/h** | **72.7 km/h** (−15.6%) |
| Steering Angle after `0.75s` full-lock turn-in | **30.6°** | **27.1°** | **25.7°** |
| Powder Snow `0 → 3.0s` (`180` ticks, full throttle) | **59.6 km/h** | **52.4 km/h** | **43.4 km/h** |
| Polished Ice speed left after `1.0s` full brake | **15.8 km/h** (longest stop) | **11.5 km/h** | **7.2 km/h** (shortest stop) |
| Polished Ice Drift Slip Angle (`handbrake + steer`) | **5.8°** | **2.6°** | **4.9°** |

## 3. Effective Surface Table Comparison (Validated Bounds)

| Surface | Metric | **Frostblade GT-R** | **APEX-X Arctic** | **Glacier Titan 6X** |
|---|---|---:|---:|---:|
| `powder-snow` | Long. Grip / Side / Drag | `1.41 / 1.58 / 0.050` | `1.48 / 1.65 / 0.048` | **`1.69 / 1.85 / 0.044`** |
| `compacted-snow` | Long. Grip / Side / Drag | `2.24 / 2.34 / 0.018` | `2.25 / 2.35 / 0.018` | `2.29 / 2.38 / 0.018` |
| `rough-ice` | Long. Grip / Side / Drag | `1.22 / 1.26 / 0.012` | `1.24 / 1.28 / 0.012` | `1.30 / 1.34 / 0.012` |
| `polished-ice` | Long. Grip / Side / Drag | `0.77 / 0.71 / 0.006` | `0.78 / 0.72 / 0.006` | `0.82 / 0.76 / 0.006` |

## 4. Driving Personality Verdict

- **APEX-X Arctic:** Exact M5 reference balance (`1,650 kg`, `58.2 km/h` @ 3s, `27.1°` steer, `11.5 km/h` post-brake ice speed).
- **Frostblade GT-R:** Clearly the quickest & sharpest (`+21%` 3s acceleration, `30.6°` steering bite, `177 km/h` ceiling), and genuinely less forgiving on polished ice (`15.8 km/h` left after braking, `5.8°` slip initiation).
- **Glacier Titan 6X:** Unmistakably heavy & planted (`1,920 kg`, `−15.6%` acceleration, `25.7°` steadier turn-in), boasting the highest powder-snow grip (`1.69`), lowest powder drag (`0.044`), and shortest polished-ice stopping speed (`7.2 km/h`).
