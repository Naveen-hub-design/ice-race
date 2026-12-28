import * as THREE from 'three';
import { FOUNDATION_TERRAIN_CONFIG } from '@/config/environmentConfig';
import { fbm2D, ridgedFbm2D } from '@/utils/noise';
import { smoothstep } from '@/utils/math';

export interface TerrainHeightSample {
  height: number;
  lakeFactor: number;
}

/**
 * Deterministic height function for the M1 foundation rendering test basin.
 * Produces gently rolling snow dunes surrounding a flat frozen lake test zone,
 * rising into alpine foothills toward the perimeter.
 */
export function sampleFoundationHeight(x: number, z: number): TerrainHeightSample {
  const cfg = FOUNDATION_TERRAIN_CONFIG;
  const halfSize = cfg.size * 0.5;
  const distFromCenter = Math.hypot(x, z);
  const edgeRatio = distFromCenter / halfSize;

  // Sculpted snow dune undulations across the basin floor.
  const dunes =
    fbm2D(x * 0.016, z * 0.016, { octaves: 4, seed: cfg.seed }) * 5.2 +
    fbm2D(x * 0.045, z * 0.045, { octaves: 3, seed: cfg.seed + 17 }) * 1.4;

  // Perimeter alpine ridges frame the horizon without blocking the showcase view.
  const ridgeMask = smoothstep(0.26, 0.92, edgeRatio);
  const ridgeShape = ridgedFbm2D(x * 0.011, z * 0.011, { octaves: 4, seed: cfg.seed + 53 });
  const ridges = ridgeShape * ridgeMask * cfg.maxElevation * 1.85;

  // Slight extra backdrop rise toward -Z (facing the initial showcase camera).
  const northBias = smoothstep(-20, -175, z) * ridgedFbm2D(x * 0.015, z * 0.015, {
    octaves: 3,
    seed: cfg.seed + 109,
  }) * 24;

  let height = cfg.baseHeight + dunes - 1.2 + ridges + northBias;

  // Carve a smooth frozen lake basin for Fresnel + parallax ice-crack testing.
  const lx = (x - cfg.lakeCenterX) / cfg.lakeRadiusX;
  const lz = (z - cfg.lakeCenterZ) / cfg.lakeRadiusZ;
  const lakeDist = Math.hypot(lx, lz);
  const lakeFactor = 1.0 - smoothstep(0.68, 1.18, lakeDist);

  if (lakeFactor > 0) {
    height = height * (1 - lakeFactor) + cfg.lakeLevel * lakeFactor;
  }

  return { height, lakeFactor };
}

/**
 * Generates a subdivided terrain BufferGeometry with accurate vertex normals.
 */
export function buildFoundationTerrainGeometry(segments: number): THREE.BufferGeometry {
  const safeSegments = Math.max(16, Math.min(320, Math.round(segments)));
  const size = FOUNDATION_TERRAIN_CONFIG.size;
  const geometry = new THREE.PlaneGeometry(size, size, safeSegments, safeSegments);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes['position'];
  if (!positions) {
    throw new Error('Terrain PlaneGeometry is missing position attribute.');
  }

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const sample = sampleFoundationHeight(x, z);
    positions.setY(i, sample.height);
  }

  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  return geometry;
}
