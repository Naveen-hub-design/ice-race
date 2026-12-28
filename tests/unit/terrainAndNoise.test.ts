import { describe, expect, it } from 'vitest';
import { FOUNDATION_TERRAIN_CONFIG } from '@/config/environmentConfig';
import {
  buildFoundationTerrainGeometry,
  sampleFoundationHeight,
} from '@/terrain/TerrainGenerator';
import { fbm2D, ridgedFbm2D } from '@/utils/noise';

describe('TerrainGenerator and noise utilities', () => {
  it('produces deterministic bounded noise values', () => {
    const a = fbm2D(3.14, -7.2, { octaves: 4, seed: 42 });
    const b = fbm2D(3.14, -7.2, { octaves: 4, seed: 42 });
    const r = ridgedFbm2D(2.0, 5.0, { octaves: 3, seed: 42 });

    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
  });

  it('flattens the frozen lake basin to configured lakeLevel', () => {
    const center = sampleFoundationHeight(
      FOUNDATION_TERRAIN_CONFIG.lakeCenterX,
      FOUNDATION_TERRAIN_CONFIG.lakeCenterZ,
    );
    expect(center.lakeFactor).toBeCloseTo(1, 5);
    expect(center.height).toBeCloseTo(FOUNDATION_TERRAIN_CONFIG.lakeLevel, 5);
  });

  it('generates valid indexed BufferGeometry with normalized vertex normals', () => {
    const geo = buildFoundationTerrainGeometry(32);
    const positions = geo.attributes['position'];
    const normals = geo.attributes['normal'];
    expect(positions).toBeDefined();
    expect(normals).toBeDefined();
    expect(positions!.count).toBe(33 * 33);

    const nx = normals!.getX(0);
    const ny = normals!.getY(0);
    const nz = normals!.getZ(0);
    expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 4);

    geo.dispose();
  });
});
