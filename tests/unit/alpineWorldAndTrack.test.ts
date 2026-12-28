import { describe, expect, it } from 'vitest';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import {
  COLLISION_LAYERS,
  buildWorldColliderBundle,
  makeCollisionGroups,
} from '@/physics/ColliderBuilder';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';

describe('AlpineTerrain & TrackSpline (M2)', () => {
  const track = new TrackSpline(180);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);

  it('produces deterministic alpine terrain heights from configured seed', () => {
    const t2 = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
    expect(terrain.getHeight(140, -280)).toBe(t2.getHeight(140, -280));
    expect(terrain.getHeight(-210, 95)).toBe(t2.getHeight(-210, 95));

    // Verify massive perimeter mountain elevation behind the lake (-Z/+X).
    const heroPeak = terrain.getHeight(165, -495);
    expect(heroPeak).toBeGreaterThan(120);

    // Verify frozen lake center is carved strictly below lakeLevel.
    const lakeCenter = terrain.sample(
      ALPINE_WORLD_CONFIG.lakeCenterX,
      ALPINE_WORLD_CONFIG.lakeCenterZ,
    );
    expect(lakeCenter.lakeMask).toBeCloseTo(1, 2);
    expect(lakeCenter.height).toBeLessThan(ALPINE_WORLD_CONFIG.lakeLevel);
  });

  it('builds a continuous closed-loop track spline with snow and frozen lake ice sections', () => {
    expect(track.totalLength).toBeGreaterThan(900);
    expect(track.checkpoints.length).toBe(ALPINE_WORLD_CONFIG.checkpointCount);
    expect(track.startFinish.isStartFinish).toBe(true);

    const first = track.samples[0]!;
    const last = track.samples[track.samples.length - 1]!;
    // Closed loop seam gap between last and first sample should be small & smooth.
    expect(first.position.distanceTo(last.position)).toBeLessThan(20);

    const hasIceSection = track.samples.some((s) => s.surface === 'ice');
    const hasSnowSection = track.samples.some((s) => s.surface === 'snow');
    expect(hasIceSection).toBe(true);
    expect(hasSnowSection).toBe(true);

    for (const s of track.samples) {
      expect(s.tangent.length()).toBeCloseTo(1, 4);
      expect(s.normal.length()).toBeCloseTo(1, 4);
      expect(Math.abs(s.bankingRad)).toBeLessThanOrEqual(0.15);
    }
  });

  it('generates inner high-res terrain and outer skirt LOD geometries cleanly', () => {
    const inner = terrain.buildInnerGeometry(64);
    const outer = terrain.buildOuterSkirtGeometry();

    expect(inner.attributes['position']?.count).toBe(65 * 65);
    expect(inner.attributes['normal']).toBeDefined();
    expect(inner.attributes['color']).toBeDefined();
    expect(outer.attributes['position']?.count).toBe(65 * 65);

    inner.dispose();
    outer.dispose();
  });

  it('generates Rapier-ready terrain, lake, boundary wall, and obstacle colliders with bitmask groups', () => {
    const boundaries = track.getBoundaryPoints();
    expect(boundaries.length).toBe(track.samples.length);

    const bundle = buildWorldColliderBundle(
      terrain,
      track,
      [{ kind: 'rock', x: 50, y: 5, z: 50, radius: 4, height: 6 }],
      32,
    );

    expect(bundle.terrain.rows).toBe(32);
    expect(bundle.terrain.cols).toBe(32);
    expect(bundle.terrain.heights.length).toBe(33 * 33);
    expect(bundle.lake.halfWidth).toBeGreaterThan(ALPINE_WORLD_CONFIG.lakeRadiusX);
    expect(bundle.boundaries.length).toBe(track.samples.length);
    expect(bundle.obstacles.length).toBe(1);

    const expectedTerrainGroup = makeCollisionGroups(
      COLLISION_LAYERS.TERRAIN,
      COLLISION_LAYERS.VEHICLE | COLLISION_LAYERS.OBSTACLE,
    );
    expect(bundle.terrain.collisionGroups).toBe(expectedTerrainGroup);
    expect(bundle.lake.collisionGroups).not.toBe(bundle.boundaries[0]?.collisionGroups);
  });
});
