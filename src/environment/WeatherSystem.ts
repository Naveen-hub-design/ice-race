import {
  WEATHER_MODIFIER_BOUNDS,
  WEATHER_PRESETS,
  WEATHER_STATE_ORDER,
  type WeatherPreset,
  type WeatherStateId,
} from '@/config/weatherConfig';
import { clamp, lerp } from '@/utils/math';

export interface WeatherFrameSnapshot {
  currentState: WeatherStateId;
  targetState: WeatherStateId;
  isTransitioning: boolean;
  transitionProgress: number; // 0..1
  autoCycleEnabled: boolean;
  snowDensityScale: number;
  snowSizeScale: number;
  snowOpacityScale: number;
  windSpeedMps: number;
  windDirX: number;
  windDirZ: number;
  windAngleDeg: number;
  gustFactor: number;
  isGusting: boolean;
  fogDensityScale: number;
  fogHazeBlend: number;
  sunIntensityScale: number;
  hemiIntensityScale: number;
  godRayScale: number;
  mistOpacityScale: number;
  accumulationAmount: number;
  iceSparkleScale: number;
  gripScale: number;
  powderDragScale: number;
  visibilityMeters: number;
  audioWindGain: number;
  audioStormGain: number;
}

export interface WeatherTelemetry {
  state: WeatherStateId;
  targetState: WeatherStateId;
  label: string;
  transitionProgress: number;
  autoCycleEnabled: boolean;
  windSpeedMps: number;
  gustFactor: number;
  isGusting: boolean;
  visibilityMeters: number;
  gripScale: number;
  powderDragScale: number;
  accumulationAmount: number;
}

/**
 * Modular smooth dynamic weather state machine with organic wind-gust synthesis,
 * bounded physics modifiers, optional auto-cycling, and zero per-frame allocations.
 */
export class WeatherSystem {
  private fromPreset: WeatherPreset;
  private toPreset: WeatherPreset;
  private transitionProgress = 1.0;
  private transitionDurationSec = 6.0;
  private autoCycleEnabled = false;
  private autoCycleTimerSec = 0;
  private autoCycleIntervalSec = 32.0;
  private windAngleRad = 0.24; // Prevailing cross-valley wind (+X, slight +Z)
  private pendingTransitionCue = false;

  // Pre-allocated live snapshot updated in place every frame.
  private readonly snapshot: WeatherFrameSnapshot;

  constructor(initialState: WeatherStateId = 'light-snow') {
    const p = WEATHER_PRESETS[initialState] ?? WEATHER_PRESETS['light-snow'];
    this.fromPreset = p;
    this.toPreset = p;
    this.snapshot = {
      currentState: p.id,
      targetState: p.id,
      isTransitioning: false,
      transitionProgress: 1.0,
      autoCycleEnabled: false,
      snowDensityScale: p.snowDensityScale,
      snowSizeScale: p.snowSizeScale,
      snowOpacityScale: p.snowOpacityScale,
      windSpeedMps: p.windSpeedMps,
      windDirX: Math.cos(this.windAngleRad),
      windDirZ: Math.sin(this.windAngleRad),
      windAngleDeg: Math.round((this.windAngleRad * 180) / Math.PI),
      gustFactor: 1.0,
      isGusting: false,
      fogDensityScale: p.fogDensityScale,
      fogHazeBlend: p.fogHazeBlend,
      sunIntensityScale: p.sunIntensityScale,
      hemiIntensityScale: p.hemiIntensityScale,
      godRayScale: p.godRayScale,
      mistOpacityScale: p.mistOpacityScale,
      accumulationAmount: p.accumulationAmount,
      iceSparkleScale: p.iceSparkleScale,
      gripScale: p.gripScale,
      powderDragScale: p.powderDragScale,
      visibilityMeters: p.visibilityMeters,
      audioWindGain: p.audioWindGain,
      audioStormGain: p.audioStormGain,
    };
  }

  public getSnapshot(): WeatherFrameSnapshot {
    return this.snapshot;
  }

  public getTelemetry(): WeatherTelemetry {
    const s = this.snapshot;
    return {
      state: s.currentState,
      targetState: s.targetState,
      label: WEATHER_PRESETS[s.targetState].label,
      transitionProgress: Math.round(s.transitionProgress * 100) / 100,
      autoCycleEnabled: s.autoCycleEnabled,
      windSpeedMps: Math.round(s.windSpeedMps * 10) / 10,
      gustFactor: Math.round(s.gustFactor * 100) / 100,
      isGusting: s.isGusting,
      visibilityMeters: Math.round(s.visibilityMeters),
      gripScale: Math.round(s.gripScale * 100) / 100,
      powderDragScale: Math.round(s.powderDragScale * 100) / 100,
      accumulationAmount: Math.round(s.accumulationAmount * 100) / 100,
    };
  }

  public setTargetWeather(id: WeatherStateId, instant = false, durationSec = 6.0): void {
    const next = WEATHER_PRESETS[id];
    if (!next) return;
    if (instant) {
      this.fromPreset = next;
      this.toPreset = next;
      this.transitionProgress = 1.0;
      this.applyBlend(1.0, 0);
      return;
    }
    if (next.id === this.toPreset.id && this.transitionProgress >= 0.999) {
      return;
    }
    // Capture current interpolated state as the new transition origin for seamless chaining.
    this.fromPreset = this.cloneCurrentAsPreset();
    this.toPreset = next;
    this.transitionDurationSec = clamp(
      durationSec,
      WEATHER_MODIFIER_BOUNDS.transitionDurationSec[0],
      WEATHER_MODIFIER_BOUNDS.transitionDurationSec[1],
    );
    this.transitionProgress = 0.0;
    this.pendingTransitionCue = true;
    this.autoCycleTimerSec = 0;
  }

  public setAutoCycle(enabled: boolean, intervalSec = 32.0): void {
    this.autoCycleEnabled = enabled;
    this.snapshot.autoCycleEnabled = enabled;
    this.autoCycleIntervalSec = clamp(intervalSec, 6, 180);
    if (!enabled) this.autoCycleTimerSec = 0;
  }

  public setWindDirectionDeg(angleDeg: number): void {
    if (!Number.isFinite(angleDeg)) return;
    this.windAngleRad = (angleDeg * Math.PI) / 180;
    this.snapshot.windDirX = Math.cos(this.windAngleRad);
    this.snapshot.windDirZ = Math.sin(this.windAngleRad);
    this.snapshot.windAngleDeg = Math.round(((angleDeg % 360) + 360) % 360);
  }

  public consumeTransitionCue(): boolean {
    if (!this.pendingTransitionCue) return false;
    this.pendingTransitionCue = false;
    return true;
  }

  public reset(state: WeatherStateId = 'light-snow'): void {
    this.autoCycleTimerSec = 0;
    this.pendingTransitionCue = false;
    this.setTargetWeather(state, true);
  }

  public step(dtSeconds: number, elapsedSeconds: number): WeatherFrameSnapshot {
    const dt = clamp(dtSeconds, 0, 0.1);

    if (this.autoCycleEnabled && this.transitionProgress >= 0.999) {
      this.autoCycleTimerSec += dt;
      if (this.autoCycleTimerSec >= this.autoCycleIntervalSec) {
        this.autoCycleTimerSec = 0;
        const idx = WEATHER_STATE_ORDER.indexOf(this.toPreset.id);
        const nextId = WEATHER_STATE_ORDER[(idx + 1) % WEATHER_STATE_ORDER.length]!;
        this.setTargetWeather(nextId, false, 7.5);
      }
    }

    if (this.transitionProgress < 1.0) {
      this.transitionProgress = Math.min(1.0, this.transitionProgress + dt / Math.max(0.25, this.transitionDurationSec));
      if (this.transitionProgress >= 1.0) {
        this.fromPreset = this.toPreset;
      }
    }

    // Smoothstep easing prevents harsh linear ramps at start/end of weather shifts.
    const t = this.transitionProgress;
    const eased = t * t * (3 - 2 * t);
    this.applyBlend(eased, elapsedSeconds);
    return this.snapshot;
  }

  private applyBlend(eased: number, elapsedSeconds: number): void {
    const a = this.fromPreset;
    const b = this.toPreset;
    const s = this.snapshot;

    const gustAmp = lerp(a.gustAmplitude, b.gustAmplitude, eased);
    // Multi-frequency alpine wind gust envelope (positive peaks simulate ridge bursts).
    const gustWave =
      0.55 * Math.sin(elapsedSeconds * 0.44) +
      0.32 * Math.sin(elapsedSeconds * 1.17 + 1.3) +
      0.18 * Math.sin(elapsedSeconds * 2.05 + 0.7);
    const gustFactor = Math.max(0.65, 1.0 + Math.max(-0.25, gustWave) * gustAmp);

    // Subtle organic wind-angle meander during strong storms.
    const angleDrift = Math.sin(elapsedSeconds * 0.16) * 0.12 * clamp(gustAmp, 0, 1);
    const effectiveAngle = this.windAngleRad + angleDrift;

    s.currentState = eased >= 0.5 ? b.id : a.id;
    s.targetState = b.id;
    s.isTransitioning = this.transitionProgress < 0.999;
    s.transitionProgress = this.transitionProgress;
    s.snowDensityScale = lerp(a.snowDensityScale, b.snowDensityScale, eased);
    s.snowSizeScale = lerp(a.snowSizeScale, b.snowSizeScale, eased);
    s.snowOpacityScale = lerp(a.snowOpacityScale, b.snowOpacityScale, eased);
    s.windSpeedMps = lerp(a.windSpeedMps, b.windSpeedMps, eased) * gustFactor;
    s.windDirX = Math.cos(effectiveAngle);
    s.windDirZ = Math.sin(effectiveAngle);
    s.windAngleDeg = Math.round((((effectiveAngle * 180) / Math.PI) % 360 + 360) % 360);
    s.gustFactor = gustFactor;
    s.isGusting = gustFactor > 1.28;
    s.fogDensityScale = lerp(a.fogDensityScale, b.fogDensityScale, eased);
    s.fogHazeBlend = lerp(a.fogHazeBlend, b.fogHazeBlend, eased);
    s.sunIntensityScale = lerp(a.sunIntensityScale, b.sunIntensityScale, eased);
    s.hemiIntensityScale = lerp(a.hemiIntensityScale, b.hemiIntensityScale, eased);
    s.godRayScale = lerp(a.godRayScale, b.godRayScale, eased);
    s.mistOpacityScale = lerp(a.mistOpacityScale, b.mistOpacityScale, eased);
    s.accumulationAmount = lerp(a.accumulationAmount, b.accumulationAmount, eased);
    s.iceSparkleScale = lerp(a.iceSparkleScale, b.iceSparkleScale, eased);
    s.gripScale = clamp(
      lerp(a.gripScale, b.gripScale, eased),
      WEATHER_MODIFIER_BOUNDS.gripScale[0],
      WEATHER_MODIFIER_BOUNDS.gripScale[1],
    );
    s.powderDragScale = clamp(
      lerp(a.powderDragScale, b.powderDragScale, eased),
      WEATHER_MODIFIER_BOUNDS.powderDragScale[0],
      WEATHER_MODIFIER_BOUNDS.powderDragScale[1],
    );
    s.visibilityMeters = lerp(a.visibilityMeters, b.visibilityMeters, eased);
    s.audioWindGain = clamp(lerp(a.audioWindGain, b.audioWindGain, eased) * clamp(gustFactor, 0.75, 1.35), 0, 1);
    s.audioStormGain = clamp(lerp(a.audioStormGain, b.audioStormGain, eased) * clamp(gustFactor, 0.75, 1.3), 0, 1);
  }

  private cloneCurrentAsPreset(): WeatherPreset {
    const s = this.snapshot;
    return {
      id: s.currentState,
      label: WEATHER_PRESETS[s.currentState].label,
      shortLabel: WEATHER_PRESETS[s.currentState].shortLabel,
      snowDensityScale: s.snowDensityScale,
      snowSizeScale: s.snowSizeScale,
      snowOpacityScale: s.snowOpacityScale,
      windSpeedMps: s.windSpeedMps / Math.max(0.65, s.gustFactor),
      gustAmplitude: lerp(this.fromPreset.gustAmplitude, this.toPreset.gustAmplitude, this.transitionProgress),
      fogDensityScale: s.fogDensityScale,
      fogHazeBlend: s.fogHazeBlend,
      sunIntensityScale: s.sunIntensityScale,
      hemiIntensityScale: s.hemiIntensityScale,
      godRayScale: s.godRayScale,
      mistOpacityScale: s.mistOpacityScale,
      accumulationAmount: s.accumulationAmount,
      iceSparkleScale: s.iceSparkleScale,
      gripScale: s.gripScale,
      powderDragScale: s.powderDragScale,
      visibilityMeters: s.visibilityMeters,
      audioWindGain: s.audioWindGain,
      audioStormGain: s.audioStormGain,
    };
  }
}
