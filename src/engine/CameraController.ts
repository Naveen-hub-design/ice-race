import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import type { Disposable } from '@/core/Disposable';

export type CameraPresetId =
  | 'hero-valley'
  | 'frozen-lake'
  | 'track-ridge'
  | 'start-gate'
  | 'aerial-overview'
  | 'mat-powder'
  | 'mat-track'
  | 'mat-ice'
  | 'mat-glacier'
  | 'mat-granite';

export type DriveCameraMode = 'chase-near' | 'chase-far' | 'hood' | 'orbit';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  group: 'scene' | 'material';
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'hero-valley',
    label: 'Valley',
    group: 'scene',
    position: [-152, 46, 178],
    target: [24, 14, -36],
  },
  {
    id: 'frozen-lake',
    label: 'Lake',
    group: 'scene',
    position: [148, 12.5, 42],
    target: [-22, 16, -98],
  },
  {
    id: 'track-ridge',
    label: 'Ridge',
    group: 'scene',
    position: [-268, 38, -28],
    target: [32, 8, -42],
  },
  {
    id: 'start-gate',
    label: 'Start',
    group: 'scene',
    position: [-122, 11.2, 130],
    target: [-10, 6, 86],
  },
  {
    id: 'aerial-overview',
    label: 'Aerial',
    group: 'scene',
    position: [-25, 210, 295],
    target: [-35, 8, -32],
  },
  // M3 Material Showcase close-up viewpoints
  {
    id: 'mat-powder',
    label: 'Snow',
    group: 'material',
    position: [-148, 15.5, 62],
    target: [-198, 11.5, 22],
  },
  {
    id: 'mat-track',
    label: 'Track',
    group: 'material',
    position: [-68, 9.2, 116],
    target: [-24, 4.8, 96],
  },
  {
    id: 'mat-ice',
    label: 'Ice',
    group: 'material',
    position: [56, 5.2, 8],
    target: [12, 0.2, -52],
  },
  {
    id: 'mat-glacier',
    label: 'Glacier',
    group: 'material',
    position: [0, 8, 0],
    target: [0, 4, 0],
  },
  {
    id: 'mat-granite',
    label: 'Rock',
    group: 'material',
    position: [0, 8, 0],
    target: [0, 3, 0],
  },
] as const;

const DRIVE_MODE_ORDER: readonly DriveCameraMode[] = [
  'chase-near',
  'chase-far',
  'hood',
  'orbit',
];

/**
 * Unified camera controller supporting both M1–M4 showcase OrbitControls presets
 * and M5 smooth speed-adaptive third-person racing follow cameras with terrain
 * collision avoidance.
 */
export class CameraController implements Disposable {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  private activePresetId: CameraPresetId = 'hero-valley';
  private driveMode: DriveCameraMode = 'chase-near';

  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly fwdScratch = new THREE.Vector3();
  private readonly rightScratch = new THREE.Vector3();
  private followInitialized = false;
  private impactShake = 0;
  private shakeClock = 0;
  private showcaseMode: 'none' | 'menu' | 'garage' = 'none';
  private menuOrbitAngle = 0.62;

  constructor(aspect: number, domElement: HTMLElement) {
    const cfg = ENGINE_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(cfg.fov, Math.max(0.1, aspect), cfg.near, cfg.far);
    this.camera.position.set(
      cfg.initialPosition[0],
      cfg.initialPosition[1],
      cfg.initialPosition[2],
    );

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = cfg.dampingFactor;
    this.controls.target.set(cfg.initialTarget[0], cfg.initialTarget[1], cfg.initialTarget[2]);
    this.controls.minDistance = cfg.minDistance;
    this.controls.maxDistance = cfg.maxDistance;
    this.controls.minPolarAngle = cfg.minPolarAngle;
    this.controls.maxPolarAngle = cfg.maxPolarAngle;
    this.controls.update();
  }

  public getActivePresetId(): CameraPresetId {
    return this.activePresetId;
  }

  public getDriveMode(): DriveCameraMode {
    return this.driveMode;
  }

  public setDriveMode(mode: DriveCameraMode): void {
    this.driveMode = mode;
    if (mode !== 'orbit') {
      this.showcaseMode = 'none';
    }
    this.controls.enabled = mode === 'orbit';
    if (mode !== 'orbit') {
      this.followInitialized = false;
    } else {
      this.camera.fov = ENGINE_CONFIG.camera.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  public setShowcaseMode(
    mode: 'none' | 'menu' | 'garage',
    target?: THREE.Vector3,
    yawRad = 0,
  ): void {
    this.showcaseMode = mode;
    if (mode === 'none') {
      this.controls.minDistance = ENGINE_CONFIG.camera.minDistance;
      this.controls.maxDistance = ENGINE_CONFIG.camera.maxDistance;
      return;
    }
    this.driveMode = 'orbit';
    this.camera.fov = mode === 'garage' ? 44 : 50;
    this.camera.updateProjectionMatrix();
    this.controls.enabled = mode === 'garage';
    if (mode === 'garage') {
      this.controls.minDistance = 5.2;
      this.controls.maxDistance = 15.0;
      if (target) {
        // Offset target slightly camera-left so the truck centers in the open right 65% stage.
        const ang = yawRad + 0.84;
        const dist = 8.9;
        const rightX = Math.cos(ang);
        const rightZ = -Math.sin(ang);
        this.controls.target.set(
          target.x - rightX * 1.55,
          target.y + 0.45,
          target.z - rightZ * 1.55,
        );
        this.camera.position.set(
          this.controls.target.x + Math.sin(ang) * dist,
          target.y + 2.55,
          this.controls.target.z + Math.cos(ang) * dist,
        );
        this.controls.update();
      }
    } else {
      this.menuOrbitAngle = yawRad + 0.78;
      this.controls.minDistance = ENGINE_CONFIG.camera.minDistance;
      this.controls.maxDistance = ENGINE_CONFIG.camera.maxDistance;
      if (target) {
        const rightX = Math.cos(this.menuOrbitAngle);
        const rightZ = -Math.sin(this.menuOrbitAngle);
        this.controls.target.set(
          target.x - rightX * 1.35,
          target.y + 0.85,
          target.z - rightZ * 1.35,
        );
        this.camera.position.set(
          this.controls.target.x + Math.sin(this.menuOrbitAngle) * 10.6,
          target.y + 2.95,
          this.controls.target.z + Math.cos(this.menuOrbitAngle) * 10.6,
        );
        this.controls.update();
      }
    }
  }

  public updateShowcase(dt: number, target: THREE.Vector3): void {
    if (this.showcaseMode === 'menu') {
      this.menuOrbitAngle += Math.min(dt, 0.05) * 0.07;
      const dist = 10.6;
      const rightX = Math.cos(this.menuOrbitAngle);
      const rightZ = -Math.sin(this.menuOrbitAngle);
      this.controls.target.set(target.x - rightX * 1.35, target.y + 0.85, target.z - rightZ * 1.35);
      this.camera.position.set(
        this.controls.target.x + Math.sin(this.menuOrbitAngle) * dist,
        target.y + 2.9 + Math.sin(this.menuOrbitAngle * 1.4) * 0.28,
        this.controls.target.z + Math.cos(this.menuOrbitAngle) * dist,
      );
      this.camera.lookAt(this.controls.target);
    } else if (this.showcaseMode === 'garage') {
      this.controls.update();
    }
  }

  public getShowcaseMode(): 'none' | 'menu' | 'garage' {
    return this.showcaseMode;
  }

  public cycleDriveMode(): DriveCameraMode {
    const idx = DRIVE_MODE_ORDER.indexOf(this.driveMode);
    const next = DRIVE_MODE_ORDER[(idx + 1) % DRIVE_MODE_ORDER.length]!;
    this.setDriveMode(next);
    return next;
  }

  public setPreset(id: CameraPresetId): void {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    this.activePresetId = preset.id;
    this.setDriveMode('orbit');
    this.camera.position.set(preset.position[0], preset.position[1], preset.position[2]);
    this.controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
    this.controls.update();
  }

  public setPose(
    id: CameraPresetId,
    position: readonly [number, number, number],
    target: readonly [number, number, number],
  ): void {
    this.activePresetId = id;
    this.setDriveMode('orbit');
    this.camera.position.set(position[0], position[1], position[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.controls.update();
  }

  public reset(): void {
    this.setPreset('hero-valley');
  }

  public snapToVehicle(): void {
    this.followInitialized = false;
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public update(
    deltaSeconds = 1 / 60,
    vehicleTarget?: {
      position: THREE.Vector3;
      quaternion: THREE.Quaternion;
      speedMps: number;
      lateralSpeedMps: number;
      nitroActive?: boolean;
      driftIntensity?: number;
      collisionImpulse?: number;
      shakeScale?: number;
      sampleGroundHeight: (x: number, z: number) => number;
    },
  ): void {
    if (this.driveMode === 'orbit' || !vehicleTarget) {
      this.controls.update();
      return;
    }

    const dt = Math.min(Math.max(deltaSeconds, 0.001), 0.1);
    this.shakeClock += dt;
    if ((vehicleTarget.collisionImpulse ?? 0) > 0) {
      this.impactShake = Math.min(1.0, this.impactShake + Math.min(1.0, (vehicleTarget.collisionImpulse ?? 0) / 800));
    }
    this.impactShake = Math.max(0, this.impactShake - dt * 3.4);

    this.fwdScratch.set(0, 0, 1).applyQuaternion(vehicleTarget.quaternion);
    this.fwdScratch.y = 0;
    if (this.fwdScratch.lengthSq() > 0.0001) this.fwdScratch.normalize();
    else this.fwdScratch.set(0, 0, 1);
    this.rightScratch.set(-this.fwdScratch.z, 0, this.fwdScratch.x);

    const speedRatio = Math.max(0, Math.min(1, vehicleTarget.speedMps / 42));
    const latOffset = Math.max(-1.6, Math.min(1.6, vehicleTarget.lateralSpeedMps * 0.12));
    const nitroBoost = vehicleTarget.nitroActive ? 1.0 : 0.0;
    const driftAmt = Math.max(0, Math.min(1, vehicleTarget.driftIntensity ?? 0));
    const shakeScale = vehicleTarget.shakeScale ?? 1.0;

    // Subtle speed vibration + controlled drift tremor + decaying collision impact shake
    const highSpeedVib = Math.max(0, (vehicleTarget.speedMps - 22) / 34) * 0.038;
    const driftVib = driftAmt * 0.045;
    const totalShake = (highSpeedVib + driftVib + this.impactShake * 0.24 + nitroBoost * 0.025) * shakeScale;
    const sx = Math.sin(this.shakeClock * 39.0) * totalShake;
    const sy = Math.cos(this.shakeClock * 47.0 + 1.1) * totalShake * 0.72;

    if (this.driveMode === 'hood') {
      this.desiredPos
        .copy(vehicleTarget.position)
        .addScaledVector(this.fwdScratch, 0.52)
        .add(new THREE.Vector3(sx * 0.4, 1.06 + sy * 0.4, 0));
      this.desiredLook
        .copy(vehicleTarget.position)
        .addScaledVector(this.fwdScratch, 24)
        .add(new THREE.Vector3(0, 0.84, 0));
      this.smoothPos.copy(this.desiredPos);
      this.smoothLook.copy(this.desiredLook);
      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothLook);
    } else {
      const isFar = this.driveMode === 'chase-far';
      const dist = (isFar ? 11.4 : 8.2) + speedRatio * (isFar ? 3.2 : 2.3) + nitroBoost * 0.9;
      const height = (isFar ? 4.4 : 3.05) + speedRatio * 0.65;
      const lookAhead = isFar ? 10.5 : 8.5;

      this.desiredPos
        .copy(vehicleTarget.position)
        .addScaledVector(this.fwdScratch, -dist)
        .addScaledVector(this.rightScratch, -latOffset * 0.7)
        .add(new THREE.Vector3(sx, height + sy, 0));

      // Terrain collision avoidance so chase camera never clips beneath snowbanks or cliffs.
      const groundAtCam = vehicleTarget.sampleGroundHeight(this.desiredPos.x, this.desiredPos.z);
      if (this.desiredPos.y < groundAtCam + 1.65) {
        this.desiredPos.y = groundAtCam + 1.65;
      }

      this.desiredLook
        .copy(vehicleTarget.position)
        .addScaledVector(this.fwdScratch, lookAhead)
        .addScaledVector(this.rightScratch, latOffset * 0.45)
        .add(new THREE.Vector3(0, 1.25, 0));

      if (!this.followInitialized) {
        this.smoothPos.copy(this.desiredPos);
        this.smoothLook.copy(this.desiredLook);
        this.followInitialized = true;
      } else {
        const posLerp = 1 - Math.exp(-(isFar ? 5.6 : 7.4) * dt);
        const lookLerp = 1 - Math.exp(-10.5 * dt);
        this.smoothPos.lerp(this.desiredPos, posLerp);
        this.smoothLook.lerp(this.desiredLook, lookLerp);
      }

      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothLook);
    }

    // Subtle speed + nitro FOV expansion with smooth recovery
    const targetFov = ENGINE_CONFIG.camera.fov + speedRatio * 9.5 + nitroBoost * 6.0;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 6.5 * dt);
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
