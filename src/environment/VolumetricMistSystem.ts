import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG, type AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { GLSL_NOISE_CORE } from '@/rendering/shaders/iceboundNoise.glsl';

export interface VolumetricMistStatus {
  lakeMistLayers: number;
  glacierFogActive: boolean;
  totalSheets: number;
}

const MistSheetShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldPos;

    void main() {
      vUv = uv;
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform vec3 uMistColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDirection;
    uniform float uOpacity;
    uniform float uTime;
    uniform float uSeedOffset;

    varying vec2 vUv;
    varying vec3 vWorldPos;

    ${GLSL_NOISE_CORE}

    void main() {
      float camDist = length(vWorldPos - cameraPosition);
      if (camDist > 760.0) discard;

      // Soft elliptical fade preventing hard sheet edges.
      vec2 centered = (vUv - 0.5) * 2.0;
      float rad = length(centered);
      float radialMask = 1.0 - smoothstep(0.32, 0.98, rad);
      if (radialMask <= 0.002) discard;

      // Wind-advected layered noise wisps (3 octaves total for low overdraw ALU cost).
      vec2 windUv = vUv * 3.4 + vec2(uTime * 0.022 + uSeedOffset, -uTime * 0.009 + uSeedOffset * 0.6);
      float n1 = ib_fbm(windUv, 2);
      float n2 = ib_noise2(windUv * 1.9 - vec2(uTime * 0.012, uTime * 0.016));
      float wisp = smoothstep(0.36, 0.82, n1 * 0.68 + n2 * 0.44);

      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      float sunAlign = clamp(dot(viewDir, normalize(uSunDirection)), 0.0, 1.0);
      vec3 litMist = mix(uMistColor, uSunColor * 1.15, pow(sunAlign, 4.0) * 0.55);

      float nearFade = smoothstep(10.0, 38.0, camDist);

      float alpha = radialMask * wisp * uOpacity * nearFade;
      if (alpha <= 0.002) discard;

      gl_FragColor = vec4(litMist, clamp(alpha, 0.0, 0.62));
    }
  `,
};

/**
 * Scalable low-lying frozen lake mist sheets & localized glacier fog plumes.
 *
 * Technical honesty: Uses wind-advected FBM horizontal mist layers with
 * forward sunlight scattering (not voxel ray-marched volumetric fog).
 */
export class VolumetricMistSystem implements Disposable {
  public readonly group = new THREE.Group();
  private readonly meshes: Array<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>> = [];
  private lakeMistLayers = 0;
  private glacierFogActive = false;
  private activePreset: AtmospherePreset;
  private activeSunDir = new THREE.Vector3(-0.5, 0.2, -0.8);
  private weatherOpacityScale = 1.0;
  private baseOpacities: number[] = [];

  constructor(
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    glacierAnchors: ReadonlyArray<{ x: number; y: number; z: number }>,
  ) {
    this.group.name = 'AlpineVolumetricMistSystem';
    this.activePreset = preset;
    this.activeSunDir.copy(sunDirection).normalize();
    this.rebuild(profile, glacierAnchors);
  }

  public getStatus(): VolumetricMistStatus {
    return {
      lakeMistLayers: this.lakeMistLayers,
      glacierFogActive: this.glacierFogActive,
      totalSheets: this.meshes.length,
    };
  }

  public rebuild(
    profile: GraphicsProfile,
    glacierAnchors: ReadonlyArray<{ x: number; y: number; z: number }>,
  ): void {
    this.clear();
    this.lakeMistLayers = profile.atmosphere.lakeMistLayers;
    this.glacierFogActive = profile.atmosphere.glacierFogEnabled;

    const cfg = ALPINE_WORLD_CONFIG;

    // 1. Low-lying translucent mist ribbons hugging the frozen lake basin.
    for (let i = 0; i < this.lakeMistLayers; i++) {
      const geo = new THREE.PlaneGeometry(cfg.lakeRadiusX * (2.15 + i * 0.14), cfg.lakeRadiusZ * (2.05 + i * 0.16), 1, 1);
      geo.rotateX(-Math.PI / 2);

      const baseOp = 0.11 - i * 0.022;
      const mat = this.createMistMaterial(baseOp * this.weatherOpacityScale, i * 3.7);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        cfg.lakeCenterX + (i - 1) * 14,
        cfg.lakeLevel + 1.3 + i * 1.9,
        cfg.lakeCenterZ + (i % 2 === 0 ? -6 : 8),
      );
      mesh.renderOrder = 5;
      mesh.name = `LakeMistLayer_${i}`;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.baseOpacities.push(baseOp);
    }

    // 2. Localized cold fog plumes drifting around shoreline glacier clusters.
    if (this.glacierFogActive) {
      const stride = Math.max(1, Math.floor(glacierAnchors.length / 6));
      let added = 0;
      for (let i = 0; i < glacierAnchors.length && added < 6; i += stride) {
        const a = glacierAnchors[i]!;
        const geo = new THREE.PlaneGeometry(46, 42, 1, 1);
        geo.rotateX(-Math.PI / 2);
        const baseOp = 0.10;
        const mat = this.createMistMaterial(baseOp * this.weatherOpacityScale, 12.4 + added * 4.9);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(a.x, a.y + 1.8 + (added % 2) * 1.2, a.z);
        mesh.renderOrder = 6;
        mesh.name = `GlacierFogPlume_${added}`;
        this.group.add(mesh);
        this.meshes.push(mesh);
        this.baseOpacities.push(baseOp);
        added++;
      }
    }
  }

  public applyAtmosphere(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    this.activePreset = preset;
    this.activeSunDir.copy(sunDirection).normalize();
    for (const mesh of this.meshes) {
      const u = mesh.material.uniforms;
      (u['uMistColor']?.value as THREE.Color | undefined)?.set(preset.mistTint);
      (u['uSunColor']?.value as THREE.Color | undefined)?.set(preset.sunScatterColor);
      (u['uSunDirection']?.value as THREE.Vector3 | undefined)?.copy(this.activeSunDir);
    }
  }

  public setWeatherOpacityScale(scale: number): void {
    this.weatherOpacityScale = Math.max(0.25, Math.min(2.6, Number.isFinite(scale) ? scale : 1.0));
    for (let i = 0; i < this.meshes.length; i++) {
      const u = this.meshes[i]!.material.uniforms;
      if (u['uOpacity']) {
        u['uOpacity'].value = Math.min(0.46, (this.baseOpacities[i] ?? 0.1) * this.weatherOpacityScale);
      }
    }
  }

  public update(elapsedSeconds: number): void {
    for (const mesh of this.meshes) {
      const u = mesh.material.uniforms;
      if (u['uTime']) u['uTime'].value = elapsedSeconds;
    }
  }

  public dispose(): void {
    this.clear();
  }

  private createMistMaterial(opacity: number, seedOffset: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'IceboundMistShader',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uMistColor: { value: new THREE.Color(this.activePreset.mistTint) },
        uSunColor: { value: new THREE.Color(this.activePreset.sunScatterColor) },
        uSunDirection: { value: this.activeSunDir.clone() },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
        uSeedOffset: { value: seedOffset },
      },
      vertexShader: MistSheetShader.vertexShader,
      fragmentShader: MistSheetShader.fragmentShader,
    });
  }

  private clear(): void {
    for (const mesh of this.meshes) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.length = 0;
    this.baseOpacities.length = 0;
  }
}
