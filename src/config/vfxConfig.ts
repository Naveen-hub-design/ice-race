import type { QualityTier } from '@/config/graphicsProfiles';
import type { DrivingSurfaceType } from '@/physics/SurfaceClassifier';

export interface NitroConfig {
  maxCapacity: number;
  /** Consumption per second while actively boosting (100 / 28 ≈ 3.57s full burn). */
  burnRatePerSec: number;
  /** Recharge per second after delay expires (100 / 14 ≈ 7.1s full recharge). */
  rechargeRatePerSec: number;
  /** Seconds after boost ends before recharge begins. */
  rechargeDelaySec: number;
  /** Minimum meter required to ignite nitro (prevents empty-meter spam). */
  minActivationAmount: number;
  /** Short cooldown between consecutive activations (s). */
  reactivationCooldownSec: number;
  /** Additional forward force applied safely along chassis forward axis (N). */
  boostForceNewtons: number;
  /** Hard speed cap during nitro boost (m/s, ~202 km/h) so physics remains stable. */
  maxBoostSpeedMps: number;
  /** Subtle extra camera FOV kick while nitro is active (degrees). */
  cameraFovBoostDeg: number;
}

export const NITRO_CONFIG: NitroConfig = {
  maxCapacity: 100,
  burnRatePerSec: 28,
  rechargeRatePerSec: 14,
  rechargeDelaySec: 0.65,
  minActivationAmount: 12,
  reactivationCooldownSec: 0.35,
  boostForceNewtons: 7800,
  maxBoostSpeedMps: 56,
  cameraFovBoostDeg: 6.0,
};

export interface SurfaceSprayProfile {
  /** Base emission rate per grounded spinning wheel at 10 m/s (particles/s). */
  baseRate: number;
  /** Minimum / maximum world-space point size. */
  minSize: number;
  maxSize: number;
  /** Minimum / maximum particle lifetime (s). */
  minLife: number;
  maxLife: number;
  /** Upward launch impulse multiplier. */
  liftSpeed: number;
  /** Lateral spread randomness. */
  spreadSpeed: number;
  /** Fraction of particles tagged as bright sparkling ice/snow flecks (0..1). */
  sparkleChance: number;
  /** Base RGB linear tint. */
  color: string;
  /** Alpha opacity multiplier. */
  opacity: number;
  /** Tire track color tint for this surface. */
  trackColor: string;
  /** Tire track base alpha intensity. */
  trackOpacity: number;
}

export const SURFACE_SPRAY_PROFILES: Readonly<Record<DrivingSurfaceType, SurfaceSprayProfile>> = {
  'powder-snow': {
    baseRate: 44,
    minSize: 0.72,
    maxSize: 1.85,
    minLife: 0.55,
    maxLife: 1.18,
    liftSpeed: 3.1,
    spreadSpeed: 2.8,
    sparkleChance: 0.14,
    color: '#eef6ff',
    opacity: 0.62,
    trackColor: '#2d3f59',
    trackOpacity: 0.52,
  },
  'compacted-snow': {
    baseRate: 26,
    minSize: 0.48,
    maxSize: 1.25,
    minLife: 0.34,
    maxLife: 0.68,
    liftSpeed: 1.9,
    spreadSpeed: 1.65,
    sparkleChance: 0.08,
    color: '#dce9f7',
    opacity: 0.32,
    trackColor: '#364961',
    trackOpacity: 0.38,
  },
  'rough-ice': {
    baseRate: 18,
    minSize: 0.22,
    maxSize: 0.55,
    minLife: 0.28,
    maxLife: 0.58,
    liftSpeed: 2.2,
    spreadSpeed: 2.1,
    sparkleChance: 0.46,
    color: '#b7ecff',
    opacity: 0.58,
    trackColor: '#96d8f5',
    trackOpacity: 0.28,
  },
  'polished-ice': {
    baseRate: 12,
    minSize: 0.18,
    maxSize: 0.42,
    minLife: 0.22,
    maxLife: 0.48,
    liftSpeed: 1.35,
    spreadSpeed: 1.45,
    sparkleChance: 0.58,
    color: '#d6f4ff',
    opacity: 0.52,
    trackColor: '#c4efff',
    trackOpacity: 0.34,
  },
};

export interface VfxQualityBudget {
  sprayPoolSize: number;
  nitroPoolSize: number;
  tireTrackSegmentsPerWheel: number;
  tireTrackFadeSeconds: number;
  tireTrackMinStepMeters: number;
  emissionScale: number;
  volumetricHeadlights: boolean;
  nitroExhaustLight: boolean;
  nitroHeatDistortion: boolean;
  lakeIceFragments: number;
  cameraShakeScale: number;
  cullDistanceMeters: number;
}

export const VFX_QUALITY_BUDGETS: Readonly<Record<QualityTier, VfxQualityBudget>> = {
  LOW: {
    sprayPoolSize: 180,
    nitroPoolSize: 60,
    tireTrackSegmentsPerWheel: 220,
    tireTrackFadeSeconds: 18,
    tireTrackMinStepMeters: 0.65,
    emissionScale: 0.42,
    volumetricHeadlights: false,
    nitroExhaustLight: false,
    nitroHeatDistortion: false,
    lakeIceFragments: 0,
    cameraShakeScale: 0.5,
    cullDistanceMeters: 85,
  },
  MEDIUM: {
    sprayPoolSize: 600,
    nitroPoolSize: 180,
    tireTrackSegmentsPerWheel: 480,
    tireTrackFadeSeconds: 26,
    tireTrackMinStepMeters: 0.50,
    emissionScale: 0.78,
    volumetricHeadlights: true,
    nitroExhaustLight: true,
    nitroHeatDistortion: false,
    lakeIceFragments: 90,
    cameraShakeScale: 0.85,
    cullDistanceMeters: 130,
  },
  HIGH: {
    sprayPoolSize: 1200,
    nitroPoolSize: 320,
    tireTrackSegmentsPerWheel: 900,
    tireTrackFadeSeconds: 36,
    tireTrackMinStepMeters: 0.40,
    emissionScale: 1.0,
    volumetricHeadlights: true,
    nitroExhaustLight: true,
    nitroHeatDistortion: true,
    lakeIceFragments: 180,
    cameraShakeScale: 1.0,
    cullDistanceMeters: 180,
  },
  ULTRA: {
    sprayPoolSize: 2000,
    nitroPoolSize: 500,
    tireTrackSegmentsPerWheel: 1400,
    tireTrackFadeSeconds: 48,
    tireTrackMinStepMeters: 0.32,
    emissionScale: 1.32,
    volumetricHeadlights: true,
    nitroExhaustLight: true,
    nitroHeatDistortion: true,
    lakeIceFragments: 320,
    cameraShakeScale: 1.15,
    cullDistanceMeters: 240,
  },
};

export interface VfxToggles {
  snowSpray: boolean;
  nitroEffects: boolean;
  tireTracks: boolean;
  driftEffects: boolean;
  envParticles: boolean;
}

export const DEFAULT_VFX_TOGGLES: VfxToggles = {
  snowSpray: true,
  nitroEffects: true,
  tireTracks: true,
  driftEffects: true,
  envParticles: true,
};
