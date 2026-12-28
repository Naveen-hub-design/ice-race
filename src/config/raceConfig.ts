import type { TrackSpline } from '@/track/TrackSpline';
import type { QualityTier } from '@/config/graphicsProfiles';

export type RaceModeId = 'quick-race' | 'time-trial';

export type AIDifficultyId = 'easy' | 'normal' | 'hard';

export interface AIDifficultyProfile {
  id: AIDifficultyId;
  label: string;
  description: string;
  /** Target racing-line speed multiplier relative to ideal curvature speed. */
  speedScale: number;
  /** Earlier braking lookahead factor on tighter curves (higher = earlier braking). */
  brakingAnticipation: number;
  /** Corner apex speed factor (lower = more conservative). */
  cornerSpeedFactor: number;
  /** Overtaking lateral assertiveness (0..1). */
  overtakeAggression: number;
  /** Seconds stuck below threshold before recovery maneuver triggers. */
  recoveryDelaySec: number;
  /** Subtle per-driver pace variation amplitude. */
  consistencyVariance: number;
  /** Longitudinal acceleration multiplier. */
  accelerationScale: number;
}

export const AI_DIFFICULTY_PROFILES: Readonly<Record<AIDifficultyId, AIDifficultyProfile>> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    description: 'Conservative cornering, forgiving braking, gentler pace.',
    speedScale: 0.72,
    brakingAnticipation: 1.38,
    cornerSpeedFactor: 0.78,
    overtakeAggression: 0.35,
    recoveryDelaySec: 2.2,
    consistencyVariance: 0.06,
    accelerationScale: 0.76,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description: 'Balanced competitive alpine rally pace.',
    speedScale: 0.87,
    brakingAnticipation: 1.12,
    cornerSpeedFactor: 0.9,
    overtakeAggression: 0.65,
    recoveryDelaySec: 1.5,
    consistencyVariance: 0.035,
    accelerationScale: 0.92,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: 'Faster apex lines, aggressive overtaking, crisp corner exits.',
    speedScale: 1.0,
    brakingAnticipation: 0.94,
    cornerSpeedFactor: 1.02,
    overtakeAggression: 0.92,
    recoveryDelaySec: 1.0,
    consistencyVariance: 0.018,
    accelerationScale: 1.06,
  },
};

export interface VehicleLivery {
  id: string;
  label: string;
  bodyColor: string;
  stripePrimary: string;
  stripeSecondary: string;
  accentColor: string;
  trimColor: string;
}

export interface AIDriverIdentity {
  id: string;
  name: string;
  team: string;
  livery: VehicleLivery;
  /** Skill bias applied around difficulty baseline (-0.06..+0.06). */
  skillBias: number;
  /** Preferred lateral lane offset across track width (-0.35..+0.35). */
  preferredLineOffset: number;
  /** Braking style preference multiplier. */
  brakingBias: number;
  /** Cornering confidence multiplier. */
  cornerBias: number;
  /** Recovery responsiveness multiplier. */
  recoveryBias: number;
}

export const AI_ROSTER: readonly AIDriverIdentity[] = [
  {
    id: 'ai-lindholm',
    name: 'K. Lindholm',
    team: 'Nordic Works',
    livery: {
      id: 'arctic-red',
      label: 'Arctic Red',
      bodyColor: '#d93829',
      stripePrimary: '#f2f6fa',
      stripeSecondary: '#1f2938',
      accentColor: '#f5f7fa',
      trimColor: '#1b2029',
    },
    skillBias: 0.04,
    preferredLineOffset: -0.14,
    brakingBias: 0.96,
    cornerBias: 1.04,
    recoveryBias: 1.05,
  },
  {
    id: 'ai-takahashi',
    name: 'S. Takahashi',
    team: 'Glacier Motorsport',
    livery: {
      id: 'glacier-blue',
      label: 'Glacier Blue',
      bodyColor: '#228be6',
      stripePrimary: '#d0ebff',
      stripeSecondary: '#0c2d48',
      accentColor: '#74c0fc',
      trimColor: '#182230',
    },
    skillBias: 0.02,
    preferredLineOffset: 0.16,
    brakingBias: 1.04,
    cornerBias: 1.01,
    recoveryBias: 1.0,
  },
  {
    id: 'ai-novak',
    name: 'M. Novak',
    team: 'Obsidian Racing',
    livery: {
      id: 'obsidian-black',
      label: 'Obsidian Black',
      bodyColor: '#212630',
      stripePrimary: '#f59f00',
      stripeSecondary: '#3bc9db',
      accentColor: '#fcc419',
      trimColor: '#141820',
    },
    skillBias: -0.01,
    preferredLineOffset: -0.04,
    brakingBias: 1.02,
    cornerBias: 0.98,
    recoveryBias: 0.95,
  },
  {
    id: 'ai-bergstrom',
    name: 'A. Bergstrom',
    team: 'Frostline Rally',
    livery: {
      id: 'frost-emerald',
      label: 'Frost Emerald',
      bodyColor: '#1fa376',
      stripePrimary: '#e6fcf5',
      stripeSecondary: '#16352e',
      accentColor: '#38d9a9',
      trimColor: '#182422',
    },
    skillBias: 0.0,
    preferredLineOffset: 0.22,
    brakingBias: 0.98,
    cornerBias: 1.02,
    recoveryBias: 1.02,
  },
  {
    id: 'ai-moreau',
    name: 'E. Moreau',
    team: 'Valence Alpine',
    livery: {
      id: 'solar-amber',
      label: 'Solar Amber',
      bodyColor: '#e8821e',
      stripePrimary: '#1d2738',
      stripeSecondary: '#fff4e6',
      accentColor: '#ffc078',
      trimColor: '#1c212b',
    },
    skillBias: -0.04,
    preferredLineOffset: -0.22,
    brakingBias: 1.08,
    cornerBias: 0.95,
    recoveryBias: 0.9,
  },
];

export interface RaceEventConfig {
  id: string;
  name: string;
  trackLabel: string;
  defaultLaps: number;
  maxOpponents: number;
}

/** Championship-ready modular event registry. */
export const RACE_EVENTS: readonly RaceEventConfig[] = [
  {
    id: 'alpine-valley-circuit',
    name: 'Alpine Valley Open',
    trackLabel: 'Alpine Valley & Frozen Lake',
    defaultLaps: 2,
    maxOpponents: 5,
  },
];

export interface RaceConfig {
  eventId: string;
  mode: RaceModeId;
  difficulty: AIDifficultyId;
  aiCount: number;
  totalLaps: number;
}

export const DEFAULT_RACE_CONFIG: RaceConfig = {
  eventId: 'alpine-valley-circuit',
  mode: 'quick-race',
  difficulty: 'normal',
  aiCount: 3,
  totalLaps: 2,
};

export const AI_LIMITS_BY_TIER: Readonly<Record<QualityTier, number>> = {
  LOW: 3,
  MEDIUM: 5,
  HIGH: 5,
  ULTRA: 5,
};

export const COUNTDOWN_CONFIG = {
  /** Total duration from GRID->COUNTDOWN until GO! unlocks controls. */
  totalDurationSec: 3.6,
  /** Thresholds marking visible 3, 2, 1, GO! phases. */
  goDisplayDurationSec: 0.75,
} as const;

export interface GridSlot {
  index: number;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  t: number;
  lateralOffset: number;
}

/**
 * Generates staggered 2-wide starting grid positions directly behind the
 * start/finish gantry along the closed-loop TrackSpline.
 */
export function buildStartingGridSlots(
  track: TrackSpline,
  totalRacers: number,
  groundHeightFn?: (x: number, z: number) => number,
): GridSlot[] {
  const slots: GridSlot[] = [];
  const totalLen = track.totalLength;
  const startT = track.startFinish.t;
  const startOffsetMeters = -8.5;
  const rowSpacingMeters = 7.4;
  const laneOffsetMeters = 3.2;

  for (let i = 0; i < totalRacers; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2; // 0 = left (+right*-1), 1 = right (+right)
    const distBehind = startOffsetMeters - row * rowSpacingMeters - col * 2.2;
    const t = ((startT + distBehind / totalLen) % 1 + 1) % 1;
    const sampleIdx = Math.floor(t * track.samples.length) % track.samples.length;
    const s = track.samples[sampleIdx]!;
    const lateral = col === 0 ? -laneOffsetMeters : laneOffsetMeters;
    const x = s.position.x + s.right.x * lateral;
    const z = s.position.z + s.right.z * lateral;
    const terrainY = groundHeightFn ? groundHeightFn(x, z) : s.position.y;
    const y = Math.max(s.position.y, terrainY);
    const yawRad = Math.atan2(s.tangent.x, s.tangent.z);

    slots.push({
      index: i,
      x,
      y,
      z,
      yawRad,
      t: s.t,
      lateralOffset: lateral,
    });
  }

  return slots;
}
