import type { QualityTier } from '@/config/graphicsProfiles';

export type WeatherStateId = 'clear' | 'light-snow' | 'heavy-snow' | 'blizzard';

export const WEATHER_STATE_ORDER: readonly WeatherStateId[] = [
  'clear',
  'light-snow',
  'heavy-snow',
  'blizzard',
];

export interface WeatherPreset {
  id: WeatherStateId;
  label: string;
  shortLabel: string;
  snowDensityScale: number;
  snowSizeScale: number;
  snowOpacityScale: number;
  windSpeedMps: number;
  gustAmplitude: number;
  fogDensityScale: number;
  fogHazeBlend: number;
  sunIntensityScale: number;
  hemiIntensityScale: number;
  godRayScale: number;
  mistOpacityScale: number;
  accumulationAmount: number;
  iceSparkleScale: number;
  /** Bounded tire grip multiplier applied safely over validated M8.1 surface tables. */
  gripScale: number;
  /** Bounded powder-snow rolling drag multiplier during heavier snowfall. */
  powderDragScale: number;
  visibilityMeters: number;
  audioWindGain: number;
  audioStormGain: number;
}

export const WEATHER_MODIFIER_BOUNDS = {
  gripScale: [0.82, 1.05] as readonly [number, number],
  powderDragScale: [0.9, 1.35] as readonly [number, number],
  transitionDurationSec: [0.5, 30.0] as readonly [number, number],
} as const;

export const WEATHER_PRESETS: Readonly<Record<WeatherStateId, WeatherPreset>> = {
  clear: {
    id: 'clear',
    label: 'Clear Alpine',
    shortLabel: 'Clear',
    snowDensityScale: 0.14,
    snowSizeScale: 0.82,
    snowOpacityScale: 0.30,
    windSpeedMps: 3.4,
    gustAmplitude: 0.18,
    fogDensityScale: 0.86,
    fogHazeBlend: 0.0,
    sunIntensityScale: 1.06,
    hemiIntensityScale: 1.0,
    godRayScale: 1.12,
    mistOpacityScale: 0.65,
    accumulationAmount: 0.0,
    iceSparkleScale: 1.28,
    gripScale: 1.0,
    powderDragScale: 1.0,
    visibilityMeters: 1180,
    audioWindGain: 0.10,
    audioStormGain: 0.0,
  },
  'light-snow': {
    id: 'light-snow',
    label: 'Light Snowfall',
    shortLabel: 'Light',
    snowDensityScale: 0.58,
    snowSizeScale: 1.0,
    snowOpacityScale: 0.68,
    windSpeedMps: 7.2,
    gustAmplitude: 0.36,
    fogDensityScale: 1.08,
    fogHazeBlend: 0.14,
    sunIntensityScale: 0.92,
    hemiIntensityScale: 1.02,
    godRayScale: 0.82,
    mistOpacityScale: 1.05,
    accumulationAmount: 0.25,
    iceSparkleScale: 1.0,
    gripScale: 0.97,
    powderDragScale: 1.06,
    visibilityMeters: 780,
    audioWindGain: 0.24,
    audioStormGain: 0.12,
  },
  'heavy-snow': {
    id: 'heavy-snow',
    label: 'Heavy Snowfall',
    shortLabel: 'Heavy',
    snowDensityScale: 1.0,
    snowSizeScale: 1.16,
    snowOpacityScale: 0.92,
    windSpeedMps: 14.5,
    gustAmplitude: 0.68,
    fogDensityScale: 1.62,
    fogHazeBlend: 0.34,
    sunIntensityScale: 0.70,
    hemiIntensityScale: 0.96,
    godRayScale: 0.38,
    mistOpacityScale: 1.55,
    accumulationAmount: 0.65,
    iceSparkleScale: 0.62,
    gripScale: 0.92,
    powderDragScale: 1.16,
    visibilityMeters: 430,
    audioWindGain: 0.52,
    audioStormGain: 0.44,
  },
  blizzard: {
    id: 'blizzard',
    label: 'Alpine Blizzard',
    shortLabel: 'Blizzard',
    snowDensityScale: 1.45,
    snowSizeScale: 1.32,
    snowOpacityScale: 1.0,
    windSpeedMps: 25.0,
    gustAmplitude: 1.05,
    fogDensityScale: 2.55,
    fogHazeBlend: 0.56,
    sunIntensityScale: 0.46,
    hemiIntensityScale: 0.88,
    godRayScale: 0.08,
    mistOpacityScale: 2.15,
    accumulationAmount: 1.0,
    iceSparkleScale: 0.34,
    gripScale: 0.86,
    powderDragScale: 1.28,
    visibilityMeters: 195,
    audioWindGain: 0.88,
    audioStormGain: 0.90,
  },
};

export interface WeatherQualityBudget {
  maxSnowParticles: number;
  ridgeGustRibbons: number;
  vehicleWakeEnabled: boolean;
}

export const WEATHER_QUALITY_BUDGETS: Readonly<Record<QualityTier, WeatherQualityBudget>> = {
  LOW: { maxSnowParticles: 320, ridgeGustRibbons: 0, vehicleWakeEnabled: false },
  MEDIUM: { maxSnowParticles: 900, ridgeGustRibbons: 2, vehicleWakeEnabled: true },
  HIGH: { maxSnowParticles: 1800, ridgeGustRibbons: 4, vehicleWakeEnabled: true },
  ULTRA: { maxSnowParticles: 3200, ridgeGustRibbons: 6, vehicleWakeEnabled: true },
};
