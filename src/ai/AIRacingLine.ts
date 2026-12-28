import * as THREE from 'three';
import { SURFACE_HANDLING_TABLE, classifyDrivingSurface } from '@/physics/SurfaceClassifier';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';
import { clamp } from '@/utils/math';

export interface AIRacingLineNode {
  t: number;
  x: number;
  y: number;
  z: number;
  rightX: number;
  rightZ: number;
  tangentX: number;
  tangentZ: number;
  curvature: number;
  /** Ideal baseline target speed (m/s) accounting for corner curvature & surface grip. */
  idealSpeedMps: number;
  halfUsableWidth: number;
}

/**
 * Precomputed racing-line graph built once from TrackSpline & AlpineTerrain.
 * Encodes curvature, surface-grip-aware ideal corner speeds, and usable width
 * so AI drivers make fast zero-allocation lookahead decisions.
 */
export class AIRacingLine {
  public readonly nodes: readonly AIRacingLineNode[];
  public readonly totalLength: number;

  constructor(track: TrackSpline, terrain: AlpineTerrain) {
    this.totalLength = track.totalLength;
    const samples = track.samples;
    const n = samples.length;
    const built: AIRacingLineNode[] = [];

    for (let i = 0; i < n; i++) {
      const s = samples[i]!;
      const prev = samples[(i - 3 + n) % n]!;
      const next = samples[(i + 3) % n]!;
      const dtx = next.tangent.x - prev.tangent.x;
      const dtz = next.tangent.z - prev.tangent.z;
      const dist = Math.max(1.0, prev.position.distanceTo(next.position));
      const curvature = Math.hypot(dtx, dtz) / dist;

      const surface = classifyDrivingSurface(s.position.x, s.position.z, track, terrain);
      const grip = SURFACE_HANDLING_TABLE[surface].longitudinalGrip;
      // Normalized lateral grip ceiling keeps AI realistic on polished frozen lake curves.
      const gripScale = clamp(Math.sqrt(grip / 2.25), 0.62, 1.0);
      const maxStraightSpeed = 38.5 * gripScale;
      const cornerLimit = curvature > 0.002 ? Math.sqrt((9.81 * 1.15 * gripScale) / curvature) : maxStraightSpeed;
      const idealSpeedMps = clamp(Math.min(maxStraightSpeed, cornerLimit), 13.5, 38.5);

      built.push({
        t: s.t,
        x: s.position.x,
        y: s.position.y,
        z: s.position.z,
        rightX: s.right.x,
        rightZ: s.right.z,
        tangentX: s.tangent.x,
        tangentZ: s.tangent.z,
        curvature,
        idealSpeedMps,
        halfUsableWidth: Math.max(3.5, track.halfWidth - 2.2),
      });
    }

    this.nodes = built;
  }

  public sampleAt(t: number, lateralMeters: number, outPos: THREE.Vector3): AIRacingLineNode {
    const wrapped = ((t % 1) + 1) % 1;
    const idx = Math.floor(wrapped * this.nodes.length) % this.nodes.length;
    const node = this.nodes[idx]!;
    const clampedLat = clamp(lateralMeters, -node.halfUsableWidth, node.halfUsableWidth);
    outPos.set(
      node.x + node.rightX * clampedLat,
      node.y,
      node.z + node.rightZ * clampedLat,
    );
    return node;
  }

  public getUpcomingMinSpeed(t: number, lookaheadMeters: number): number {
    const steps = Math.max(2, Math.min(20, Math.round((lookaheadMeters / this.totalLength) * this.nodes.length)));
    const baseIdx = Math.floor((((t % 1) + 1) % 1) * this.nodes.length) % this.nodes.length;
    let minSpd = Infinity;
    for (let i = 0; i <= steps; i++) {
      const node = this.nodes[(baseIdx + i) % this.nodes.length]!;
      if (node.idealSpeedMps < minSpd) minSpd = node.idealSpeedMps;
    }
    return minSpd;
  }
}
