import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import type { PhysicsEngine } from '@/physics/PhysicsEngine';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';

/**
 * Rapier 3D collision group bitmasks (membership << 16 | filter).
 * Prepared cleanly in M2 so M5 vehicle physics plugs straight into these layers.
 */
export const COLLISION_LAYERS = {
  TERRAIN: 1 << 0,
  TRACK: 1 << 1,
  LAKE: 1 << 2,
  BOUNDARY: 1 << 3,
  OBSTACLE: 1 << 4,
  VEHICLE: 1 << 5,
} as const;

export function makeCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export interface TerrainColliderDesc {
  rows: number;
  cols: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  heights: Float32Array;
  collisionGroups: number;
}

export interface LakeColliderDesc {
  centerX: number;
  centerY: number;
  centerZ: number;
  halfWidth: number;
  halfThickness: number;
  halfDepth: number;
  collisionGroups: number;
}

export interface BoundarySegmentDesc {
  side: 'left' | 'right';
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  length: number;
  height: number;
  thickness: number;
  yawRad: number;
  collisionGroups: number;
}

export interface ObstacleColliderDesc {
  kind: 'rock' | 'ice-boulder' | 'glacier' | 'gantry';
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  collisionGroups: number;
}

export interface TrackTrimeshColliderDesc {
  vertices: Float32Array;
  indices: Uint32Array;
  collisionGroups: number;
}

export interface WorldColliderBundle {
  terrain: TerrainColliderDesc;
  trackDeck: TrackTrimeshColliderDesc;
  lake: LakeColliderDesc;
  boundaries: readonly BoundarySegmentDesc[];
  obstacles: readonly ObstacleColliderDesc[];
}

/**
 * Pure deterministic collision geometry generator for the M2 alpine world.
 * Runs identically in Node unit tests and browser runtime without eager WASM boot.
 */
export function buildWorldColliderBundle(
  terrain: AlpineTerrain,
  track: TrackSpline,
  obstacles: ReadonlyArray<{ kind: ObstacleColliderDesc['kind']; x: number; y: number; z: number; radius: number; height: number }>,
  gridResolution: number = ALPINE_WORLD_CONFIG.colliderGridResolution,
): WorldColliderBundle {
  const res = Math.max(16, Math.min(128, Math.round(gridResolution)));
  const rows = res;
  const cols = res;
  const heights = new Float32Array((rows + 1) * (cols + 1));
  const halfSize = terrain.size * 0.5;
  const cellSize = terrain.size / res;
  const deckLift = 0.16;

  // Rapier heightfield expects column-major heights.
  // Sink heightfield vertices near/beneath the track corridor by one cell margin
  // so coarse diagonal triangles can never bridge above the smooth trackDeck trimesh.
  for (let col = 0; col <= cols; col++) {
    const x = -halfSize + (col / cols) * terrain.size;
    for (let row = 0; row <= rows; row++) {
      const z = -halfSize + (row / rows) * terrain.size;
      let h = terrain.getHeight(x, z);
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + cellSize * 0.85) {
        h = Math.min(h, closest.sample.position.y - 0.55);
      }
      heights[col * (rows + 1) + row] = h;
    }
  }

  const terrainDesc: TerrainColliderDesc = {
    rows,
    cols,
    scaleX: terrain.size,
    scaleY: 1.0,
    scaleZ: terrain.size,
    heights,
    collisionGroups: makeCollisionGroups(
      COLLISION_LAYERS.TERRAIN,
      COLLISION_LAYERS.VEHICLE | COLLISION_LAYERS.OBSTACLE,
    ),
  };

  const lakeDesc: LakeColliderDesc = {
    centerX: ALPINE_WORLD_CONFIG.lakeCenterX,
    centerY: ALPINE_WORLD_CONFIG.lakeLevel - 0.25,
    centerZ: ALPINE_WORLD_CONFIG.lakeCenterZ,
    halfWidth: ALPINE_WORLD_CONFIG.lakeRadiusX * 1.08,
    halfThickness: 0.25,
    halfDepth: ALPINE_WORLD_CONFIG.lakeRadiusZ * 1.08,
    collisionGroups: makeCollisionGroups(COLLISION_LAYERS.LAKE, COLLISION_LAYERS.VEHICLE),
  };

  const boundaryPoints = track.getBoundaryPoints();
  const boundaries: BoundarySegmentDesc[] = [];
  const stride = 2; // Downsample dense spline into clean barrier spans (~10m each).

  for (let i = 0; i < boundaryPoints.length; i += stride) {
    const nextIdx = (i + stride) % boundaryPoints.length;
    const curr = boundaryPoints[i]!;
    const next = boundaryPoints[nextIdx]!;

    for (const side of ['left', 'right'] as const) {
      const p0 = side === 'left' ? curr.left : curr.right;
      const p1 = side === 'left' ? next.left : next.right;
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;

      boundaries.push({
        side,
        startX: p0.x,
        startY: p0.y,
        startZ: p0.z,
        endX: p1.x,
        endY: p1.y,
        endZ: p1.z,
        length,
        height: 2.2,
        thickness: 0.8,
        yawRad: Math.atan2(dx, dz),
        collisionGroups: makeCollisionGroups(COLLISION_LAYERS.BOUNDARY, COLLISION_LAYERS.VEHICLE),
      });
    }
  }

  const obstacleDescs: ObstacleColliderDesc[] = obstacles.map((o) => ({
    ...o,
    collisionGroups: makeCollisionGroups(COLLISION_LAYERS.OBSTACLE, COLLISION_LAYERS.VEHICLE),
  }));

  // Smooth trimesh deck directly along TrackSpline so wheels never bump on coarse terrain cells.
  const tSamples = track.samples;
  const tn = tSamples.length;
  const deckVerts = new Float32Array((tn + 1) * 2 * 3);
  const deckIdx = new Uint32Array(tn * 6);
  const deckHalfW = track.halfWidth + 2.0;
  for (let i = 0; i <= tn; i++) {
    const s = tSamples[i % tn]!;
    const vBase = i * 6;
    // Left edge
    deckVerts[vBase] = s.position.x - s.right.x * deckHalfW;
    deckVerts[vBase + 1] = s.position.y - s.right.y * deckHalfW + deckLift;
    deckVerts[vBase + 2] = s.position.z - s.right.z * deckHalfW;
    // Right edge
    deckVerts[vBase + 3] = s.position.x + s.right.x * deckHalfW;
    deckVerts[vBase + 4] = s.position.y + s.right.y * deckHalfW + deckLift;
    deckVerts[vBase + 5] = s.position.z + s.right.z * deckHalfW;
  }
  for (let i = 0; i < tn; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = (i + 1) * 2;
    const d = c + 1;
    const o = i * 6;
    // CCW winding (+right x +tangent = +UP normal).
    deckIdx[o] = a;
    deckIdx[o + 1] = b;
    deckIdx[o + 2] = c;
    deckIdx[o + 3] = b;
    deckIdx[o + 4] = d;
    deckIdx[o + 5] = c;
  }

  const trackDeck: TrackTrimeshColliderDesc = {
    vertices: deckVerts,
    indices: deckIdx,
    collisionGroups: makeCollisionGroups(COLLISION_LAYERS.TRACK, COLLISION_LAYERS.VEHICLE),
  };

  return {
    terrain: terrainDesc,
    trackDeck,
    lake: lakeDesc,
    boundaries,
    obstacles: obstacleDescs,
  };
}

/**
 * Instantiates static Rapier 3D colliders from a generated bundle once the
 * physics WASM world has been initialized. Does not attach vehicle bodies (M5).
 */
export function attachWorldCollidersToRapier(
  physics: PhysicsEngine,
  bundle: WorldColliderBundle,
): number {
  const rapier = physics.getRapier();
  const world = physics.getWorld();
  if (!rapier || !world) {
    throw new Error('PhysicsEngine must be initialized before attaching world colliders.');
  }

  let count = 0;

  // 1. Terrain heightfield
  const hfDesc = rapier.ColliderDesc.heightfield(
    bundle.terrain.rows,
    bundle.terrain.cols,
    bundle.terrain.heights,
    { x: bundle.terrain.scaleX, y: bundle.terrain.scaleY, z: bundle.terrain.scaleZ },
  );
  hfDesc.setCollisionGroups(bundle.terrain.collisionGroups);
  hfDesc.setFriction(0.65);
  world.createCollider(hfDesc);
  count++;

  // 1b. Smooth closed-loop track deck trimesh
  const deckDesc = rapier.ColliderDesc.trimesh(
    bundle.trackDeck.vertices,
    bundle.trackDeck.indices,
  );
  deckDesc.setCollisionGroups(bundle.trackDeck.collisionGroups);
  deckDesc.setFriction(0.65);
  world.createCollider(deckDesc);
  count++;

  // 2. Frozen lake low-friction slab
  const lake = bundle.lake;
  const lakeDesc = rapier.ColliderDesc.cuboid(lake.halfWidth, lake.halfThickness, lake.halfDepth)
    .setTranslation(lake.centerX, lake.centerY, lake.centerZ)
    .setFriction(0.18)
    .setCollisionGroups(lake.collisionGroups);
  world.createCollider(lakeDesc);
  count++;

  // 3. Track boundary barriers
  for (const seg of bundle.boundaries) {
    const midX = (seg.startX + seg.endX) * 0.5;
    const midY = (seg.startY + seg.endY) * 0.5 + seg.height * 0.5;
    const midZ = (seg.startZ + seg.endZ) * 0.5;
    const qy = Math.sin(seg.yawRad * 0.5);
    const qw = Math.cos(seg.yawRad * 0.5);

    const wall = rapier.ColliderDesc.cuboid(seg.thickness * 0.5, seg.height * 0.5, seg.length * 0.5)
      .setTranslation(midX, midY, midZ)
      .setRotation({ x: 0, y: qy, z: 0, w: qw })
      .setFriction(0.35)
      .setCollisionGroups(seg.collisionGroups);
    world.createCollider(wall);
    count++;
  }

  // 4. Environmental obstacles
  for (const obs of bundle.obstacles) {
    const desc = rapier.ColliderDesc.cylinder(obs.height * 0.5, obs.radius)
      .setTranslation(obs.x, obs.y + obs.height * 0.5, obs.z)
      .setFriction(0.5)
      .setCollisionGroups(obs.collisionGroups);
    world.createCollider(desc);
    count++;
  }

  return count;
}
