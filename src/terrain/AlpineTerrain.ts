import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import type { TrackSpline } from '@/track/TrackSpline';
import { clamp, lerp, smoothstep } from '@/utils/math';
import { fbm2D, ridgedFbm2D } from '@/utils/noise';

export interface AlpineHeightSample {
  height: number;
  lakeMask: number;
  trackMask: number;
  distanceFromCenter: number;
}

/**
 * Deterministic alpine valley heightfield generator featuring:
 * - Domain-warped fractal mountain ridges and soaring asymmetric peaks
 * - Deep carved valley basin enclosing a large organic frozen lake
 * - Seamless track corridor carving with snowbank shoulders
 * - Inner high-resolution playable mesh + outer low-detail mountain skirt LOD
 */
export class AlpineTerrain {
  public readonly seed: number;
  public readonly size: number;
  public readonly track: TrackSpline;

  constructor(track: TrackSpline, seed = ALPINE_WORLD_CONFIG.seed) {
    this.track = track;
    this.seed = seed;
    this.size = ALPINE_WORLD_CONFIG.size;
  }

  /**
   * Computes exact normalized distance to the organic frozen lake shoreline
   * (values < 1.0 are inside the lake basin).
   */
  public sampleLakeNormalizedDistance(x: number, z: number): number {
    const cfg = ALPINE_WORLD_CONFIG;
    // Domain-warp shoreline slightly so lake looks naturally glacial, not an ellipse.
    const warpX = (fbm2D(x * 0.009, z * 0.009, { octaves: 3, seed: this.seed + 311 }) - 0.5) * 44;
    const warpZ = (fbm2D(x * 0.009 + 19.7, z * 0.009 - 11.3, { octaves: 3, seed: this.seed + 353 }) - 0.5) * 38;
    const lx = (x + warpX - cfg.lakeCenterX) / cfg.lakeRadiusX;
    const lz = (z + warpZ - cfg.lakeCenterZ) / cfg.lakeRadiusZ;
    return Math.hypot(lx, lz);
  }

  public sample(x: number, z: number): AlpineHeightSample {
    const cfg = ALPINE_WORLD_CONFIG;
    const dist = Math.hypot(x, z);

    // 1. Domain warp coordinates for natural sweeping alpine geology (no grid repeats).
    const warpAmp = 140;
    const wx =
      x + (fbm2D(x * 0.0021, z * 0.0021, { octaves: 3, seed: this.seed + 11 }) - 0.5) * warpAmp;
    const wz =
      z + (fbm2D(x * 0.0021 + 31.4, z * 0.0021 - 17.8, { octaves: 3, seed: this.seed + 29 }) - 0.5) * warpAmp;

    // 2. Sculpted valley bowl vs towering perimeter mountain amphitheater.
    const valleyFloorRadius = 290;
    const ringRise = smoothstep(valleyFloorRadius, 760, dist);
    const outerPeakBoost = smoothstep(560, 1280, dist);

    // Asymmetric ridged multifractal mountain chains with dramatic hero peak behind the lake (-Z/+X).
    const ridgeMain = ridgedFbm2D(wx * 0.0026, wz * 0.0026, { octaves: 5, seed: this.seed + 67 });
    const ridgeDetail = ridgedFbm2D(wx * 0.0068, wz * 0.0068, { octaves: 3, seed: this.seed + 101 });
    const massif = fbm2D(wx * 0.0014, wz * 0.0014, { octaves: 3, seed: this.seed + 149 });

    // Sculpted rolling snow dunes inside the valley floor.
    const valleyDunes =
      (fbm2D(x * 0.0075, z * 0.0075, { octaves: 4, seed: this.seed + 197 }) - 0.38) * 14 +
      (fbm2D(x * 0.022, z * 0.022, { octaves: 2, seed: this.seed + 223 }) - 0.5) * 2.8;

    let height =
      cfg.baseHeight +
      valleyDunes +
      ringRise * (ridgeMain * 135 + ridgeDetail * 36 + massif * 48) +
      outerPeakBoost * (ridgeMain * 115 + 24);

    // Iconic towering sunset massif behind the frozen lake (-Z / +X quadrant) for cinematic silhouette.
    const heroDx = (x - 165) / 290;
    const heroDz = (z + 495) / 230;
    const heroMassif = Math.exp(-(heroDx * heroDx + heroDz * heroDz));
    height += heroMassif * (112 + ridgeDetail * 64);

    // Secondary dramatic flanking peak (north-west behind the ridge hairpin).
    const flankDx = (x + 420) / 280;
    const flankDz = (z + 320) / 260;
    const flankMassif = Math.exp(-(flankDx * flankDx + flankDz * flankDz));
    height += flankMassif * (88 + ridgeMain * 48);

    // 3. Carve the organic frozen lake basin below lakeLevel so ice geometry sits cleanly inside.
    const lakeNormDist = this.sampleLakeNormalizedDistance(x, z);
    const lakeMask = 1.0 - smoothstep(0.76, 1.12, lakeNormDist);
    if (lakeMask > 0) {
      const bedDepth = lerp(-0.55, -2.6, clamp(1.0 - lakeNormDist, 0, 1));
      height = lerp(height, cfg.lakeLevel + bedDepth, lakeMask);
    }

    // 4. Carve smooth track corridor & raised snowbank shoulders.
    let trackMask = 0;
    const closest = this.track.queryClosestXZ(x, z);
    if (closest) {
      const absLat = Math.abs(closest.signedLateral);
      const halfW = this.track.halfWidth;
      const shoulderOuter = halfW + this.track.shoulderWidth;
      const blendOuter = shoulderOuter + 24;

      if (absLat < blendOuter) {
        const s = closest.sample;
        const targetBedY = s.position.y + closest.signedLateral * Math.sin(s.bankingRad) - 0.52;

        // Slightly depressed bed right beneath track ribbon to prevent any z-fighting or snow poke-through.
        const coreBlend = 1.0 - smoothstep(halfW + 0.6, shoulderOuter + 1.2, absLat);
        const outerBlend = 1.0 - smoothstep(halfW + 1.2, blendOuter + 6.0, absLat);

        // Subtle natural snowbank lip along snow sections (kept flat on lake crossing).
        const lipProfile =
          Math.exp(-Math.pow((absLat - (halfW + 3.2)) / 2.8, 2)) * 0.85 * (1.0 - s.iceWeight);

        const carvedY = lerp(height, targetBedY + lipProfile, outerBlend);
        height = lerp(carvedY, targetBedY, coreBlend * 0.95);
        trackMask = coreBlend;
      }
    }

    return {
      height,
      lakeMask,
      trackMask,
      distanceFromCenter: dist,
    };
  }

  public getHeight(x: number, z: number): number {
    return this.sample(x, z).height;
  }

  /**
   * Builds the high-detail playable inner alpine valley terrain mesh.
   * Vertex colors store: R = lake basin factor, G = track corridor mask, B = elevation hint.
   */
  public buildInnerGeometry(segments: number): THREE.BufferGeometry {
    const safeSegments = Math.max(48, Math.min(300, Math.round(segments)));
    const geo = new THREE.PlaneGeometry(this.size, this.size, safeSegments, safeSegments);
    geo.rotateX(-Math.PI / 2);

    this.populateGeometryAttributes(geo, false);
    return geo;
  }

  /**
   * Builds a lightweight lower-density distant mountain skirt ring extending the
   * alpine horizon cleanly into atmospheric fog (simple distance LOD).
   */
  public buildOuterSkirtGeometry(): THREE.BufferGeometry {
    const outerSize = ALPINE_WORLD_CONFIG.outerSkirtSize;
    const segments = 64;
    const geo = new THREE.PlaneGeometry(outerSize, outerSize, segments, segments);
    geo.rotateX(-Math.PI / 2);

    this.populateGeometryAttributes(geo, true);
    return geo;
  }

  private populateGeometryAttributes(geo: THREE.BufferGeometry, isOuterSkirt: boolean): void {
    const pos = geo.attributes['position'];
    if (!pos) throw new Error('Terrain geometry missing position attribute.');

    const colors = new Float32Array(pos.count * 3);
    const innerHalf = this.size * 0.5 - 22;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const s = this.sample(x, z);

      let y = s.height;
      // Push outer skirt strictly below inner terrain inside the overlap footprint.
      if (isOuterSkirt && Math.abs(x) < innerHalf && Math.abs(z) < innerHalf) {
        y -= 18;
      }

      pos.setY(i, y);

      colors[i * 3] = s.lakeMask;
      colors[i * 3 + 1] = s.trackMask;
      colors[i * 3 + 2] = clamp((y + 5) / 140, 0, 1);
    }

    pos.needsUpdate = true;
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
  }
}
