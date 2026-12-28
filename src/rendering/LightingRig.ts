import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { sunDirectionFromAngles } from '@/utils/math';

/**
 * Manages directional sunlight, hemisphere bounce lighting, and exponential
 * atmospheric depth fog. Shadow frustum sizing scales with GraphicsProfile.
 *
 * Note: Full Cascaded Shadow Mapping (Three.js CSM) is planned for M2 when the
 * multi-kilometer alpine racing track is introduced.
 */
export class LightingRig implements Disposable {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunDirection = new THREE.Vector3();

  private readonly scene: THREE.Scene;
  private activeFog: THREE.FogExp2;
  private activeCascadeCount = 3;

  constructor(scene: THREE.Scene, preset: AtmospherePreset, profile: GraphicsProfile) {
    this.scene = scene;

    this.sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
    this.sunLight.name = 'DirectionalSunLight';
    this.sunLight.castShadow = profile.shadows.enabled;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.target.position.set(0, 0, -10);

    this.hemiLight = new THREE.HemisphereLight(
      preset.hemiSkyColor,
      preset.hemiGroundColor,
      preset.hemiIntensity,
    );
    this.hemiLight.name = 'HemisphereBounceLight';

    this.activeFog = new THREE.FogExp2(preset.fogColor, preset.fogDensity * profile.fogDensityScale);

    this.scene.add(this.sunLight, this.sunLight.target, this.hemiLight);
    this.scene.fog = this.activeFog;

    this.applyAtmosphere(preset, profile);
    this.applyProfile(profile, preset);
  }

  public getConfiguredCascadeCount(): number {
    return this.activeCascadeCount;
  }

  public applyAtmosphere(preset: AtmospherePreset, profile: GraphicsProfile): void {
    const [dx, dy, dz] = sunDirectionFromAngles(preset.sunElevationDeg, preset.sunAzimuthDeg);
    this.sunDirection.set(dx, dy, dz).normalize();

    this.sunLight.position.copy(this.sunDirection).multiplyScalar(170).add(this.sunLight.target.position);
    this.sunLight.color.set(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;

    this.hemiLight.color.set(preset.hemiSkyColor);
    this.hemiLight.groundColor.set(preset.hemiGroundColor);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.activeFog.color.set(preset.fogColor);
    this.activeFog.density = preset.fogDensity * profile.fogDensityScale;
    this.scene.fog = this.activeFog;
  }

  public applyProfile(profile: GraphicsProfile, preset: AtmospherePreset): void {
    this.activeCascadeCount = profile.shadows.cascadeCount;
    this.sunLight.castShadow = profile.shadows.enabled;

    const mapSize = profile.shadows.mapSize;
    if (
      this.sunLight.shadow.mapSize.x !== mapSize ||
      this.sunLight.shadow.mapSize.y !== mapSize
    ) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    const halfExtent = Math.min(95, profile.shadows.shadowDistance * 0.45);
    const cam = this.sunLight.shadow.camera;
    cam.left = -halfExtent;
    cam.right = halfExtent;
    cam.top = halfExtent;
    cam.bottom = -halfExtent;
    cam.updateProjectionMatrix();

    this.sunLight.shadow.bias = profile.shadows.bias;
    this.sunLight.shadow.normalBias = profile.shadows.normalBias;

    this.activeFog.density = preset.fogDensity * profile.fogDensityScale;
  }

  public dispose(): void {
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
    this.scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
    this.sunLight.dispose();
    this.hemiLight.dispose();
  }
}
