import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import type { VehicleLivery } from '@/config/raceConfig';
import {
  SURFACE_HANDLING_TABLE,
  type DrivingSurfaceType,
  type SurfaceHandlingParams,
} from '@/physics/SurfaceClassifier';

export type VehicleVariantId = 'apex-x' | 'frost-blade' | 'glacier-titan';

export interface VehicleHandlingSpec {
  topSpeedScale: number;
  accelScale: number;
  handlingScale: number;
  powderGripBonus: number;
  massKg: number;
  displayStats: {
    speed: number; // 1..100 UI bar
    accel: number;
    grip: number;
    drift: number;
  };
}

export interface VehicleVariantDefinition {
  id: VehicleVariantId;
  name: string;
  tagline: string;
  unlockLabel: string;
  defaultPaintId: string;
  defaultLiveryId: string;
  defaultAccentId: string;
  handling: VehicleHandlingSpec;
}

export interface ColorOption {
  id: string;
  label: string;
  hex: string;
}

export interface LiveryPatternOption {
  id: string;
  label: string;
  unlockLabel: string;
  primaryOverride?: string;
  secondaryOverride?: string;
  trimOverride?: string;
  defaultUnlocked: boolean;
}

export interface VehicleCustomization {
  bodyPaintId: string;
  liveryId: string;
  wheelFinishId: string;
  rimColorId: string;
  accentColorId: string;
  headlightColorId: string;
}

export const BODY_PAINT_OPTIONS: readonly ColorOption[] = [
  { id: 'arctic-white', label: 'Arctic White', hex: '#dce6f0' },
  { id: 'alpine-crimson', label: 'Arctic Red', hex: '#d93829' },
  { id: 'glacier-blue', label: 'Glacier Blue', hex: '#228be6' },
  { id: 'obsidian-black', label: 'Obsidian Black', hex: '#212630' },
  { id: 'frost-emerald', label: 'Frost Emerald', hex: '#1fa376' },
  { id: 'solar-amber', label: 'Solar Amber', hex: '#e8821e' },
  { id: 'polar-silver', label: 'Polar Silver', hex: '#9fb0c4' },
  { id: 'tundra-slate', label: 'Tundra Slate', hex: '#43536b' },
];

export const WHEEL_FINISH_OPTIONS: readonly { id: string; label: string; roughness: number; metalness: number }[] = [
  { id: 'matte-gunmetal', label: 'Matte', roughness: 0.42, metalness: 0.72 },
  { id: 'satin-obsidian', label: 'Satin', roughness: 0.28, metalness: 0.85 },
  { id: 'brushed-alloy', label: 'Brushed', roughness: 0.18, metalness: 0.94 },
  { id: 'forged-bronze', label: 'Bronze', roughness: 0.3, metalness: 0.88 },
];

export const RIM_COLOR_OPTIONS: readonly ColorOption[] = [
  { id: 'gunmetal', label: 'Gunmetal', hex: '#6b788b' },
  { id: 'arctic-white', label: 'White', hex: '#e2ecf5' },
  { id: 'rally-amber', label: 'Amber', hex: '#d49032' },
  { id: 'ice-cyan', label: 'Ice Cyan', hex: '#3cbce8' },
  { id: 'crimson', label: 'Crimson', hex: '#c73a32' },
];

export const ACCENT_COLOR_OPTIONS: readonly ColorOption[] = [
  { id: 'rally-orange', label: 'Rally Orange', hex: '#f27222' },
  { id: 'ice-cyan', label: 'Ice Cyan', hex: '#22b8f0' },
  { id: 'frost-emerald', label: 'Emerald', hex: '#2bc98e' },
  { id: 'solar-gold', label: 'Solar Gold', hex: '#f5b030' },
  { id: 'crimson', label: 'Crimson', hex: '#e03e2d' },
];

export const HEADLIGHT_COLOR_OPTIONS: readonly ColorOption[] = [
  { id: 'ice-white', label: 'Ice White', hex: '#eaf6ff' },
  { id: 'warm-halogen', label: 'Halogen', hex: '#ffe5bd' },
  { id: 'polar-cyan', label: 'Polar Cyan', hex: '#a8ebff' },
  { id: 'amber-rally', label: 'Amber Fog', hex: '#ffd085' },
];

export const LIVERY_OPTIONS: readonly LiveryPatternOption[] = [
  { id: 'summit-classic', label: 'Summit Classic', unlockLabel: 'Unlocked', secondaryOverride: '#22b8f0', defaultUnlocked: true },
  { id: 'apex-twin', label: 'Apex Twin', unlockLabel: 'Unlocked', primaryOverride: '#f2f6fa', secondaryOverride: '#1f2938', defaultUnlocked: true },
  { id: 'night-spec', label: 'Night Spec', unlockLabel: 'Finish 1 race', trimOverride: '#10141c', secondaryOverride: '#3bc9db', defaultUnlocked: false },
  { id: 'nordic-gold', label: 'Nordic Gold', unlockLabel: 'Win 1 race', primaryOverride: '#f5b030', secondaryOverride: '#1f2938', defaultUnlocked: false },
];

export const VEHICLE_VARIANTS: readonly VehicleVariantDefinition[] = [
  {
    id: 'apex-x',
    name: 'APEX-X Arctic',
    tagline: 'Balanced AWD alpine rally truck engineered for snow & ice.',
    unlockLabel: 'Default Vehicle',
    defaultPaintId: 'arctic-white',
    defaultLiveryId: 'summit-classic',
    defaultAccentId: 'rally-orange',
    handling: {
      topSpeedScale: 1.0,
      accelScale: 1.0,
      handlingScale: 1.0,
      powderGripBonus: 0,
      massKg: 1650,
      displayStats: { speed: 78, accel: 80, grip: 82, drift: 84 },
    },
  },
  {
    id: 'frost-blade',
    name: 'Frostblade GT-R',
    tagline: 'Lower, lighter ice coupe tuned for sharp exits and top-end pace.',
    unlockLabel: 'Win 1 race or finish 2 races',
    defaultPaintId: 'glacier-blue',
    defaultLiveryId: 'apex-twin',
    defaultAccentId: 'ice-cyan',
    handling: {
      topSpeedScale: 1.07,
      accelScale: 1.06,
      handlingScale: 1.08,
      powderGripBonus: -0.05,
      massKg: 1480,
      displayStats: { speed: 91, accel: 88, grip: 76, drift: 90 },
    },
  },
  {
    id: 'glacier-titan',
    name: 'Glacier Titan 6X',
    tagline: 'Heavy expedition beast with reinforced rack and deep-snow traction.',
    unlockLabel: 'Reach 1 podium or complete Time Trial',
    defaultPaintId: 'obsidian-black',
    defaultLiveryId: 'summit-classic',
    defaultAccentId: 'solar-gold',
    handling: {
      topSpeedScale: 0.94,
      accelScale: 0.95,
      handlingScale: 0.96,
      powderGripBonus: 0.14,
      massKg: 1920,
      displayStats: { speed: 72, accel: 74, grip: 95, drift: 76 },
    },
  },
];

export interface VehiclePhysicsBounds {
  topSpeedScale: readonly [number, number];
  accelScale: readonly [number, number];
  handlingScale: readonly [number, number];
  powderGripBonus: readonly [number, number];
  massKg: readonly [number, number];
}

export const VEHICLE_PHYSICS_BOUNDS: VehiclePhysicsBounds = {
  topSpeedScale: [0.8, 1.2],
  accelScale: [0.75, 1.25],
  handlingScale: [0.8, 1.2],
  powderGripBonus: [-0.25, 0.35],
  massKg: [1100, 2600],
};

export interface ResolvedVehiclePhysicsProfile {
  variantId: VehicleVariantId;
  topSpeedScale: number;
  accelScale: number;
  handlingScale: number;
  powderGripBonus: number;
  massKg: number;
  massRatio: number;
  maxSpeedMps: number;
  maxReverseSpeedMps: number;
  maxEngineForce: number;
  maxReverseForce: number;
  maxBrakeImpulse: number;
  handbrakeRearImpulse: number;
  steeringMaxLowRad: number;
  steeringMaxHighRad: number;
  steerResponseRate: number;
  steerReturnRate: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  driftYawScale: number;
  stabilityDampingScale: number;
  surfaceTable: Readonly<Record<DrivingSurfaceType, SurfaceHandlingParams>>;
  /** True if any incoming value was non-finite or out of safe bounds and clamped/fallback applied. */
  wasSanitized: boolean;
}

export interface VehicleSpecReadout {
  topSpeedKmh: number;
  powerToWeightMps2: number;
  handlingPct: number;
  powderGripPct: number;
  massKg: number;
  bars: { speed: number; accel: number; grip: number; handling: number };
}

function clampBounded(
  val: unknown,
  bounds: readonly [number, number],
  fallback: number,
  state: { sanitized: boolean },
): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    state.sanitized = true;
    return fallback;
  }
  if (val < bounds[0]) {
    state.sanitized = true;
    return bounds[0];
  }
  if (val > bounds[1]) {
    state.sanitized = true;
    return bounds[1];
  }
  return val;
}

function clampUnitRange(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function buildVehicleSurfaceTable(
  powderGripBonus: number,
  handlingScale: number,
): Readonly<Record<DrivingSurfaceType, SurfaceHandlingParams>> {
  // Exact identity passthrough when powderGripBonus === 0 and handlingScale === 1 (APEX-X M5 baseline).
  const isBaseline = Math.abs(powderGripBonus) < 1e-9 && Math.abs(handlingScale - 1) < 1e-9;
  if (isBaseline) return SURFACE_HANDLING_TABLE;

  const powderLongScale = clampUnitRange(1 + powderGripBonus, 0.72, 1.45);
  const powderSideScale = clampUnitRange(1 + powderGripBonus * 0.85, 0.75, 1.4);
  const powderDragScale = clampUnitRange(1 - powderGripBonus * 0.65, 0.68, 1.25);
  // Ice grip slightly rewards heavy expedition setup and makes lightweight GT-R less forgiving.
  const iceGripBias = clampUnitRange(1 + powderGripBonus * 0.35, 0.86, 1.12);
  const steerScale = clampUnitRange(handlingScale, 0.85, 1.15);

  const scaleEntry = (
    base: SurfaceHandlingParams,
    longMul: number,
    sideMul: number,
    dragMul: number,
    steerMul: number,
  ): SurfaceHandlingParams => ({
    ...base,
    longitudinalGrip: clampUnitRange(base.longitudinalGrip * longMul, 0.55, 2.85),
    sideFrictionStiffness: clampUnitRange(base.sideFrictionStiffness * sideMul, 0.52, 3.1),
    rollingResistance: clampUnitRange(base.rollingResistance * dragMul, 0.004, 0.085),
    steeringResponse: clampUnitRange(base.steeringResponse * steerMul, 0.62, 1.18),
  });

  return {
    'powder-snow': scaleEntry(SURFACE_HANDLING_TABLE['powder-snow'], powderLongScale, powderSideScale, powderDragScale, steerScale),
    'compacted-snow': scaleEntry(SURFACE_HANDLING_TABLE['compacted-snow'], 1 + powderGripBonus * 0.12, 1 + powderGripBonus * 0.08, 1, steerScale),
    'rough-ice': scaleEntry(SURFACE_HANDLING_TABLE['rough-ice'], iceGripBias, iceGripBias, 1, steerScale),
    'polished-ice': scaleEntry(SURFACE_HANDLING_TABLE['polished-ice'], iceGripBias, iceGripBias, 1, steerScale),
  };
}

/**
 * Resolves a validated, non-accumulating Rapier physics profile from a variant ID
 * or raw partial handling specification. Guarantees exact M5 baseline for APEX-X.
 */
export function resolveVehiclePhysicsProfile(
  variantOrSpec?: VehicleVariantId | string | Partial<VehicleHandlingSpec>,
): ResolvedVehiclePhysicsProfile {
  const baseDef = VEHICLE_VARIANTS[0]!; // APEX-X baseline
  const state = { sanitized: false };
  let variantId: VehicleVariantId = baseDef.id;
  let spec: Partial<VehicleHandlingSpec> = baseDef.handling;

  if (typeof variantOrSpec === 'string') {
    const matched = VEHICLE_VARIANTS.find((v) => v.id === variantOrSpec);
    if (matched) {
      variantId = matched.id;
      spec = matched.handling;
    } else {
      state.sanitized = true;
    }
  } else if (variantOrSpec && typeof variantOrSpec === 'object') {
    spec = variantOrSpec;
  }

  const topSpeedScale = clampBounded(spec.topSpeedScale ?? baseDef.handling.topSpeedScale, VEHICLE_PHYSICS_BOUNDS.topSpeedScale, 1.0, state);
  const accelScale = clampBounded(spec.accelScale ?? baseDef.handling.accelScale, VEHICLE_PHYSICS_BOUNDS.accelScale, 1.0, state);
  const handlingScale = clampBounded(spec.handlingScale ?? baseDef.handling.handlingScale, VEHICLE_PHYSICS_BOUNDS.handlingScale, 1.0, state);
  const powderGripBonus = clampBounded(spec.powderGripBonus ?? baseDef.handling.powderGripBonus, VEHICLE_PHYSICS_BOUNDS.powderGripBonus, 0.0, state);
  const massKg = clampBounded(spec.massKg ?? baseDef.handling.massKg, VEHICLE_PHYSICS_BOUNDS.massKg, VEHICLE_CONFIG.massKg, state);

  const massRatio = massKg / VEHICLE_CONFIG.massKg;
  const dt = VEHICLE_CONFIG.drivetrain;
  const st = VEHICLE_CONFIG.steering;
  const wh = VEHICLE_CONFIG.wheels;

  // Suspension scales gently with mass so heavier trucks stay planted & lighter coupes stay composed.
  const suspStiffScale = 1 + (massRatio - 1) * 0.85;
  const suspDampScale = 1 + (massRatio - 1) * 0.72;
  // Slightly stronger brake impulse for heavier mass; slight reduction on sharper/lighter Frostblade so ice demands precision.
  const brakeScale = 1 + (massRatio - 1) * 0.35 + powderGripBonus * 0.25;
  // Heavy expedition truck gets stronger yaw stabilization; lighter Frostblade rotates more eagerly.
  const driftYawScale = clampUnitRange(handlingScale * (1 / Math.sqrt(massRatio)), 0.78, 1.24);
  const stabilityDampingScale = clampUnitRange(Math.sqrt(massRatio) * (1 + powderGripBonus * 0.45), 0.85, 1.32);

  return {
    variantId,
    topSpeedScale,
    accelScale,
    handlingScale,
    powderGripBonus,
    massKg,
    massRatio,
    maxSpeedMps: dt.maxSpeedMps * topSpeedScale,
    maxReverseSpeedMps: dt.maxReverseSpeedMps * (0.9 + topSpeedScale * 0.1),
    maxEngineForce: dt.maxEngineForce * accelScale,
    maxReverseForce: dt.maxReverseForce * accelScale,
    maxBrakeImpulse: dt.maxBrakeImpulse * brakeScale,
    handbrakeRearImpulse: dt.handbrakeRearImpulse * brakeScale,
    steeringMaxLowRad: st.maxLowSpeedRad * (1 + (handlingScale - 1) * 0.7),
    steeringMaxHighRad: st.maxHighSpeedRad * (1 + (handlingScale - 1) * 0.8),
    steerResponseRate: st.steerResponseRate * handlingScale,
    steerReturnRate: st.steerReturnRate * handlingScale,
    suspensionStiffness: wh.suspensionStiffness * suspStiffScale,
    suspensionCompression: wh.suspensionCompression * suspDampScale,
    suspensionRelaxation: wh.suspensionRelaxation * suspDampScale,
    driftYawScale,
    stabilityDampingScale,
    surfaceTable: buildVehicleSurfaceTable(powderGripBonus, handlingScale),
    wasSanitized: state.sanitized,
  };
}

/**
 * Computes honest UI specification readouts directly from the resolved physics profile.
 */
export function getVehicleSpecReadout(variantId: VehicleVariantId): VehicleSpecReadout {
  const p = resolveVehiclePhysicsProfile(variantId);
  const topSpeedKmh = Math.round(p.maxSpeedMps * 3.6);
  const powerToWeightMps2 = Math.round((p.maxEngineForce / p.massKg) * 100) / 100;
  const handlingPct = Math.round(p.handlingScale * 100);
  const powderGripPct = Math.round((1 + p.powderGripBonus) * 100);
  return {
    topSpeedKmh,
    powerToWeightMps2,
    handlingPct,
    powderGripPct,
    massKg: Math.round(p.massKg),
    bars: {
      speed: Math.max(10, Math.min(100, Math.round(((topSpeedKmh - 120) / 70) * 100))),
      accel: Math.max(10, Math.min(100, Math.round(((powerToWeightMps2 - 4.0) / 5.0) * 100))),
      grip: Math.max(10, Math.min(100, Math.round(((powderGripPct - 75) / 50) * 100))),
      handling: Math.max(10, Math.min(100, Math.round(((handlingPct - 80) / 40) * 100))),
    },
  };
}

export function getVehicleVariant(id: string): VehicleVariantDefinition {
  return VEHICLE_VARIANTS.find((v) => v.id === id) ?? VEHICLE_VARIANTS[0]!;
}

export function getDefaultCustomization(variantId: VehicleVariantId): VehicleCustomization {
  const v = getVehicleVariant(variantId);
  return {
    bodyPaintId: v.defaultPaintId,
    liveryId: v.defaultLiveryId,
    wheelFinishId: 'matte-gunmetal',
    rimColorId: 'gunmetal',
    accentColorId: v.defaultAccentId,
    headlightColorId: 'ice-white',
  };
}

export function sanitizeCustomization(
  raw: Partial<VehicleCustomization> | undefined,
  variantId: VehicleVariantId,
): VehicleCustomization {
  const def = getDefaultCustomization(variantId);
  if (!raw || typeof raw !== 'object') return def;
  return {
    bodyPaintId: BODY_PAINT_OPTIONS.some((o) => o.id === raw.bodyPaintId) ? raw.bodyPaintId! : def.bodyPaintId,
    liveryId: LIVERY_OPTIONS.some((o) => o.id === raw.liveryId) ? raw.liveryId! : def.liveryId,
    wheelFinishId: WHEEL_FINISH_OPTIONS.some((o) => o.id === raw.wheelFinishId) ? raw.wheelFinishId! : def.wheelFinishId,
    rimColorId: RIM_COLOR_OPTIONS.some((o) => o.id === raw.rimColorId) ? raw.rimColorId! : def.rimColorId,
    accentColorId: ACCENT_COLOR_OPTIONS.some((o) => o.id === raw.accentColorId) ? raw.accentColorId! : def.accentColorId,
    headlightColorId: HEADLIGHT_COLOR_OPTIONS.some((o) => o.id === raw.headlightColorId) ? raw.headlightColorId! : def.headlightColorId,
  };
}

export function resolveCustomizationToLivery(custom: VehicleCustomization): {
  livery: VehicleLivery;
  rimColor: string;
  rimRoughness: number;
  rimMetalness: number;
  headlightColor: string;
} {
  const paint = BODY_PAINT_OPTIONS.find((o) => o.id === custom.bodyPaintId) ?? BODY_PAINT_OPTIONS[0]!;
  const liv = LIVERY_OPTIONS.find((o) => o.id === custom.liveryId) ?? LIVERY_OPTIONS[0]!;
  const accent = ACCENT_COLOR_OPTIONS.find((o) => o.id === custom.accentColorId) ?? ACCENT_COLOR_OPTIONS[0]!;
  const wheelFin = WHEEL_FINISH_OPTIONS.find((o) => o.id === custom.wheelFinishId) ?? WHEEL_FINISH_OPTIONS[0]!;
  const rimCol = RIM_COLOR_OPTIONS.find((o) => o.id === custom.rimColorId) ?? RIM_COLOR_OPTIONS[0]!;
  const headCol = HEADLIGHT_COLOR_OPTIONS.find((o) => o.id === custom.headlightColorId) ?? HEADLIGHT_COLOR_OPTIONS[0]!;

  return {
    livery: {
      id: `${liv.id}-${paint.id}`,
      label: `${paint.label} / ${liv.label}`,
      bodyColor: paint.hex,
      stripePrimary: liv.primaryOverride ?? accent.hex,
      stripeSecondary: liv.secondaryOverride ?? '#22b8f0',
      accentColor: accent.hex,
      trimColor: liv.trimOverride ?? '#1b232f',
    },
    rimColor: rimCol.hex,
    rimRoughness: wheelFin.roughness,
    rimMetalness: wheelFin.metalness,
    headlightColor: headCol.hex,
  };
}
