import * as THREE from 'three';
import { FOUNDATION_TERRAIN_CONFIG, type AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import snowTerrainFrag from '@/rendering/shaders/snowTerrain.frag.glsl?raw';
import snowTerrainVert from '@/rendering/shaders/snowTerrain.vert.glsl?raw';

export interface SnowSurfaceUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSunDirection: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunIntensity: THREE.IUniform<number>;
  uSkyColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uGroundBounceColor: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uIceTint: THREE.IUniform<THREE.Color>;
  uSssColor: THREE.IUniform<THREE.Color>;
  uLakeLevel: THREE.IUniform<number>;
  uLakeCenter: THREE.IUniform<THREE.Vector2>;
  uLakeRadii: THREE.IUniform<THREE.Vector2>;
  uTime: THREE.IUniform<number>;
  uDetailOctaves: THREE.IUniform<number>;
  uParallaxSteps: THREE.IUniform<number>;
  uEnableSparkle: THREE.IUniform<number>;
  uEnableSSS: THREE.IUniform<number>;
  uEnableIceCracks: THREE.IUniform<number>;
  uDirectOutput: THREE.IUniform<number>;
  uExposure: THREE.IUniform<number>;
}

/**
 * Custom GLSL procedural snow/ice/rock terrain material tuned for linear HDR
 * rendering with EffectComposer + OutputPass.
 */
export class SnowSurfaceMaterial extends THREE.ShaderMaterial {
  public readonly snowUniforms: SnowSurfaceUniforms;

  constructor(preset: AtmospherePreset, profile: GraphicsProfile) {
    const uniforms: SnowSurfaceUniforms = {
      uSunDirection: { value: new THREE.Vector3(-0.5, 0.25, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(preset.sunColor) },
      uSunIntensity: { value: preset.sunIntensity },
      uSkyColor: { value: new THREE.Color(preset.skyMidColor) },
      uHorizonColor: { value: new THREE.Color(preset.skyHorizonColor) },
      uGroundBounceColor: { value: new THREE.Color(preset.groundBounceColor) },
      uFogColor: { value: new THREE.Color(preset.fogColor) },
      uFogDensity: { value: preset.fogDensity * profile.fogDensityScale },
      uIceTint: { value: new THREE.Color(preset.iceTint) },
      uSssColor: { value: new THREE.Color(preset.sssColor) },
      uLakeLevel: { value: FOUNDATION_TERRAIN_CONFIG.lakeLevel },
      uLakeCenter: {
        value: new THREE.Vector2(
          FOUNDATION_TERRAIN_CONFIG.lakeCenterX,
          FOUNDATION_TERRAIN_CONFIG.lakeCenterZ,
        ),
      },
      uLakeRadii: {
        value: new THREE.Vector2(
          FOUNDATION_TERRAIN_CONFIG.lakeRadiusX,
          FOUNDATION_TERRAIN_CONFIG.lakeRadiusZ,
        ),
      },
      uTime: { value: 0 },
      uDetailOctaves: { value: profile.terrain.detailOctaves },
      uParallaxSteps: { value: profile.terrain.parallaxSteps },
      uEnableSparkle: { value: profile.terrain.enableSparkle ? 1 : 0 },
      uEnableSSS: { value: profile.terrain.enableSubsurfaceScattering ? 1 : 0 },
      uEnableIceCracks: { value: profile.terrain.enableIceCracks ? 1 : 0 },
      uDirectOutput: { value: profile.postProcessing.enabled ? 0 : 1 },
      uExposure: { value: profile.postProcessing.exposure + preset.exposureOffset },
    };

    super({
      name: 'IceboundSnowSurfaceMaterial',
      uniforms,
      vertexShader: snowTerrainVert,
      fragmentShader: snowTerrainFrag,
      toneMapped: false,
      fog: false,
    });

    this.snowUniforms = uniforms;
  }

  public applyAtmosphere(
    preset: AtmospherePreset,
    sunDirection: THREE.Vector3,
    profile: GraphicsProfile,
  ): void {
    this.snowUniforms.uSunDirection.value.copy(sunDirection).normalize();
    this.snowUniforms.uSunColor.value.set(preset.sunColor);
    this.snowUniforms.uSunIntensity.value = preset.sunIntensity;
    this.snowUniforms.uSkyColor.value.set(preset.skyMidColor);
    this.snowUniforms.uHorizonColor.value.set(preset.skyHorizonColor);
    this.snowUniforms.uGroundBounceColor.value.set(preset.groundBounceColor);
    this.snowUniforms.uFogColor.value.set(preset.fogColor);
    this.snowUniforms.uFogDensity.value = preset.fogDensity * profile.fogDensityScale;
    this.snowUniforms.uIceTint.value.set(preset.iceTint);
    this.snowUniforms.uSssColor.value.set(preset.sssColor);
  }

  public applyProfile(profile: GraphicsProfile, preset: AtmospherePreset): void {
    this.snowUniforms.uDetailOctaves.value = profile.terrain.detailOctaves;
    this.snowUniforms.uParallaxSteps.value = profile.terrain.parallaxSteps;
    this.snowUniforms.uEnableSparkle.value = profile.terrain.enableSparkle ? 1 : 0;
    this.snowUniforms.uEnableSSS.value = profile.terrain.enableSubsurfaceScattering ? 1 : 0;
    this.snowUniforms.uEnableIceCracks.value = profile.terrain.enableIceCracks ? 1 : 0;
    this.snowUniforms.uFogDensity.value = preset.fogDensity * profile.fogDensityScale;
    this.snowUniforms.uDirectOutput.value = profile.postProcessing.enabled ? 0 : 1;
    this.snowUniforms.uExposure.value = profile.postProcessing.exposure + preset.exposureOffset;
  }

  public setOutputMode(directOutput: boolean, exposure: number): void {
    this.snowUniforms.uDirectOutput.value = directOutput ? 1 : 0;
    this.snowUniforms.uExposure.value = exposure;
  }

  public update(elapsedSeconds: number): void {
    this.snowUniforms.uTime.value = elapsedSeconds;
  }
}
