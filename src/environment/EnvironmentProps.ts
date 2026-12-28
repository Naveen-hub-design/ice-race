import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG, type AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { GlacierIceMaterial } from '@/materials/GlacierIceMaterial';
import { MATERIAL_ROUGHNESS } from '@/materials/materialQuality';
import type { ObstacleColliderDesc } from '@/physics/ColliderBuilder';
import { GLSL_NOISE_CORE } from '@/rendering/shaders/iceboundNoise.glsl';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';

export interface PropCounts {
  rocks: number;
  iceBoulders: number;
  glaciers: number;
  snowMounds: number;
  pineTrees: number;
  trackMarkers: number;
}

/**
 * Deterministic instanced environmental prop population using Three.js InstancedMesh.
 * Places snow-covered rocks, ice boulders, glacier spires, wind-carved snow mounds,
 * alpine pines, and trackside marker bollards with zero repetitive grid patterns.
 */
export class EnvironmentProps implements Disposable {
  public readonly group = new THREE.Group();
  public readonly obstacleAnchors: Array<{
    kind: ObstacleColliderDesc['kind'];
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
  }> = [];

  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private glacierIceMaterial: GlacierIceMaterial | null = null;
  private counts: PropCounts = {
    rocks: 0,
    iceBoulders: 0,
    glaciers: 0,
    snowMounds: 0,
    pineTrees: 0,
    trackMarkers: 0,
  };

  constructor(
    terrain: AlpineTerrain,
    track: TrackSpline,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    registerCsmMaterial?: (mat: THREE.MeshStandardMaterial) => void,
  ) {
    this.group.name = 'AlpineEnvironmentProps';
    this.rebuild(terrain, track, preset, profile, sunDirection, registerCsmMaterial);
  }

  public applyAtmosphere(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    this.glacierIceMaterial?.applyAtmosphere(preset, sunDirection);
  }

  public getCounts(): PropCounts {
    return { ...this.counts };
  }

  public getShowcaseAnchor(kind: 'glacier' | 'rock'): { x: number; y: number; z: number } | null {
    const match = this.obstacleAnchors.find((a) => a.kind === kind);
    return match ? { x: match.x, y: match.y, z: match.z } : null;
  }

  public getGlacierAnchors(): Array<{ x: number; y: number; z: number }> {
    return this.obstacleAnchors
      .filter((a) => a.kind === 'glacier')
      .map((a) => ({ x: a.x, y: a.y, z: a.z }));
  }

  public getShadowMaterials(): THREE.MeshStandardMaterial[] {
    return this.materials.filter(
      (m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial,
    );
  }

  public rebuild(
    terrain: AlpineTerrain,
    track: TrackSpline,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    registerCsmMaterial?: (mat: THREE.MeshStandardMaterial) => void,
  ): void {
    this.clear();
    this.obstacleAnchors.length = 0;

    // Deterministic LCG seeded from world config.
    let seed = ALPINE_WORLD_CONFIG.seed ^ 0x9e3779b9;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    const dummy = new THREE.Object3D();
    const p = profile.props;

    // Shared materials (snow-capped granite rocks, M3 translucent glacier ice, snow mounds, pine foliage, marker bollards).
    const rockMat = createSnowCappedMaterial('#586578', 0.84, 'AlpineRockInstancedMat', true);
    const glacierIceMat = new GlacierIceMaterial(preset, profile, sunDirection, 'GlacialIceInstancedMat');
    this.glacierIceMaterial = glacierIceMat;
    const iceMat = glacierIceMat.material;
    const moundMat = new THREE.MeshStandardMaterial({
      name: 'SnowMoundInstancedMat',
      color: '#dce8f5',
      roughness: MATERIAL_ROUGHNESS.powderSnowMin,
      metalness: 0.0,
    });
    const pineMat = createSnowCappedMaterial('#243832', 0.88, 'AlpinePineInstancedMat', false);
    const markerPoleMat = new THREE.MeshStandardMaterial({
      name: 'TrackMarkerPoleMat',
      color: '#1e2836',
      roughness: 0.55,
      metalness: 0.65,
    });
    const markerGlowMat = new THREE.MeshStandardMaterial({
      name: 'TrackMarkerGlowMat',
      color: '#ffdfbe',
      emissive: new THREE.Color('#ff9d42'),
      emissiveIntensity: 2.3,
      roughness: 0.25,
    });

    if (registerCsmMaterial) {
      registerCsmMaterial(rockMat);
      registerCsmMaterial(moundMat);
      registerCsmMaterial(pineMat);
      registerCsmMaterial(markerPoleMat);
    }

    this.materials.push(rockMat, iceMat, moundMat, pineMat, markerPoleMat, markerGlowMat);

    // Geometries
    const rockGeo = buildDisplacedBoulderGeometry(1.0, 1.0, 7);
    const iceBoulderGeo = buildDisplacedBoulderGeometry(1.0, 0.88, 19);
    const glacierGeo = buildGlacierSpireGeometry();
    const moundGeo = buildSnowMoundGeometry();
    const pineGeo = buildPineTreeGeometry();
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.85, 6);
    const glowCapGeo = new THREE.BoxGeometry(0.24, 0.42, 0.24);
    this.geometries.push(rockGeo, iceBoulderGeo, glacierGeo, moundGeo, pineGeo, poleGeo, glowCapGeo);

    // 1. Snow-covered alpine rocks (scattered outside track corridor & lake)
    const rockMatrices: THREE.Matrix4[] = [];
    for (let attempt = 0; attempt < p.rockCount * 5 && rockMatrices.length < p.rockCount; attempt++) {
      const r = 65 + Math.pow(rand(), 0.72) * 520;
      const theta = rand() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (terrain.sampleLakeNormalizedDistance(x, z) < 0.96) continue;
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + track.shoulderWidth + 3.5) continue;

      // Estimate local slope and keep boulders below steep mountain flank cliffs so none float over coarse mesh faces.
      const s = terrain.sample(x, z);
      if (s.height > 38) continue;
      const hEast = terrain.getHeight(x + 4.5, z);
      const hWest = terrain.getHeight(x - 4.5, z);
      const hNorth = terrain.getHeight(x, z + 4.5);
      const hSouth = terrain.getHeight(x, z - 4.5);
      if (Math.max(Math.abs(hEast - s.height), Math.abs(hWest - s.height), Math.abs(hNorth - s.height), Math.abs(hSouth - s.height)) > 1.8) continue;

      const scaleXZ = 1.8 + Math.pow(rand(), 1.8) * 9.5;
      const scaleY = scaleXZ * (0.45 + rand() * 0.45);
      const seatDepth = Math.max(scaleY * 0.55, 1.3);
      dummy.position.set(x, s.height - seatDepth, z);
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ * (0.75 + rand() * 0.45));
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());

      if (rockMatrices.length <= 80) {
        this.obstacleAnchors.push({
          kind: 'rock',
          x,
          y: s.height,
          z,
          radius: scaleXZ * 0.8,
          height: scaleY * 1.4,
        });
      }
    }
    this.addInstanced('InstancedAlpineRocks', rockGeo, rockMat, rockMatrices, profile.shadows.enabled);

    // 2. Ice boulders (clustered near frozen lake rim and ice exit)
    const iceBoulderMatrices: THREE.Matrix4[] = [];
    for (let attempt = 0; attempt < p.iceBoulderCount * 6 && iceBoulderMatrices.length < p.iceBoulderCount; attempt++) {
      const ang = rand() * Math.PI * 2;
      const rad = 0.82 + rand() * 0.48;
      const x = ALPINE_WORLD_CONFIG.lakeCenterX + Math.cos(ang) * ALPINE_WORLD_CONFIG.lakeRadiusX * rad;
      const z = ALPINE_WORLD_CONFIG.lakeCenterZ + Math.sin(ang) * ALPINE_WORLD_CONFIG.lakeRadiusZ * rad;
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + 4.0) continue;

      const y = Math.max(ALPINE_WORLD_CONFIG.lakeLevel, terrain.getHeight(x, z));
      const scale = 1.1 + Math.pow(rand(), 1.6) * 3.8;
      dummy.position.set(x, y - scale * 0.18, z);
      dummy.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI * 2, (rand() - 0.5) * 0.28);
      dummy.scale.set(scale, scale * (0.65 + rand() * 0.55), scale * (0.8 + rand() * 0.4));
      dummy.updateMatrix();
      iceBoulderMatrices.push(dummy.matrix.clone());

      this.obstacleAnchors.push({
        kind: 'ice-boulder',
        x,
        y,
        z,
        radius: scale * 0.75,
        height: scale * 1.2,
      });
    }
    this.addInstanced('InstancedIceBoulders', iceBoulderGeo, iceMat, iceBoulderMatrices, profile.shadows.enabled);

    // 3. Dramatic glacier spires & ice formations around the shoreline & upper canyon
    const glacierMatrices: THREE.Matrix4[] = [];
    for (let attempt = 0; attempt < p.glacierCount * 8 && glacierMatrices.length < p.glacierCount; attempt++) {
      const ang = rand() * Math.PI * 2;
      const rad = 0.96 + rand() * 0.52;
      const x = ALPINE_WORLD_CONFIG.lakeCenterX + Math.cos(ang) * ALPINE_WORLD_CONFIG.lakeRadiusX * rad;
      const z = ALPINE_WORLD_CONFIG.lakeCenterZ + Math.sin(ang) * ALPINE_WORLD_CONFIG.lakeRadiusZ * rad;
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + track.shoulderWidth + 6.5) continue;

      const y = Math.max(ALPINE_WORLD_CONFIG.lakeLevel, terrain.getHeight(x, z));
      const sXZ = 2.6 + rand() * 4.5;
      const sY = 7.5 + rand() * 14.5;
      dummy.position.set(x, y + sY * 0.12 - 1.2, z);
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      dummy.scale.set(sXZ, sY, sXZ * (0.65 + rand() * 0.5));
      dummy.updateMatrix();
      glacierMatrices.push(dummy.matrix.clone());

      this.obstacleAnchors.push({
        kind: 'glacier',
        x,
        y,
        z,
        radius: sXZ * 0.75,
        height: sY * 0.9,
      });
    }
    this.addInstanced('InstancedGlacierSpires', glacierGeo, iceMat, glacierMatrices, profile.shadows.enabled);

    // 4. Sculpted snow mounds near track shoulders and valley floor
    const moundMatrices: THREE.Matrix4[] = [];
    for (let attempt = 0; attempt < p.snowMoundCount * 5 && moundMatrices.length < p.snowMoundCount; attempt++) {
      const x = (rand() - 0.5) * 680;
      const z = (rand() - 0.5) * 620;
      if (terrain.sampleLakeNormalizedDistance(x, z) < 1.1) continue;
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + track.shoulderWidth + 8.5) continue;

      const s = terrain.sample(x, z);
      if (s.height > 44) continue;

      const sx = 5.5 + rand() * 10.5;
      const sy = 0.8 + rand() * 1.9;
      dummy.position.set(x, s.height - sy * 0.22, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx * (0.55 + rand() * 0.45));
      dummy.updateMatrix();
      moundMatrices.push(dummy.matrix.clone());
    }
    this.addInstanced('InstancedSnowMounds', moundGeo, moundMat, moundMatrices, false);

    // 5. Snow-dusted alpine pine clusters on mid-valley benches (sells massive scale!)
    const pineMatrices: THREE.Matrix4[] = [];
    const clusterCenters: Array<[number, number]> = [
      [-145, 45],
      [-285, -30],
      [-215, -195],
      [-70, -210],
      [215, -135],
      [230, 40],
      [120, 175],
      [-40, 210],
      [-210, 165],
      [18, -225],
    ];
    for (let i = 0; i < p.pineTreeCount * 4 && pineMatrices.length < p.pineTreeCount; i++) {
      const center = clusterCenters[Math.floor(rand() * clusterCenters.length)]!;
      const spread = 24 + rand() * 68;
      const ang = rand() * Math.PI * 2;
      const x = center[0] + Math.cos(ang) * spread;
      const z = center[1] + Math.sin(ang) * spread;
      if (terrain.sampleLakeNormalizedDistance(x, z) < 1.15) continue;
      const closest = track.queryClosestXZ(x, z);
      if (closest && Math.abs(closest.signedLateral) < track.halfWidth + track.shoulderWidth + 5.0) continue;

      const s = terrain.sample(x, z);
      if (s.height < 2.2 || s.height > 62) continue;

      const hScale = 0.72 + rand() * 0.75;
      dummy.position.set(x, s.height - 0.35, z);
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(hScale * (0.85 + rand() * 0.25), hScale, hScale * (0.85 + rand() * 0.25));
      dummy.updateMatrix();
      pineMatrices.push(dummy.matrix.clone());
    }
    this.addInstanced('InstancedAlpinePines', pineGeo, pineMat, pineMatrices, profile.shadows.enabled);

    // 6. Trackside marker bollards for clear silhouette readability on every curve
    const poleMatrices: THREE.Matrix4[] = [];
    const capMatrices: THREE.Matrix4[] = [];
    const step = Math.max(2, p.markerInterval);
    for (let i = 0; i < track.samples.length; i += step) {
      const s = track.samples[i]!;
      for (const side of [-1, 1] as const) {
        const offset = (track.halfWidth + 1.1) * side;
        const x = s.position.x + s.right.x * offset;
        const y = s.position.y + s.right.y * offset;
        const z = s.position.z + s.right.z * offset;

        dummy.position.set(x, y + 0.9, z);
        dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMatrices.push(dummy.matrix.clone());

        dummy.position.set(x, y + 1.82, z);
        dummy.updateMatrix();
        capMatrices.push(dummy.matrix.clone());
      }
    }
    this.addInstanced('InstancedTrackMarkerPoles', poleGeo, markerPoleMat, poleMatrices, false);
    this.addInstanced('InstancedTrackMarkerGlows', glowCapGeo, markerGlowMat, capMatrices, false);

    // 7. Ground-hugging soft contact AO discs under rocks, boulders & glaciers (HIGH / ULTRA).
    if (profile.atmosphere.contactShadowsEnabled) {
      const aoMatrices: THREE.Matrix4[] = [];
      for (const a of this.obstacleAnchors) {
        dummy.position.set(a.x, a.y + 0.14, a.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        const r = Math.max(2.2, a.radius * 1.45);
        dummy.scale.set(r, r, 1);
        dummy.updateMatrix();
        aoMatrices.push(dummy.matrix.clone());
      }
      if (aoMatrices.length > 0) {
        const aoTex = createContactShadowTexture();
        this.textures.push(aoTex);
        const aoGeo = new THREE.PlaneGeometry(2.0, 2.0);
        const aoMat = new THREE.MeshBasicMaterial({
          name: 'InstancedContactAOMat',
          map: aoTex,
          color: '#10213b',
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        this.geometries.push(aoGeo);
        this.materials.push(aoMat);
        this.addInstanced('InstancedContactAO', aoGeo, aoMat, aoMatrices, false);
      }
    }

    this.counts = {
      rocks: rockMatrices.length,
      iceBoulders: iceBoulderMatrices.length,
      glaciers: glacierMatrices.length,
      snowMounds: moundMatrices.length,
      pineTrees: pineMatrices.length,
      trackMarkers: poleMatrices.length,
    };
  }

  public dispose(): void {
    this.clear();
  }

  private addInstanced(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: THREE.Matrix4[],
    castShadow: boolean,
  ): void {
    if (matrices.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]!);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    this.meshes.push(mesh);
  }

  private clear(): void {
    for (const mesh of this.meshes) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.meshes.length = 0;
    for (const geo of this.geometries) {
      geo.dispose();
    }
    this.geometries.length = 0;
    for (const mat of this.materials) {
      mat.dispose();
    }
    this.materials.length = 0;
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
    this.glacierIceMaterial = null;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size / 2;
    const g = ctx.createRadialGradient(h, h, size * 0.08, h, h, h);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
    g.addColorStop(0.82, 'rgba(255, 255, 255, 0.08)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a MeshStandardMaterial with world-space organic snow accumulation on
 * upward-facing surfaces, optional granite surface grain, and bottom snow collars
 * so snow-covered rocks blend naturally into surrounding snow drifts.
 */
function createSnowCappedMaterial(
  baseHex: string,
  roughness: number,
  name: string,
  includeBaseCollar: boolean,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: baseHex,
    roughness,
    metalness: 0.02,
    flatShading: true,
  });

  mat.customProgramCacheKey = () => `icebound-snowcap-v3-${name}`;
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vCapUpDot;
        varying float vCapLocalY;
        varying vec3 vCapWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCapLocalY = position.y;
        vec3 capWorldN = objectNormal;
        vec4 capLocalPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          capWorldN = mat3(instanceMatrix) * capWorldN;
          capLocalPos = instanceMatrix * capLocalPos;
        #endif
        vCapWorldPos = (modelMatrix * capLocalPos).xyz;
        capWorldN = normalize(mat3(modelMatrix) * capWorldN);
        vCapUpDot = capWorldN.y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vCapUpDot;
        varying float vCapLocalY;
        varying vec3 vCapWorldPos;
        ${GLSL_NOISE_CORE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float capGrain = ib_fbm(vCapWorldPos.xz * 0.24 + vCapWorldPos.y * 0.19, 3);
        diffuseColor.rgb *= (0.86 + capGrain * 0.28);
        float snowCap = smoothstep(0.36, 0.72, vCapUpDot + (capGrain - 0.5) * 0.28);
        ${
          includeBaseCollar
            ? 'float snowCollar = 1.0 - smoothstep(-0.35, 0.22, vCapLocalY + (capGrain - 0.5) * 0.16); float snowBlend = clamp(max(snowCap * 0.88, snowCollar * 0.78), 0.0, 0.92);'
            : 'float snowBlend = snowCap * 0.85;'
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.92, 0.97), snowBlend);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${MATERIAL_ROUGHNESS.powderSnowMin.toFixed(2)}, snowBlend);`,
      );
  };
  return mat;
}

function buildDisplacedBoulderGeometry(
  radius: number,
  yScale: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes['position'];
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const j = 0.78 + 0.34 * Math.sin(x * 2.9 + seed) * Math.cos(z * 2.7 - y * 1.9);
      pos.setXYZ(i, x * j, y * yScale * (y > 0 ? 1.05 : 0.72) * j, z * j);
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function buildGlacierSpireGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.14, 1.0, 1.0, 6, 3);
  const pos = geo.attributes['position'];
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const facet = 0.76 + 0.38 * Math.sin(x * 3.1 + y * 4.2 + z * 2.4);
      const shear = y * 0.16;
      pos.setXYZ(i, x * facet + shear, y, z * facet);
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function buildSnowMoundGeometry(): THREE.BufferGeometry {
  // Smooth radial cosine-bell snow drift with tucked skirt (no square corners on slopes).
  const geo = new THREE.SphereGeometry(1.0, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const pos = geo.attributes['position'];
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.min(1.0, Math.hypot(x, z));
      const bell = Math.pow(1.0 - r * r * 0.88, 1.35);
      const skirt = r > 0.88 ? -0.35 : 0.0;
      const drift = y > 0.02 ? bell * (1.0 + 0.12 * Math.sin(x * 3.1 + z * 1.8)) + skirt : -0.42;
      pos.setY(i, drift);
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function buildPineTreeGeometry(): THREE.BufferGeometry {
  // Single merged 4-tier stylized alpine conifer for ultra-low draw call count via InstancedMesh.
  const tiers: Array<{ r: number; h: number; y: number }> = [
    { r: 2.5, h: 4.5, y: 2.6 },
    { r: 2.0, h: 4.1, y: 4.9 },
    { r: 1.45, h: 3.6, y: 7.0 },
    { r: 0.9, h: 3.0, y: 8.8 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const tier of tiers) {
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 7, 1);
    cone.translate(0, tier.y, 0);
    const nonIdx = cone.toNonIndexed();
    const p = nonIdx.attributes['position']!;
    const n = nonIdx.attributes['normal']!;
    const u = nonIdx.attributes['uv']!;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(u.getX(i), u.getY(i));
    }
    cone.dispose();
    nonIdx.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}
