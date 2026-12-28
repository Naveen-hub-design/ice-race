import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { Disposable } from '@/core/Disposable';
import skyFrag from '@/rendering/shaders/sky.frag.glsl?raw';
import skyVert from '@/rendering/shaders/sky.vert.glsl?raw';
import { sunDirectionFromAngles } from '@/utils/math';

/**
 * Procedural atmospheric sky dome with HDR sun disc, Mie scattering glow,
 * wispy cirrus clouds, and PMREM environment-map baking for PBR materials.
 */
export class AtmosphereSystem implements Disposable {
  public readonly skyMesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  public readonly sunDirection = new THREE.Vector3();

  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly envScene: THREE.Scene;
  private readonly envSkyMesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly colorA = new THREE.Color();
  private readonly colorB = new THREE.Color();
  private readonly hazeColor = new THREE.Color('#c8d6e6');
  private readonly dirA = new THREE.Vector3();
  private readonly dirB = new THREE.Vector3();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, preset: AtmospherePreset) {
    this.scene = scene;
    this.renderer = renderer;

    const skyGeometry = new THREE.SphereGeometry(2600, 48, 32);
    const skyMaterial = new THREE.ShaderMaterial({
      name: 'IceboundAtmosphereSkyMaterial',
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      uniforms: {
        uSunDirection: { value: new THREE.Vector3(-0.5, 0.2, -0.8) },
        uSunColor: { value: new THREE.Color(preset.sunColor) },
        uZenithColor: { value: new THREE.Color(preset.skyZenithColor) },
        uMidColor: { value: new THREE.Color(preset.skyMidColor) },
        uHorizonColor: { value: new THREE.Color(preset.skyHorizonColor) },
        uHorizonGlowColor: { value: new THREE.Color(preset.horizonGlowColor) },
        uGroundBounceColor: { value: new THREE.Color(preset.groundBounceColor) },
        uCloudTint: { value: new THREE.Color(preset.cloudTint) },
        uCloudOpacity: { value: preset.cloudOpacity },
        uTime: { value: 0 },
        uDirectOutput: { value: 0 },
        uExposure: { value: 1.0 },
      },
      vertexShader: skyVert,
      fragmentShader: skyFrag,
    });

    this.skyMesh = new THREE.Mesh(skyGeometry, skyMaterial);
    this.skyMesh.name = 'AtmosphereSkyDome';
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -1000;
    this.scene.add(this.skyMesh);

    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(skyGeometry.clone(), skyMaterial.clone());
    this.envScene.add(this.envSkyMesh);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.applyPreset(preset);
  }

  public applyPreset(preset: AtmospherePreset): void {
    const [dx, dy, dz] = sunDirectionFromAngles(preset.sunElevationDeg, preset.sunAzimuthDeg);
    this.sunDirection.set(dx, dy, dz).normalize();

    this.syncUniforms(this.skyMesh.material.uniforms, preset);
    this.syncUniforms(this.envSkyMesh.material.uniforms, preset);

    this.scene.background = new THREE.Color(preset.fogColor);
    this.bakeEnvironmentMap();
  }

  /**
   * Smoothly interpolates sky, sun vector, cloud tint, and haze between two
   * AtmospherePresets while throttling expensive PMREM rebaking.
   */
  public applyBlendedPreset(
    from: AtmospherePreset,
    to: AtmospherePreset,
    t: number,
    hazeBlend = 0,
    rebakeEnv = false,
  ): void {
    const k = Math.max(0, Math.min(1, t));
    const [ax, ay, az] = sunDirectionFromAngles(from.sunElevationDeg, from.sunAzimuthDeg);
    const [bx, by, bz] = sunDirectionFromAngles(to.sunElevationDeg, to.sunAzimuthDeg);
    this.dirA.set(ax, ay, az).normalize();
    this.dirB.set(bx, by, bz).normalize();
    this.sunDirection.lerpVectors(this.dirA, this.dirB, k).normalize();

    const sync = (u: Record<string, THREE.IUniform<unknown>>) => {
      (u['uSunDirection']?.value as THREE.Vector3 | undefined)?.copy(this.sunDirection);
      this.lerpUniformColor(u, 'uSunColor', from.sunColor, to.sunColor, k, 0);
      this.lerpUniformColor(u, 'uZenithColor', from.skyZenithColor, to.skyZenithColor, k, hazeBlend * 0.65);
      this.lerpUniformColor(u, 'uMidColor', from.skyMidColor, to.skyMidColor, k, hazeBlend * 0.72);
      this.lerpUniformColor(u, 'uHorizonColor', from.skyHorizonColor, to.skyHorizonColor, k, hazeBlend * 0.8);
      this.lerpUniformColor(u, 'uHorizonGlowColor', from.horizonGlowColor, to.horizonGlowColor, k, hazeBlend * 0.45);
      this.lerpUniformColor(u, 'uGroundBounceColor', from.groundBounceColor, to.groundBounceColor, k, hazeBlend * 0.35);
      this.lerpUniformColor(u, 'uCloudTint', from.cloudTint, to.cloudTint, k, hazeBlend * 0.5);
      if (u['uCloudOpacity']) {
        u['uCloudOpacity'].value = Math.min(0.95, from.cloudOpacity + (to.cloudOpacity - from.cloudOpacity) * k + hazeBlend * 0.35);
      }
    };

    sync(this.skyMesh.material.uniforms);
    sync(this.envSkyMesh.material.uniforms);

    this.colorA.set(from.fogColor).lerp(this.colorB.set(to.fogColor), k);
    if (hazeBlend > 0.001) {
      this.colorA.lerp(this.hazeColor, hazeBlend * 0.42);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.colorA);
    } else {
      this.scene.background = this.colorA.clone();
    }

    if (rebakeEnv) {
      this.bakeEnvironmentMap();
    }
  }

  private lerpUniformColor(
    u: Record<string, THREE.IUniform<unknown>>,
    key: string,
    hexA: string,
    hexB: string,
    t: number,
    haze: number,
  ): void {
    const target = u[key]?.value as THREE.Color | undefined;
    if (!target) return;
    target.copy(this.colorA.set(hexA)).lerp(this.colorB.set(hexB), t);
    if (haze > 0.001) target.lerp(this.hazeColor, Math.min(0.85, haze));
  }

  public setOutputMode(directOutput: boolean, exposure: number): void {
    const uniforms = this.skyMesh.material.uniforms;
    if (uniforms['uDirectOutput']) uniforms['uDirectOutput'].value = directOutput ? 1 : 0;
    if (uniforms['uExposure']) uniforms['uExposure'].value = exposure;
  }

  public update(elapsedSeconds: number, cameraPosition: THREE.Vector3): void {
    this.skyMesh.position.copy(cameraPosition);
    const timeUniform = this.skyMesh.material.uniforms['uTime'];
    if (timeUniform) timeUniform.value = elapsedSeconds;
  }

  public dispose(): void {
    this.scene.remove(this.skyMesh);
    this.scene.environment = null;
    this.skyMesh.geometry.dispose();
    this.skyMesh.material.dispose();
    this.envSkyMesh.geometry.dispose();
    this.envSkyMesh.material.dispose();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.pmremGenerator.dispose();
  }

  private bakeEnvironmentMap(): void {
    const previousTarget = this.envRenderTarget;
    this.envRenderTarget = this.pmremGenerator.fromScene(this.envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    previousTarget?.dispose();
  }

  private syncUniforms(
    uniforms: Record<string, THREE.IUniform<unknown>>,
    preset: AtmospherePreset,
  ): void {
    (uniforms['uSunDirection']?.value as THREE.Vector3 | undefined)?.copy(this.sunDirection);
    (uniforms['uSunColor']?.value as THREE.Color | undefined)?.set(preset.sunColor);
    (uniforms['uZenithColor']?.value as THREE.Color | undefined)?.set(preset.skyZenithColor);
    (uniforms['uMidColor']?.value as THREE.Color | undefined)?.set(preset.skyMidColor);
    (uniforms['uHorizonColor']?.value as THREE.Color | undefined)?.set(preset.skyHorizonColor);
    (uniforms['uHorizonGlowColor']?.value as THREE.Color | undefined)?.set(preset.horizonGlowColor);
    (uniforms['uGroundBounceColor']?.value as THREE.Color | undefined)?.set(preset.groundBounceColor);
    (uniforms['uCloudTint']?.value as THREE.Color | undefined)?.set(preset.cloudTint);
    if (uniforms['uCloudOpacity']) uniforms['uCloudOpacity'].value = preset.cloudOpacity;
  }
}
