import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { Disposable } from '@/core/Disposable';
import { buildStartingGridSlots } from '@/config/raceConfig';
import { MATERIAL_ROUGHNESS } from '@/materials/materialQuality';
import { GLSL_NOISE_CORE } from '@/rendering/shaders/iceboundNoise.glsl';
import type { TrackSpline } from '@/track/TrackSpline';
import { clamp } from '@/utils/math';

export interface TrackBuildResult extends Disposable {
  group: THREE.Group;
  trackMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  trackMaterial: THREE.MeshStandardMaterial;
  gantryGroup: THREE.Group;
  obstacleAnchors: ReadonlyArray<{ position: THREE.Vector3; radius: number; height: number }>;
}

/**
 * Generates the procedural closed-loop alpine racing track surface, start/finish
 * arch gantry, and sector checkpoint beacon portals.
 * Surface vertex colors encode: R = compacted snow, G = tire-track darkness, B = exposed ice weight.
 */
export function buildAlpineTrack(
  spline: TrackSpline,
  preset: AtmospherePreset,
  registerShadowMaterial?: (mat: THREE.MeshStandardMaterial) => void,
): TrackBuildResult {
  const group = new THREE.Group();
  group.name = 'AlpineRacingTrackGroup';

  const trackGeo = buildTrackRibbonGeometry(spline);

  const trackMaterial = new THREE.MeshStandardMaterial({
    name: 'AlpineTrackSurfaceMaterial',
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  // Modulate roughness slightly by surface type using vertex color blue channel (ice).
  if (registerShadowMaterial) {
    registerShadowMaterial(trackMaterial);
  }
  injectTrackSurfaceDetail(trackMaterial, preset);

  const trackMesh = new THREE.Mesh(trackGeo, trackMaterial);
  trackMesh.name = 'AlpineTrackSurface';
  trackMesh.receiveShadow = true;
  trackMesh.castShadow = false;
  group.add(trackMesh);

  // Build start/finish arch gantry & 4 checkpoint portals.
  const gantryGroup = new THREE.Group();
  gantryGroup.name = 'TrackCheckpointsAndGantry';
  const obstacleAnchors: Array<{ position: THREE.Vector3; radius: number; height: number }> = [];

  const steelMat = new THREE.MeshStandardMaterial({
    name: 'GantrySteelMaterial',
    color: '#253142',
    roughness: 0.42,
    metalness: 0.72,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    name: 'StartFinishBannerMaterial',
    color: '#101d30',
    roughness: 0.78,
    metalness: 0.12,
  });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    name: 'TrackCyanEmissive',
    color: '#95e2ff',
    emissive: new THREE.Color('#2ab5e8'),
    emissiveIntensity: 1.55,
    roughness: 0.35,
    metalness: 0.08,
  });
  const amberGlowMat = new THREE.MeshStandardMaterial({
    name: 'TrackAmberEmissive',
    color: '#ffd29f',
    emissive: new THREE.Color('#e88a3a'),
    emissiveIntensity: 1.45,
    roughness: 0.35,
    metalness: 0.08,
  });

  for (const cp of spline.checkpoints) {
    const yaw = Math.atan2(cp.tangent.x, cp.tangent.z);
    const portal = new THREE.Group();
    portal.position.copy(cp.position);
    portal.rotation.y = yaw;
    portal.name = cp.isStartFinish ? 'StartFinishGantry' : `CheckpointGate_${cp.index}`;

    const halfSpan = cp.width * 0.5 + 1.4;
    const pillarHeight = cp.isStartFinish ? 9.5 : 6.2;

    const pillarGeo = new THREE.BoxGeometry(0.95, pillarHeight, 1.15);
    const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
    leftPillar.position.set(-halfSpan, pillarHeight * 0.5, 0);
    leftPillar.castShadow = true;
    leftPillar.receiveShadow = true;

    const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
    rightPillar.position.set(halfSpan, pillarHeight * 0.5, 0);
    rightPillar.castShadow = true;
    rightPillar.receiveShadow = true;

    portal.add(leftPillar, rightPillar);

    // Register exact world-space pillar collision anchors for Rapier 3D readiness.
    const leftWorld = cp.position.clone().addScaledVector(cp.right, -halfSpan);
    const rightWorld = cp.position.clone().addScaledVector(cp.right, halfSpan);
    obstacleAnchors.push(
      { position: leftWorld, radius: 0.9, height: pillarHeight },
      { position: rightWorld, radius: 0.9, height: pillarHeight },
    );

    if (cp.isStartFinish) {
      const crossbar = new THREE.Mesh(
        new THREE.BoxGeometry(halfSpan * 2 + 1.6, 1.65, 1.3),
        bannerMat,
      );
      crossbar.position.set(0, pillarHeight - 0.5, 0);
      crossbar.castShadow = true;
      portal.add(crossbar);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(halfSpan * 2 + 1.2, 0.24, 1.38),
        cyanGlowMat,
      );
      trim.position.set(0, pillarHeight - 1.35, 0);
      portal.add(trim);

      const topTrim = new THREE.Mesh(
        new THREE.BoxGeometry(halfSpan * 2 + 1.2, 0.16, 1.38),
        amberGlowMat,
      );
      topTrim.position.set(0, pillarHeight + 0.3, 0);
      portal.add(topTrim);
    } else {
      const markerGeo = new THREE.BoxGeometry(0.45, 2.1, 0.45);
      const glowMat = cp.index === 2 ? cyanGlowMat : amberGlowMat;
      const lm = new THREE.Mesh(markerGeo, glowMat);
      lm.position.set(-halfSpan, pillarHeight - 0.9, 0.45);
      const rm = new THREE.Mesh(markerGeo, glowMat);
      rm.position.set(halfSpan, pillarHeight - 0.9, 0.45);
      portal.add(lm, rm);
    }

    gantryGroup.add(portal);
  }

  group.add(gantryGroup);

  // Subtle glowing start-finish line strip painted onto the track deck.
  const sf = spline.startFinish;
  const lineGeo = new THREE.PlaneGeometry(sf.width - 1.2, 1.8);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshStandardMaterial({
    color: '#c8dce8',
    emissive: new THREE.Color('#3ea8d4'),
    emissiveIntensity: 0.24,
    roughness: 0.88,
    metalness: 0.02,
  });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.copy(sf.position).add(new THREE.Vector3(0, 0.19, 0));
  lineMesh.rotation.y = Math.atan2(sf.tangent.x, sf.tangent.z);
  group.add(lineMesh);

  // Subtle staggered starting-grid stencil brackets for 6 racers behind start/finish.
  const gridSlots = buildStartingGridSlots(spline, 6);
  const gridBracketMat = new THREE.MeshBasicMaterial({
    color: '#d8eeff',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const gridBarGeo = new THREE.PlaneGeometry(2.8, 0.24);
  gridBarGeo.rotateX(-Math.PI / 2);
  const gridSideGeo = new THREE.PlaneGeometry(0.22, 1.35);
  gridSideGeo.rotateX(-Math.PI / 2);
  for (const slot of gridSlots) {
    const slotGrp = new THREE.Group();
    slotGrp.position.set(slot.x, slot.y + 0.21, slot.z);
    slotGrp.rotation.y = slot.yawRad;
    const frontBar = new THREE.Mesh(gridBarGeo, gridBracketMat);
    frontBar.position.z = 2.65;
    const leftSide = new THREE.Mesh(gridSideGeo, gridBracketMat);
    leftSide.position.set(-1.3, 0, 1.98);
    const rightSide = new THREE.Mesh(gridSideGeo, gridBracketMat);
    rightSide.position.set(1.3, 0, 1.98);
    slotGrp.add(frontBar, leftSide, rightSide);
    group.add(slotGrp);
  }

  return {
    group,
    trackMesh,
    trackMaterial,
    gantryGroup,
    obstacleAnchors,
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      trackMaterial.dispose();
      steelMat.dispose();
      bannerMat.dispose();
      cyanGlowMat.dispose();
      amberGlowMat.dispose();
      lineMat.dispose();
      gridBracketMat.dispose();
    },
  };
}

function buildTrackRibbonGeometry(spline: TrackSpline): THREE.BufferGeometry {
  const samples = spline.samples;
  const n = samples.length;
  // Cross-section stops: left shoulder, left lane edge, left rut, center, right rut, right lane edge, right shoulder
  const crossStops = [-1.22, -1.0, -0.45, 0.0, 0.45, 1.0, 1.22];
  const cols = crossStops.length;
  const rows = n + 1; // Close loop cleanly

  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const colors = new Float32Array(rows * cols * 3);
  const indices: number[] = [];

  const halfW = spline.halfWidth;
  let runningDist = 0;

  for (let i = 0; i < rows; i++) {
    const s = samples[i % n]!;
    if (i > 0) {
      const prev = samples[(i - 1) % n]!;
      runningDist += s.position.distanceTo(prev.position);
    }

    for (let j = 0; j < cols; j++) {
      const stop = crossStops[j]!;
      const lateral = stop * halfW;
      const isShoulder = Math.abs(stop) > 1.01;
      // Match ColliderBuilder trackDeck lift (0.16) so tires meet visual snow cleanly.
      const lift = isShoulder ? -0.18 : 0.16;

      const idx = i * cols + j;
      positions[idx * 3] = s.position.x + s.right.x * lateral;
      positions[idx * 3 + 1] = s.position.y + s.right.y * lateral + lift;
      positions[idx * 3 + 2] = s.position.z + s.right.z * lateral;

      uvs[idx * 2] = stop * 0.5 + 0.5;
      uvs[idx * 2 + 1] = runningDist * 0.04;

      // Subtle tire-rut compression darkening in the racing lanes & glossy ice on lake deck.
      const rutFactor = Math.exp(-Math.pow((Math.abs(stop) - 0.42) / 0.22, 2));
      const edgeBerm = clamp((Math.abs(stop) - 0.88) / 0.34, 0, 1);

      const snowR = 0.72 - rutFactor * 0.14 + edgeBerm * 0.18;
      const snowG = 0.79 - rutFactor * 0.12 + edgeBerm * 0.14;
      const snowB = 0.88 - rutFactor * 0.08 + edgeBerm * 0.09;

      const iceR = 0.26;
      const iceG = 0.50;
      const iceB = 0.70;

      const mixIce = s.iceWeight * (1.0 - edgeBerm * 0.65);
      colors[idx * 3] = snowR * (1 - mixIce) + iceR * mixIce;
      colors[idx * 3 + 1] = snowG * (1 - mixIce) + iceG * mixIce;
      colors[idx * 3 + 2] = snowB * (1 - mixIce) + iceB * mixIce;
    }
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      // CCW winding matching ColliderBuilder (+right x +tangent = +UP normal).
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function injectTrackSurfaceDetail(
  material: THREE.MeshStandardMaterial,
  _preset: AtmospherePreset,
): void {
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'icebound-track-surface-v3';
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTrackWorldPos;
        varying vec2 vTrackUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTrackWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTrackUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTrackWorldPos;
        varying vec2 vTrackUv;
        ${GLSL_NOISE_CORE}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Separate compacted racing snow, powder shoulder berms, and wind-polished frozen lake deck ice.
        float iceMaskTr = smoothstep(0.08, 0.34, vColor.b - vColor.r);
        float shoulderPowder = smoothstep(0.36, 0.50, abs(vTrackUv.x - 0.5));
        float snowGrain = ib_fbm(vTrackWorldPos.xz * 0.42, 3);
        float fineGrain = ib_noise2(vTrackWorldPos.xz * 2.1);
        float treadWarp = ib_noise2(vTrackWorldPos.xz * 0.14) * 1.3;
        float treadStreaks = sin(vTrackUv.x * 46.0 + treadWarp) * 0.5 + 0.5;
        float laneCompact = (1.0 - shoulderPowder) * (0.65 + 0.35 * treadStreaks);

        vec3 trTint = mix(vec3(0.90 + treadStreaks * 0.08), vec3(0.98), iceMaskTr);
        diffuseColor.rgb *= mix(trTint, vec3(1.04), shoulderPowder * 0.55);

        float rCompact = mix(${MATERIAL_ROUGHNESS.compactedSnowMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.compactedSnowMax.toFixed(2)}, snowGrain * 0.7 + fineGrain * 0.3);
        float rPowderEdge = mix(${MATERIAL_ROUGHNESS.powderSnowMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.powderSnowMax.toFixed(2)}, fineGrain);
        float rPolishedIce = mix(${MATERIAL_ROUGHNESS.polishedIceMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.roughIceMin.toFixed(2)}, snowGrain);
        float rSnowBlend = mix(rPowderEdge, rCompact, laneCompact);
        roughnessFactor = mix(rSnowBlend, rPolishedIce, iceMaskTr * (1.0 - shoulderPowder * 0.65));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float trDist = length(cameraPosition - vTrackWorldPos);
        float trFade = 1.0 - smoothstep(28.0, 140.0, trDist);
        if (trFade > 0.01) {
          float te = 0.14;
          float gC = ib_noise2(vTrackWorldPos.xz * 1.25);
          float gX = ib_noise2(vTrackWorldPos.xz * 1.25 + vec2(te, 0.0));
          float gZ = ib_noise2(vTrackWorldPos.xz * 1.25 + vec2(0.0, te));
          float trAmp = mix(0.20, 0.06, iceMaskTr) * trFade;
          vec3 trPertView = (viewMatrix * vec4((gC - gX) * trAmp, 0.0, (gC - gZ) * trAmp, 0.0)).xyz;
          normal = normalize(normal + trPertView);
        }`,
      );
  };
}
