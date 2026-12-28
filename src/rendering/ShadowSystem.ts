import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { sunDirectionFromAngles } from '@/utils/math';

export interface ShadowSystemStatus {
  csmActive: boolean;
  cascadeCount: number;
  mapSize: number;
  maxFar: number;
  mode: 'practical' | 'none';
  fadeEnabled: boolean;
}

/**
 * Manages Cascaded Shadow Mapping (Three.js CSM) with practical split
 * distribution, texel-snapped stable projection, and smooth cascade fade.
 * Falls back to a single non-shadow-casting DirectionalLight on LOW profile.
 */
export class ShadowSystem implements Disposable {
  public readonly sunDirection = new THREE.Vector3();
  public readonly hemiLight: THREE.HemisphereLight;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private csm: CSM | null = null;
  private fallbackDirLight: THREE.DirectionalLight | null = null;
  private activeFog: THREE.FogExp2;
  private activeProfile: GraphicsProfile;
  private readonly colorA = new THREE.Color();
  private readonly colorB = new THREE.Color();
  private readonly colorC = new THREE.Color();
  private readonly hazeTint = new THREE.Color('#c8d6e6');

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
  ) {
    this.scene = scene;
    this.camera = camera;
    this.activeProfile = profile;

    this.hemiLight = new THREE.HemisphereLight(
      preset.hemiSkyColor,
      preset.hemiGroundColor,
      preset.hemiIntensity,
    );
    this.hemiLight.name = 'AlpineHemisphereLight';
    this.scene.add(this.hemiLight);

    this.activeFog = new THREE.FogExp2(preset.fogColor, preset.fogDensity * profile.fogDensityScale);
    this.scene.fog = this.activeFog;

    this.updateSunVector(preset);
    this.rebuildLights(profile, preset);
  }

  public getStatus(): ShadowSystemStatus {
    if (this.csm) {
      return {
        csmActive: true,
        cascadeCount: this.csm.cascades,
        mapSize: this.csm.shadowMapSize,
        maxFar: this.csm.maxFar,
        mode: 'practical',
        fadeEnabled: this.csm.fade,
      };
    }
    return {
      csmActive: false,
      cascadeCount: 0,
      mapSize: 0,
      maxFar: 0,
      mode: 'none',
      fadeEnabled: false,
    };
  }

  /**
   * Registers a MeshStandardMaterial or MeshPhysicalMaterial to sample active CSM cascades.
   * Must be called before adding custom `onBeforeCompile` hooks that chain onto CSM.
   */
  public setupMaterial(material: THREE.MeshStandardMaterial): void {
    if (this.csm) {
      this.csm.setupMaterial(material);
    }
  }

  public applyAtmosphere(preset: AtmospherePreset, profile: GraphicsProfile): void {
    this.activeProfile = profile;
    this.updateSunVector(preset);

    this.hemiLight.color.set(preset.hemiSkyColor);
    this.hemiLight.groundColor.set(preset.hemiGroundColor);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.activeFog.color.set(preset.fogColor);
    this.activeFog.density = preset.fogDensity * profile.fogDensityScale;
    this.scene.fog = this.activeFog;

    if (this.csm) {
      // CSM lightDirection points FROM the sun TOWARD the scene.
      this.csm.lightDirection.copy(this.sunDirection).negate().normalize();
      for (const light of this.csm.lights) {
        light.color.set(preset.sunColor);
        light.intensity = preset.sunIntensity;
      }
    }

    if (this.fallbackDirLight) {
      this.fallbackDirLight.position.copy(this.sunDirection).multiplyScalar(320);
      this.fallbackDirLight.color.set(preset.sunColor);
      this.fallbackDirLight.intensity = preset.sunIntensity;
    }
  }

  public applyWeatherAndBlend(
    from: AtmospherePreset,
    to: AtmospherePreset,
    t: number,
    profile: GraphicsProfile,
    fogScale: number,
    sunScale: number,
    hemiScale: number,
    hazeBlend: number,
  ): void {
    this.activeProfile = profile;
    const k = Math.max(0, Math.min(1, t));
    const elev = from.sunElevationDeg + (to.sunElevationDeg - from.sunElevationDeg) * k;
    const azim = from.sunAzimuthDeg + (to.sunAzimuthDeg - from.sunAzimuthDeg) * k;
    const [dx, dy, dz] = sunDirectionFromAngles(elev, azim);
    this.sunDirection.set(dx, dy, dz).normalize();

    this.colorA.set(from.hemiSkyColor).lerp(this.colorB.set(to.hemiSkyColor), k);
    this.colorC.set(from.hemiGroundColor).lerp(this.colorB.set(to.hemiGroundColor), k);
    this.hemiLight.color.copy(this.colorA);
    this.hemiLight.groundColor.copy(this.colorC);
    this.hemiLight.intensity = (from.hemiIntensity + (to.hemiIntensity - from.hemiIntensity) * k) * hemiScale;

    this.colorA.set(from.fogColor).lerp(this.colorB.set(to.fogColor), k);
    if (hazeBlend > 0.001) {
      this.colorA.lerp(this.hazeTint, Math.min(0.7, hazeBlend * 0.48));
    }
    this.activeFog.color.copy(this.colorA);
    const baseDensity = from.fogDensity + (to.fogDensity - from.fogDensity) * k;
    this.activeFog.density = baseDensity * profile.fogDensityScale * fogScale;
    this.scene.fog = this.activeFog;

    this.colorA.set(from.sunColor).lerp(this.colorB.set(to.sunColor), k);
    const sunInt = (from.sunIntensity + (to.sunIntensity - from.sunIntensity) * k) * sunScale;
    if (this.csm) {
      this.csm.lightDirection.copy(this.sunDirection).negate().normalize();
      for (const light of this.csm.lights) {
        light.color.copy(this.colorA);
        light.intensity = sunInt;
      }
    }
    if (this.fallbackDirLight) {
      this.fallbackDirLight.position.copy(this.sunDirection).multiplyScalar(320);
      this.fallbackDirLight.color.copy(this.colorA);
      this.fallbackDirLight.intensity = sunInt;
    }
  }

  public applyProfile(
    profile: GraphicsProfile,
    preset: AtmospherePreset,
    materialsToRebind: ReadonlyArray<THREE.MeshStandardMaterial>,
  ): boolean {
    const prevShadows = this.activeProfile.shadows;
    this.activeProfile = profile;
    this.activeFog.density = preset.fogDensity * profile.fogDensityScale;

    const needsRebuild =
      prevShadows.enabled !== profile.shadows.enabled ||
      prevShadows.cascadeCount !== profile.shadows.cascadeCount ||
      prevShadows.mapSize !== profile.shadows.mapSize ||
      prevShadows.shadowDistance !== profile.shadows.shadowDistance;

    if (needsRebuild) {
      // Preserve any existing custom onBeforeCompile callbacks on materials when rebinding CSM.
      this.rebuildLights(profile, preset);
      if (this.csm) {
        for (const mat of materialsToRebind) {
          this.csm.setupMaterial(mat);
          mat.needsUpdate = true;
        }
      }
      return true;
    }

    this.applyAtmosphere(preset, profile);
    return false;
  }

  public updateFrustums(): void {
    this.csm?.updateFrustums();
  }

  public update(): void {
    this.csm?.update();
  }

  public dispose(): void {
    this.destroyLights();
    this.scene.remove(this.hemiLight);
    this.hemiLight.dispose();
  }

  private updateSunVector(preset: AtmospherePreset): void {
    const [dx, dy, dz] = sunDirectionFromAngles(preset.sunElevationDeg, preset.sunAzimuthDeg);
    this.sunDirection.set(dx, dy, dz).normalize();
  }

  private rebuildLights(profile: GraphicsProfile, preset: AtmospherePreset): void {
    this.destroyLights();

    if (profile.shadows.enabled) {
      const csm = new CSM({
        maxFar: profile.shadows.shadowDistance,
        cascades: Math.max(2, Math.min(4, profile.shadows.cascadeCount)),
        mode: 'practical',
        parent: this.scene,
        shadowMapSize: profile.shadows.mapSize,
        lightDirection: this.sunDirection.clone().negate().normalize(),
        lightIntensity: preset.sunIntensity,
        lightNear: 1,
        lightFar: 1300,
        lightMargin: 140,
        shadowBias: profile.shadows.bias,
        camera: this.camera,
      });
      csm.fade = true;

      for (const light of csm.lights) {
        light.color.set(preset.sunColor);
        light.shadow.normalBias = profile.shadows.normalBias;
      }

      this.csm = csm;
    } else {
      const dir = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
      dir.name = 'FallbackDirectionalSunLight';
      dir.castShadow = false;
      dir.position.copy(this.sunDirection).multiplyScalar(320);
      this.scene.add(dir);
      this.fallbackDirLight = dir;
    }
  }

  private destroyLights(): void {
    if (this.csm) {
      for (const light of this.csm.lights) {
        light.shadow.map?.dispose();
        light.dispose();
      }
      this.csm.remove();
      this.csm.dispose();
      this.csm = null;
    }
    if (this.fallbackDirLight) {
      this.scene.remove(this.fallbackDirLight);
      this.fallbackDirLight.dispose();
      this.fallbackDirLight = null;
    }
  }
}
