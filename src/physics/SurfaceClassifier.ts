import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';

export type DrivingSurfaceType =
  | 'powder-snow'
  | 'compacted-snow'
  | 'rough-ice'
  | 'polished-ice';

export interface SurfaceHandlingParams {
  id: DrivingSurfaceType;
  label: string;
  /** Longitudinal traction multiplier fed into Rapier wheelFrictionSlip. */
  longitudinalGrip: number;
  /** Lateral side-friction stiffness multiplier controlling drift/slide feel. */
  sideFrictionStiffness: number;
  /** Additional aerodynamic/snow rolling drag coefficient. */
  rollingResistance: number;
  /** Steering authority multiplier (softer response in deep powder snow). */
  steeringResponse: number;
  /** Ground visual tint badge color for HUD. */
  badgeColor: string;
}

export const SURFACE_HANDLING_TABLE: Readonly<Record<DrivingSurfaceType, SurfaceHandlingParams>> = {
  'powder-snow': {
    id: 'powder-snow',
    label: 'POWDER SNOW',
    longitudinalGrip: 1.48,
    sideFrictionStiffness: 1.65,
    rollingResistance: 0.048,
    steeringResponse: 0.82,
    badgeColor: '#9dd5ff',
  },
  'compacted-snow': {
    id: 'compacted-snow',
    label: 'COMPACT SNOW',
    longitudinalGrip: 2.25,
    sideFrictionStiffness: 2.35,
    rollingResistance: 0.018,
    steeringResponse: 1.0,
    badgeColor: '#d8e8f8',
  },
  'rough-ice': {
    id: 'rough-ice',
    label: 'ROUGH ICE',
    longitudinalGrip: 1.24,
    sideFrictionStiffness: 1.28,
    rollingResistance: 0.012,
    steeringResponse: 0.9,
    badgeColor: '#69c6eb',
  },
  'polished-ice': {
    id: 'polished-ice',
    label: 'POLISHED ICE',
    longitudinalGrip: 0.78,
    sideFrictionStiffness: 0.72,
    rollingResistance: 0.006,
    steeringResponse: 0.76,
    badgeColor: '#3ec7ff',
  },
};

/**
 * Deterministic surface classifier mapping world (x, z) coordinates to
 * snow/ice handling profiles consistent with terrain, track, and lake geometry.
 */
export function classifyDrivingSurface(
  x: number,
  z: number,
  track: TrackSpline,
  terrain: AlpineTerrain,
): DrivingSurfaceType {
  const lakeNormDist = terrain.sampleLakeNormalizedDistance(x, z);
  const closest = track.queryClosestXZ(x, z);

  if (closest && Math.abs(closest.signedLateral) <= track.halfWidth + 0.6) {
    if (closest.sample.iceWeight >= 0.62) {
      return 'polished-ice';
    }
    if (closest.sample.iceWeight >= 0.22) {
      return 'rough-ice';
    }
    return 'compacted-snow';
  }

  if (lakeNormDist < 0.78) {
    return 'polished-ice';
  }
  if (lakeNormDist < 1.04) {
    return 'rough-ice';
  }

  // Slight elevation/shore check for packed shoulders just outside the track lane.
  if (
    closest &&
    Math.abs(closest.signedLateral) <= track.halfWidth + track.shoulderWidth * 0.45 &&
    closest.sample.position.y > ALPINE_WORLD_CONFIG.lakeLevel + 0.6
  ) {
    return 'powder-snow';
  }

  return 'powder-snow';
}
