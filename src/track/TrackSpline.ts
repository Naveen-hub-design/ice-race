import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import { clamp, smoothstep } from '@/utils/math';

export type TrackSurfaceType = 'snow' | 'ice' | 'mixed';

export interface TrackSample {
  /** Normalized loop parameter in [0, 1). */
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  width: number;
  /** Roll/banking angle in radians (positive leans right side down). */
  bankingRad: number;
  /** 0 = compacted snow, 1 = exposed frozen lake ice. */
  iceWeight: number;
  surface: TrackSurfaceType;
}

export interface CheckpointDefinition {
  index: number;
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  width: number;
  isStartFinish: boolean;
}

export interface TrackBoundaryPoint {
  left: THREE.Vector3;
  right: THREE.Vector3;
}

export interface ClosestTrackQuery {
  distanceXZ: number;
  signedLateral: number;
  sample: TrackSample;
}

/**
 * Authored control points for the closed-loop alpine valley circuit.
 * Loops naturally around the valley floor, drops across the frozen lake
 * (north-east curve), climbs an alpine ridge bench (west side), and flows
 * downhill through wide sweeping corners back to the start/finish straight.
 */
const CONTROL_POINTS: ReadonlyArray<[number, number, number]> = [
  [-92, 6.2, 118],   // 0: Start/finish straight (west-south valley bench)
  [-38, 5.4, 102],   // 1: Fast exit toward the lake vista
  [18, 3.2, 82],     // 2: Sweeping right approach
  [92, 1.0, 56],     // 3: Lakeside entry bank
  [124, 0.32, 6],    // 4: Frozen lake high-speed entry
  [104, 0.28, -56],  // 5: Frozen lake sweeping apex
  [44, 0.30, -98],   // 6: Frozen lake northern ice deck
  [-26, 0.42, -92],  // 7: Exit off frozen ice onto snow shoulder
  [-98, 5.8, -112],  // 8: Valley canyon entry climb
  [-176, 13.5, -138], // 9: High alpine hairpin north-west
  [-238, 18.8, -74], // 10: Ridge bench panorama
  [-248, 21.0, 12],  // 11: Elevated west ridge apex
  [-208, 16.2, 82],  // 12: Fast sweeping downhill chute
  [-156, 9.6, 126],  // 13: Final sweeping corner into start/finish
];

/**
 * Deterministic closed-loop spline defining the ICEBOUND M2 alpine racing track.
 * Provides dense pre-sampled frames, surface classification, checkpoints, and
 * fast spatial closest-point queries for terrain carving & prop placement.
 */
export class TrackSpline {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: readonly TrackSample[];
  public readonly checkpoints: readonly CheckpointDefinition[];
  public readonly startFinish: CheckpointDefinition;
  public readonly totalLength: number;
  public readonly halfWidth: number;
  public readonly shoulderWidth: number;

  // Coarse XZ lookup grid bounds for fast terrain generation queries.
  private readonly minX: number;
  private readonly minZ: number;
  private readonly cellSize = 18;
  private readonly gridCols: number;
  private readonly gridRows: number;
  private readonly spatialGrid: number[][];

  constructor(sampleCount: number = ALPINE_WORLD_CONFIG.trackSampleCount) {
    const points = CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.totalLength = this.curve.getLength();
    this.halfWidth = ALPINE_WORLD_CONFIG.trackWidth * 0.5;
    this.shoulderWidth = ALPINE_WORLD_CONFIG.trackShoulderWidth;

    const up = new THREE.Vector3(0, 1, 0);
    const builtSamples: TrackSample[] = [];
    const safeCount = Math.max(64, Math.round(sampleCount));

    // Pre-pass positions & tangents to estimate curvature for natural banking.
    const rawPositions: THREE.Vector3[] = [];
    const rawTangents: THREE.Vector3[] = [];
    for (let i = 0; i < safeCount; i++) {
      const t = i / safeCount;
      rawPositions.push(this.curve.getPointAt(t));
      rawTangents.push(this.curve.getTangentAt(t).normalize());
    }

    for (let i = 0; i < safeCount; i++) {
      const t = i / safeCount;
      const position = rawPositions[i]!;
      const tangent = rawTangents[i]!;
      const prevTangent = rawTangents[(i - 2 + safeCount) % safeCount]!;
      const nextTangent = rawTangents[(i + 2) % safeCount]!;

      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const curvatureVec = new THREE.Vector3().subVectors(nextTangent, prevTangent);
      const signedTurn = curvatureVec.dot(right);
      const iceWeight = this.computeIceWeight(position.x, position.z, position.y);

      // Gentle authentic banking on snow corners; near-flat on frozen lake ice.
      const bankingRad = clamp(signedTurn * 0.24, -0.14, 0.14) * (1 - iceWeight * 0.92);
      const bankedRight = right.clone().applyAxisAngle(tangent, bankingRad).normalize();
      const normal = new THREE.Vector3().crossVectors(bankedRight, tangent).normalize();

      const surface: TrackSurfaceType =
        iceWeight >= 0.65 ? 'ice' : iceWeight <= 0.18 ? 'snow' : 'mixed';

      builtSamples.push({
        t,
        position,
        tangent,
        right: bankedRight,
        normal,
        width: ALPINE_WORLD_CONFIG.trackWidth,
        bankingRad,
        iceWeight,
        surface,
      });
    }

    this.samples = builtSamples;

    // Start/finish + evenly distributed sector checkpoints.
    const cpList: CheckpointDefinition[] = [];
    const cpCount = ALPINE_WORLD_CONFIG.checkpointCount;
    for (let i = 0; i < cpCount; i++) {
      const sampleIndex = Math.floor((i / cpCount) * safeCount) % safeCount;
      const sample = builtSamples[sampleIndex]!;
      cpList.push({
        index: i,
        t: sample.t,
        position: sample.position.clone(),
        tangent: sample.tangent.clone(),
        right: sample.right.clone(),
        width: sample.width,
        isStartFinish: i === 0,
      });
    }
    this.checkpoints = cpList;
    this.startFinish = cpList[0]!;

    // Build spatial hash grid for fast closest-point queries during terrain carving.
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of builtSamples) {
      if (s.position.x < minX) minX = s.position.x;
      if (s.position.x > maxX) maxX = s.position.x;
      if (s.position.z < minZ) minZ = s.position.z;
      if (s.position.z > maxZ) maxZ = s.position.z;
    }

    const pad = 72;
    this.minX = minX - pad;
    this.minZ = minZ - pad;
    this.gridCols = Math.ceil((maxX + pad - this.minX) / this.cellSize);
    this.gridRows = Math.ceil((maxZ + pad - this.minZ) / this.cellSize);
    this.spatialGrid = Array.from({ length: this.gridCols * this.gridRows }, () => []);

    const searchRadiusCells = 3;
    for (let i = 0; i < builtSamples.length; i++) {
      const p = builtSamples[i]!.position;
      const cx = Math.floor((p.x - this.minX) / this.cellSize);
      const cz = Math.floor((p.z - this.minZ) / this.cellSize);
      for (let dz = -searchRadiusCells; dz <= searchRadiusCells; dz++) {
        for (let dx = -searchRadiusCells; dx <= searchRadiusCells; dx++) {
          const gx = cx + dx;
          const gz = cz + dz;
          if (gx < 0 || gz < 0 || gx >= this.gridCols || gz >= this.gridRows) continue;
          this.spatialGrid[gz * this.gridCols + gx]!.push(i);
        }
      }
    }
  }

  public getBoundaryPoints(): TrackBoundaryPoint[] {
    return this.samples.map((s) => ({
      left: s.position.clone().addScaledVector(s.right, -this.halfWidth),
      right: s.position.clone().addScaledVector(s.right, this.halfWidth),
    }));
  }

  /**
   * Fast XZ closest-point query against the pre-sampled closed spline.
   * Returns null when well outside the track's broad-phase bounding box.
   */
  public queryClosestXZ(x: number, z: number): ClosestTrackQuery | null {
    const gx = Math.floor((x - this.minX) / this.cellSize);
    const gz = Math.floor((z - this.minZ) / this.cellSize);
    if (gx < 0 || gz < 0 || gx >= this.gridCols || gz >= this.gridRows) {
      return null;
    }

    const candidates = this.spatialGrid[gz * this.gridCols + gx];
    if (!candidates || candidates.length === 0) return null;

    let bestDistSq = Infinity;
    let bestSample: TrackSample | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const sample = this.samples[candidates[i]!]!;
      const dx = x - sample.position.x;
      const dz = z - sample.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSample = sample;
      }
    }

    if (!bestSample) return null;
    const dx = x - bestSample.position.x;
    const dz = z - bestSample.position.z;
    const signedLateral = dx * bestSample.right.x + dz * bestSample.right.z;

    return {
      distanceXZ: Math.sqrt(bestDistSq),
      signedLateral,
      sample: bestSample,
    };
  }

  public exactClosestXZ(x: number, z: number): ClosestTrackQuery {
    let bestDistSq = Infinity;
    let bestSample = this.samples[0]!;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i]!;
      const dx = x - s.position.x;
      const dz = z - s.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSample = s;
      }
    }
    const signedLateral =
      (x - bestSample.position.x) * bestSample.right.x +
      (z - bestSample.position.z) * bestSample.right.z;
    return {
      distanceXZ: Math.sqrt(bestDistSq),
      signedLateral,
      sample: bestSample,
    };
  }

  private computeIceWeight(x: number, z: number, y: number): number {
    const cfg = ALPINE_WORLD_CONFIG;
    const lx = (x - cfg.lakeCenterX) / cfg.lakeRadiusX;
    const lz = (z - cfg.lakeCenterZ) / cfg.lakeRadiusZ;
    const lakeDist = Math.hypot(lx, lz);
    const inLake = 1.0 - smoothstep(0.72, 1.08, lakeDist);
    const nearLevel = 1.0 - smoothstep(cfg.lakeLevel + 0.15, cfg.lakeLevel + 2.2, y);
    return clamp(inLake * nearLevel, 0, 1);
  }
}
