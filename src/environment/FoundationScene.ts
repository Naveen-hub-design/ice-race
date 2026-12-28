import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { AtmosphereSystem } from '@/environment/AtmosphereSystem';
import { SnowSurfaceMaterial } from '@/materials/SnowSurfaceMaterial';
import { LightingRig } from '@/rendering/LightingRig';
import {
  buildFoundationTerrainGeometry,
  sampleFoundationHeight,
} from '@/terrain/TerrainGenerator';

/**
 * M1 Foundation Rendering Test Scene.
 *
 * Demonstrates:
 * - Atmospheric sunset/sunrise sky dome + baked PMREM environment lighting
 * - Directional sunlight & hemisphere ambient bounce with profile-scaled shadows
 * - Procedural custom GLSL snow/ice/rock terrain basin with Fresnel & SSS
 * - Subtle sculpted alpine basalt rocks & translucent glacial ice outcrops
 *   (PBR shadow casters) verifying shadow map quality & environment reflections
 * - Subtle drifting snow-dust particles capped by profile particle budget
 */
export class FoundationScene implements Disposable {
  public readonly scene: THREE.Scene;
  public readonly atmosphere: AtmosphereSystem;
  public readonly lighting: LightingRig;
  public readonly terrainMaterial: SnowSurfaceMaterial;

  private terrainMesh: THREE.Mesh<THREE.BufferGeometry, SnowSurfaceMaterial>;
  private readonly propsGroup: THREE.Group;
  private readonly shadowPadMesh: THREE.Mesh<THREE.CircleGeometry, THREE.ShadowMaterial>;
  private snowPoints: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private snowTexture: THREE.CanvasTexture | null = null;
  private snowVelocities: Float32Array | null = null;
  private currentTerrainSegments: number;
  private currentSnowCount = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
  ) {
    this.scene = new THREE.Scene();
    this.scene.name = 'IceboundFoundationScene';

    this.atmosphere = new AtmosphereSystem(this.scene, renderer, preset);
    this.lighting = new LightingRig(this.scene, preset, profile);

    this.terrainMaterial = new SnowSurfaceMaterial(preset, profile);
    this.terrainMaterial.applyAtmosphere(preset, this.atmosphere.sunDirection, profile);

    this.currentTerrainSegments = profile.terrain.segments;
    const terrainGeometry = buildFoundationTerrainGeometry(this.currentTerrainSegments);
    this.terrainMesh = new THREE.Mesh(terrainGeometry, this.terrainMaterial);
    this.terrainMesh.name = 'FoundationSnowTerrain';
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Subtle transparent shadow-receiver disc aligned to the test basin so
    // directional PCF shadows from rock/ice calibration outcrops visibly render
    // across the custom GLSL snow terrain in M1 before full CSM integration in M2.
    const padHeight = sampleFoundationHeight(0, 0).height + 0.06;
    const shadowPadGeo = new THREE.CircleGeometry(48, 48);
    shadowPadGeo.rotateX(-Math.PI / 2);
    const shadowPadMat = new THREE.ShadowMaterial({
      opacity: 0.34,
      color: new THREE.Color('#13243f'),
    });
    this.shadowPadMesh = new THREE.Mesh(shadowPadGeo, shadowPadMat);
    this.shadowPadMesh.position.set(0, padHeight, -8);
    this.shadowPadMesh.receiveShadow = true;
    this.shadowPadMesh.visible = profile.shadows.enabled;
    this.shadowPadMesh.name = 'FoundationShadowReceiver';
    this.scene.add(this.shadowPadMesh);

    this.propsGroup = new THREE.Group();
    this.propsGroup.name = 'CalibrationOutcrops';
    this.buildCalibrationOutcrops(preset);
    this.scene.add(this.propsGroup);

    this.rebuildSnowParticles(Math.min(profile.particles.maxSnowParticles, 900));
  }

  public applyAtmosphere(preset: AtmospherePreset, profile: GraphicsProfile): void {
    this.atmosphere.applyPreset(preset);
    this.lighting.applyAtmosphere(preset, profile);
    this.terrainMaterial.applyAtmosphere(preset, this.atmosphere.sunDirection, profile);
  }

  public setOutputMode(directOutput: boolean, exposure: number): void {
    this.atmosphere.setOutputMode(directOutput, exposure);
    this.terrainMaterial.setOutputMode(directOutput, exposure);
  }

  public applyProfile(profile: GraphicsProfile, preset: AtmospherePreset): void {
    this.lighting.applyProfile(profile, preset);
    this.terrainMaterial.applyProfile(profile, preset);
    this.shadowPadMesh.visible = profile.shadows.enabled;

    if (this.currentTerrainSegments !== profile.terrain.segments) {
      this.currentTerrainSegments = profile.terrain.segments;
      const nextGeometry = buildFoundationTerrainGeometry(this.currentTerrainSegments);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh.geometry = nextGeometry;
    }

    const targetSnowCount = Math.min(profile.particles.maxSnowParticles, 900);
    if (this.currentSnowCount !== targetSnowCount) {
      this.rebuildSnowParticles(targetSnowCount);
    }
  }

  public update(elapsedSeconds: number, deltaSeconds: number, cameraPosition: THREE.Vector3): void {
    this.atmosphere.update(elapsedSeconds, cameraPosition);
    this.terrainMaterial.update(elapsedSeconds);

    if (this.snowPoints && this.snowVelocities) {
      const positions = this.snowPoints.geometry.attributes['position'];
      if (positions) {
        const dt = Math.min(deltaSeconds, 0.05);
        for (let i = 0; i < positions.count; i++) {
          let x = positions.getX(i) + (this.snowVelocities[i * 3] ?? 0) * dt;
          let y = positions.getY(i) + (this.snowVelocities[i * 3 + 1] ?? -1.0) * dt;
          let z = positions.getZ(i) + (this.snowVelocities[i * 3 + 2] ?? 0) * dt;

          if (y < -2) y = 34;
          if (x > 65) x = -65;
          if (x < -65) x = 65;
          if (z > 65) z = -65;
          if (z < -65) z = 65;

          positions.setXYZ(i, x, y, z);
        }
        positions.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.atmosphere.dispose();
    this.lighting.dispose();
    this.terrainMesh.geometry.dispose();
    this.terrainMaterial.dispose();
    this.shadowPadMesh.geometry.dispose();
    this.shadowPadMesh.material.dispose();

    this.propsGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.scene.remove(this.propsGroup);

    if (this.snowPoints) {
      this.scene.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      this.snowPoints.material.dispose();
      this.snowPoints = null;
    }
    this.snowTexture?.dispose();
    this.snowTexture = null;
  }

  private buildCalibrationOutcrops(preset: AtmospherePreset): void {
    // Sculpted glacial monoliths & alpine granite rocks placed around the
    // frozen basin rim as lighting, reflection, and shadow-quality test anchors.
    const rockMat = new THREE.MeshStandardMaterial({
      name: 'AlpineGraniteTestMaterial',
      color: '#5a687c',
      roughness: 0.78,
      metalness: 0.06,
      flatShading: true,
    });

    const iceMat = new THREE.MeshPhysicalMaterial({
      name: 'GlacialIceTestMaterial',
      color: new THREE.Color(preset.iceTint).lerp(new THREE.Color('#d8f4ff'), 0.52),
      roughness: 0.12,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      ior: 1.31,
      reflectivity: 0.96,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
      flatShading: true,
    });

    const rockPlacements: ReadonlyArray<[number, number, number, number, number]> = [
      [-14, -4, 3.8, 2.2, 0.3],
      [-18, -11, 2.4, 1.5, 1.1],
      [18, 6, 3.1, 1.8, 2.0],
      [25, -14, 4.6, 2.7, 0.8],
      [-26, -24, 5.2, 3.1, 1.7],
      [4, 11, 1.9, 1.1, 2.4],
    ];

    for (const [x, z, scaleXZ, scaleY, rotY] of rockPlacements) {
      const geo = new THREE.DodecahedronGeometry(1.0, 1);
      const pos = geo.attributes['position'];
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          const j = 0.82 + 0.32 * Math.sin(vx * 3.1 + vz * 2.7 + rotY);
          pos.setXYZ(i, vx * scaleXZ * j, vy * scaleY * (vy > 0 ? 1.15 : 0.75), vz * scaleXZ * j);
        }
        geo.computeVertexNormals();
      }
      const groundY = sampleFoundationHeight(x, z).height;
      const mesh = new THREE.Mesh(geo, rockMat);
      mesh.position.set(x, groundY + scaleY * 0.18, z);
      mesh.rotation.y = rotY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.propsGroup.add(mesh);
    }

    const icePlacements: ReadonlyArray<[number, number, number, number, number]> = [
      [-8, -17, 1.9, 6.2, -0.22],
      [-5.2, -19, 1.3, 4.1, 0.18],
      [14, -22, 2.2, 7.1, 0.15],
      [17.5, -24, 1.4, 4.5, -0.25],
      [2, -31, 1.7, 5.0, 0.08],
    ];

    for (const [x, z, radius, height, tilt] of icePlacements) {
      const geo = new THREE.CylinderGeometry(radius * 0.14, radius, height, 7, 2);
      const pos = geo.attributes['position'];
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          const facet = 0.78 + 0.36 * Math.sin(vx * 2.1 + vy * 1.3 + x);
          const topTaper = vy > height * 0.25 ? 0.85 : 1.0;
          pos.setXYZ(i, vx * facet * topTaper, vy, vz * facet * topTaper);
        }
        geo.computeVertexNormals();
      }
      const groundY = sampleFoundationHeight(x, z).height;
      const mesh = new THREE.Mesh(geo, iceMat);
      mesh.position.set(x, groundY + height * 0.34, z);
      mesh.rotation.set(tilt * 0.65, x * 0.7, tilt);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.propsGroup.add(mesh);
    }

    // Subtle glowing arctic marker beacons flanking the foundation test pad
    // to verify HDR emissive bloom across profiles without inventing a full track.
    const beaconPoleMat = new THREE.MeshStandardMaterial({
      color: '#222b38',
      roughness: 0.55,
      metalness: 0.7,
    });
    const beaconLightMat = new THREE.MeshStandardMaterial({
      color: '#88e2ff',
      emissive: new THREE.Color('#38c8ff'),
      emissiveIntensity: 3.0,
      roughness: 0.2,
      metalness: 0.1,
    });

    const beaconCoords: ReadonlyArray<[number, number]> = [
      [-6.5, 4.5],
      [6.5, 4.5],
    ];

    for (const [bx, bz] of beaconCoords) {
      const baseY = sampleFoundationHeight(bx, bz).height;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 8), beaconPoleMat);
      pole.position.set(bx, baseY + 1.3, bz);
      pole.castShadow = true;
      this.propsGroup.add(pole);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.24), beaconLightMat);
      cap.position.set(bx, baseY + 2.7, bz);
      this.propsGroup.add(cap);
    }
  }

  private rebuildSnowParticles(count: number): void {
    if (this.snowPoints) {
      this.scene.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      this.snowPoints.material.dispose();
      this.snowPoints = null;
      this.snowVelocities = null;
    }

    this.currentSnowCount = count;
    if (count <= 0) return;

    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    // Deterministic LCG so tests and reloads are repeatable.
    let seed = 133742;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 130;
      positions[i * 3 + 1] = rand() * 34;
      positions[i * 3 + 2] = (rand() - 0.5) * 130 - 10;

      velocities[i * 3] = 2.6 + rand() * 2.2;
      velocities[i * 3 + 1] = -(0.9 + rand() * 1.1);
      velocities[i * 3 + 2] = (rand() - 0.5) * 1.2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    if (!this.snowTexture) {
      this.snowTexture = this.createSoftSnowTexture();
    }

    const material = new THREE.PointsMaterial({
      color: '#f0f7ff',
      map: this.snowTexture,
      size: 0.42,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      alphaTest: 0.02,
      sizeAttenuation: true,
    });

    this.snowPoints = new THREE.Points(geometry, material);
    this.snowPoints.name = 'DriftingSnowParticles';
    this.snowVelocities = velocities;
    this.scene.add(this.snowPoints);
  }

  private createSoftSnowTexture(): THREE.CanvasTexture {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.35, 'rgba(240, 248, 255, 0.75)');
      grad.addColorStop(0.75, 'rgba(220, 238, 255, 0.18)');
      grad.addColorStop(1.0, 'rgba(220, 238, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }
}
