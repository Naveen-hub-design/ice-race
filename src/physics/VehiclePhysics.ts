import * as THREE from 'three';
import { NITRO_CONFIG } from '@/config/vfxConfig';
import { WEATHER_MODIFIER_BOUNDS } from '@/config/weatherConfig';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import {
  resolveVehiclePhysicsProfile,
  type ResolvedVehiclePhysicsProfile,
  type VehicleHandlingSpec,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import type { Disposable } from '@/core/Disposable';
import type { VehicleInputState } from '@/gameplay/InputController';
import { NitroSystem, type NitroTelemetry } from '@/gameplay/NitroSystem';
import {
  COLLISION_LAYERS,
  attachWorldCollidersToRapier,
  makeCollisionGroups,
  type WorldColliderBundle,
} from '@/physics/ColliderBuilder';
import type { PhysicsEngine } from '@/physics/PhysicsEngine';
import {
  SURFACE_HANDLING_TABLE,
  classifyDrivingSurface,
  type DrivingSurfaceType,
} from '@/physics/SurfaceClassifier';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';
import { clamp, lerp } from '@/utils/math';

export interface VehicleTelemetry {
  speedMps: number;
  speedKmh: number;
  forwardSpeedMps: number;
  lateralSpeedMps: number;
  gear: number; // -1 = R, 1..6
  engineRpm: number;
  steeringAngleRad: number;
  steeringAngleDeg: number;
  surface: DrivingSurfaceType;
  wheelSurfaces: readonly [DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType];
  wheelContacts: readonly [boolean, boolean, boolean, boolean];
  wheelContactPoints: readonly [
    { x: number; y: number; z: number } | null,
    { x: number; y: number; z: number } | null,
    { x: number; y: number; z: number } | null,
    { x: number; y: number; z: number } | null,
  ];
  wheelContactNormals: readonly [
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
  ];
  wheelAngularVel: readonly [number, number, number, number];
  suspensionTravel: readonly [number, number, number, number];
  longitudinalSlip: number;
  lateralSlip: number;
  slipAngleDeg: number;
  driftIntensity: number;
  isDrifting: boolean;
  handbrakeActive: boolean;
  throttleInput: number;
  brakeInput: number;
  braking: boolean;
  reversing: boolean;
  nitroRequested: boolean;
  nitro: NitroTelemetry;
  isColliding: boolean;
  lastCollisionImpulse: number;
  collisionCount: number;
  fixedTimestep: number;
  chassisUpY: number;
  isOverturned: boolean;
  rolloverTimerSec: number;
  autoRecoveryCountdownSec: number;
  recoveryCount: number;
  recoveryStabilizing: boolean;
  recoveryStabilizeRemainingSec: number;
  position: { x: number; y: number; z: number };
}

export interface RecoveryDiagnostics {
  position: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
  linearVelocity: { x: number; y: number; z: number };
  angularVelocity: { x: number; y: number; z: number };
  chassisUpY: number;
  tiltDeg: number;
  wheelContacts: [boolean, boolean, boolean, boolean];
  groundHitY: number | null;
  chassisBottomY: number;
  clearanceAboveGround: number | null;
  recoveryCount: number;
  isOverturned: boolean;
  rolloverTimerSec: number;
  stabilizeRemainingSec: number;
}

export interface RecoveryResult {
  ok: boolean;
  usedFallback: boolean;
  reason: 'clear' | 'fallback-clear' | 'crowded-fallback';
  supportY: number;
  wheelContactsAfter: [boolean, boolean, boolean, boolean];
  position: { x: number; y: number; z: number };
}

/**
 * Real Rapier 3D DynamicRayCastVehicleController physics simulation decoupled
 * cleanly from rendering via previous/current state interpolation.
 */
export class VehiclePhysics implements Disposable {
  private readonly physics: PhysicsEngine;
  private readonly track: TrackSpline;
  private readonly terrain: AlpineTerrain;
  private readonly worldColliders: WorldColliderBundle;

  private chassisBody: import('@dimforge/rapier3d-compat').RigidBody | null = null;
  private chassisCollider: import('@dimforge/rapier3d-compat').Collider | null = null;
  private controller: import('@dimforge/rapier3d-compat').DynamicRayCastVehicleController | null = null;
  private staticWorldColliderCount = 0;
  private profile: ResolvedVehiclePhysicsProfile = resolveVehiclePhysicsProfile('apex-x');
  private weatherGripScale = 1.0;
  private weatherPowderDragScale = 1.0;

  // Interpolated transform buffers for smooth rendering at any refresh rate.
  private readonly prevPos = new THREE.Vector3();
  private readonly currPos = new THREE.Vector3();
  private readonly prevQuat = new THREE.Quaternion();
  private readonly currQuat = new THREE.Quaternion();
  private readonly wheelSuspLengths: [number, number, number, number] = [0.54, 0.54, 0.54, 0.54];
  private readonly wheelSpinRadians: [number, number, number, number] = [0, 0, 0, 0];
  private readonly prevWheelSpinRadians: [number, number, number, number] = [0, 0, 0, 0];
  private readonly wheelAngularVel: [number, number, number, number] = [0, 0, 0, 0];
  private readonly wheelContacts: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private readonly wheelContactPoints: [
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
  ] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];
  private readonly wheelContactNormals: [
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
  ] = [
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
  ];
  private readonly nitroSystem = new NitroSystem(NITRO_CONFIG);
  private readonly wheelSurfaces: [DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType] = [
    'compacted-snow',
    'compacted-snow',
    'compacted-snow',
    'compacted-snow',
  ];

  // Dynamic state
  private currentSteerRad = 0;
  private smoothBodyPitch = 0;
  private smoothBodyRoll = 0;
  private prevVelocity = new THREE.Vector3();
  private lastSpeedMps = 0;
  private lastForwardSpeed = 0;
  private lastLateralSpeed = 0;
  private lastLongSlip = 0;
  private lastLatSlip = 0;
  private lastSlipAngleDeg = 0;
  private smoothDriftIntensity = 0;
  private lastGear = 1;
  private lastRpm: number = VEHICLE_CONFIG.drivetrain.idleRpm;
  private lastPrimarySurface: DrivingSurfaceType = 'compacted-snow';
  private isDrifting = false;
  private isBraking = false;
  private isReversing = false;
  private handbrakeActive = false;
  private lastThrottleInput = 0;
  private lastBrakeInput = 0;
  private nitroRequested = false;
  private isColliding = false;
  private lastCollisionImpulse = 0;
  private collisionCount = 0;
  private lastDt = 1 / 60;
  private lastValidTrackPos = new THREE.Vector3();
  private lastValidTrackYaw = 0;
  private hasLastValidTrackPos = false;
  private chassisUpY = 1.0;
  private isOverturned = false;
  private rolloverTimerSec = 0;
  private recoveryStabilizeTimerSec = 0;
  private recoveryCount = 0;

  // Pre-allocated math scratch objects (zero per-tick allocations).
  private readonly scratchForward = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchUp = new THREE.Vector3();
  private readonly scratchVel = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly visualPosScratch = new THREE.Vector3();
  private readonly visualQuatScratch = new THREE.Quaternion();

  // Optional 3D debug wireframe helper.
  public readonly debugGroup = new THREE.Group();
  private debugRayLines: THREE.Line[] = [];
  private debugChassisBox: THREE.LineSegments | null = null;

  constructor(
    physics: PhysicsEngine,
    track: TrackSpline,
    terrain: AlpineTerrain,
    worldColliders: WorldColliderBundle,
  ) {
    this.physics = physics;
    this.track = track;
    this.terrain = terrain;
    this.worldColliders = worldColliders;
    this.debugGroup.name = 'VehiclePhysicsDebugGroup';
    this.debugGroup.visible = false;
  }

  public get isReady(): boolean {
    return this.controller !== null && this.chassisBody !== null;
  }

  public get staticColliderCount(): number {
    return this.staticWorldColliderCount;
  }

  public getVehicleProfile(): ResolvedVehiclePhysicsProfile {
    return this.profile;
  }

  /**
   * Applies bounded dynamic-weather surface modifiers safely over validated M8.1 tables.
   */
  public setWeatherModifiers(gripScale: number, powderDragScale: number): void {
    this.weatherGripScale = Number.isFinite(gripScale)
      ? clamp(gripScale, WEATHER_MODIFIER_BOUNDS.gripScale[0], WEATHER_MODIFIER_BOUNDS.gripScale[1])
      : 1.0;
    this.weatherPowderDragScale = Number.isFinite(powderDragScale)
      ? clamp(powderDragScale, WEATHER_MODIFIER_BOUNDS.powderDragScale[0], WEATHER_MODIFIER_BOUNDS.powderDragScale[1])
      : 1.0;
  }

  public getWeatherModifiers(): { gripScale: number; powderDragScale: number } {
    return { gripScale: this.weatherGripScale, powderDragScale: this.weatherPowderDragScale };
  }

  public getChassisMassKg(): number {
    return this.chassisBody ? this.chassisBody.mass() : this.profile.massKg;
  }

  /**
   * Applies a validated vehicle variant physics profile directly from catalog baseline
   * (never accumulates across repeated switches).
   */
  public applyVehicleVariant(
    variantOrSpec: VehicleVariantId | string | Partial<VehicleHandlingSpec>,
  ): ResolvedVehiclePhysicsProfile {
    this.profile = resolveVehiclePhysicsProfile(variantOrSpec);

    if (this.chassisCollider) {
      const c = VEHICLE_CONFIG.chassis;
      const volume = c.halfWidth * 2 * c.halfHeight * 2 * c.halfLength * 2;
      this.chassisCollider.setDensity(this.profile.massKg / volume);
      this.chassisBody?.recomputeMassPropertiesFromColliders();
    }
    if (this.controller) {
      for (let i = 0; i < 4; i++) {
        this.controller.setWheelSuspensionStiffness(i, this.profile.suspensionStiffness);
        this.controller.setWheelSuspensionCompression(i, this.profile.suspensionCompression);
        this.controller.setWheelSuspensionRelaxation(i, this.profile.suspensionRelaxation);
      }
    }
    return this.profile;
  }

  public async initialize(): Promise<void> {
    if (this.isReady) return;
    await this.physics.initialize();

    const rapier = this.physics.getRapier();
    const world = this.physics.getWorld();
    if (!rapier || !world) {
      throw new Error('PhysicsEngine world missing after initialize().');
    }

    // 1. Attach static M2 world colliders (terrain, frozen lake, boundary walls, obstacles).
    this.staticWorldColliderCount = attachWorldCollidersToRapier(this.physics, this.worldColliders);

    // 2. Create rigid-body chassis at start/finish spawn frame.
    const spawnPose = this.computeStartPose();
    const bodyDesc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(spawnPose.position.x, spawnPose.position.y, spawnPose.position.z)
      .setRotation({
        x: spawnPose.quaternion.x,
        y: spawnPose.quaternion.y,
        z: spawnPose.quaternion.z,
        w: spawnPose.quaternion.w,
      })
      .setLinearDamping(VEHICLE_CONFIG.chassis.linearDamping)
      .setAngularDamping(VEHICLE_CONFIG.chassis.angularDamping)
      .setCanSleep(false)
      .setCcdEnabled(true);

    const body = world.createRigidBody(bodyDesc);
    const c = VEHICLE_CONFIG.chassis;
    const density = this.profile.massKg / (c.halfWidth * 2 * c.halfHeight * 2 * c.halfLength * 2);

    const colliderDesc = rapier.ColliderDesc.cuboid(c.halfWidth, c.halfHeight, c.halfLength)
      .setDensity(density)
      .setFriction(0.28)
      .setRestitution(0.08)
      .setCollisionGroups(
        makeCollisionGroups(
          COLLISION_LAYERS.VEHICLE,
          COLLISION_LAYERS.TERRAIN |
            COLLISION_LAYERS.TRACK |
            COLLISION_LAYERS.LAKE |
            COLLISION_LAYERS.BOUNDARY |
            COLLISION_LAYERS.OBSTACLE |
            COLLISION_LAYERS.VEHICLE,
        ),
      );
    const collider = world.createCollider(colliderDesc, body);

    // 3. Create Rapier DynamicRayCastVehicleController (+Y up, +Z forward).
    const controller = world.createVehicleController(body);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 2;

    const wc = VEHICLE_CONFIG.wheels;
    const wheelPositions: ReadonlyArray<[number, number, number]> = [
      [wc.trackHalfWidth, wc.connectionY, wc.frontAxleZ],  // FL
      [-wc.trackHalfWidth, wc.connectionY, wc.frontAxleZ], // FR
      [wc.trackHalfWidth, wc.connectionY, wc.rearAxleZ],   // RL
      [-wc.trackHalfWidth, wc.connectionY, wc.rearAxleZ],  // RR
    ];

    for (let i = 0; i < wheelPositions.length; i++) {
      const [wx, wy, wz] = wheelPositions[i]!;
      controller.addWheel(
        { x: wx, y: wy, z: wz },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        wc.suspensionRestLength,
        wc.radius,
      );
      controller.setWheelSuspensionStiffness(i, this.profile.suspensionStiffness);
      controller.setWheelSuspensionCompression(i, this.profile.suspensionCompression);
      controller.setWheelSuspensionRelaxation(i, this.profile.suspensionRelaxation);
      controller.setWheelMaxSuspensionTravel(i, wc.maxSuspensionTravel);
      controller.setWheelFrictionSlip(i, this.profile.surfaceTable['compacted-snow'].longitudinalGrip);
      controller.setWheelSideFrictionStiffness(i, this.profile.surfaceTable['compacted-snow'].sideFrictionStiffness);
    }

    this.chassisBody = body;
    this.chassisCollider = collider;
    this.controller = controller;

    this.prevPos.copy(spawnPose.position);
    this.currPos.copy(spawnPose.position);
    this.prevQuat.copy(spawnPose.quaternion);
    this.currQuat.copy(spawnPose.quaternion);
    this.lastValidTrackPos.copy(spawnPose.position);
    this.lastValidTrackYaw = Math.atan2(this.track.startFinish.tangent.x, this.track.startFinish.tangent.z);
    this.hasLastValidTrackPos = true;

    this.buildDebugVisuals();
  }

  public resetToStart(): void {
    const pose = this.computeStartPose();
    this.nitroSystem.reset();
    this.smoothDriftIntensity = 0;
    this.lastValidTrackPos.copy(pose.position);
    this.lastValidTrackYaw = Math.atan2(this.track.startFinish.tangent.x, this.track.startFinish.tangent.z);
    this.hasLastValidTrackPos = true;
    this.clearWheelAndMotionState();
    this.teleport(pose.position, pose.quaternion);
  }

  public setNitroAmount(amount: number): void {
    this.nitroSystem.setAmount(amount);
  }

  public resetToNearestTrackPoint(): void {
    this.recoverToSafePose([]);
  }

  /**
   * Reliable physical recovery placing the vehicle upright along a verified safe
   * collision-surface track slot (5-point Rapier raycast + shape overlap check),
   * clearing obstacles & AI vehicles, zeroing all velocities/forces/wheel inputs,
   * propagating body transforms, restoring wheel contact, and starting a brief
   * stabilization window to prevent immediate re-overturn.
   */
  public recoverToSafePose(
    avoidVehicles: ReadonlyArray<{ x: number; z: number }> = [],
  ): RecoveryResult {
    const body = this.chassisBody;
    const controller = this.controller;
    const rapier = this.physics.getRapier();
    const world = this.physics.getWorld();
    if (!body || !controller || !rapier || !world) {
      return {
        ok: false,
        usedFallback: true,
        reason: 'crowded-fallback',
        supportY: this.currPos.y,
        wheelContactsAfter: [false, false, false, false],
        position: { x: this.currPos.x, y: this.currPos.y, z: this.currPos.z },
      };
    }

    const rc = VEHICLE_CONFIG.recovery;
    const c = VEHICLE_CONFIG.chassis;
    const wc = VEHICLE_CONFIG.wheels;
    const liveT = body.translation();
    const baseQuery = this.track.exactClosestXZ(liveT.x, liveT.z);
    const totalLen = Math.max(1, this.track.totalLength);
    const sampleCount = this.track.samples.length;
    const safeLatLimit = Math.max(2.0, this.track.halfWidth - 2.6);

    const surfaceFilterGroups = makeCollisionGroups(
      COLLISION_LAYERS.VEHICLE,
      COLLISION_LAYERS.TERRAIN | COLLISION_LAYERS.TRACK | COLLISION_LAYERS.LAKE,
    );
    const overlapFilterGroups = makeCollisionGroups(
      COLLISION_LAYERS.VEHICLE,
      COLLISION_LAYERS.BOUNDARY | COLLISION_LAYERS.OBSTACLE | COLLISION_LAYERS.VEHICLE,
    );

    const testShape = new rapier.Cuboid(c.halfWidth + 0.24, c.halfHeight + 0.04, c.halfLength + 0.28);
    const cornerOffsets: ReadonlyArray<[number, number]> = [
      [0, 0],
      [wc.trackHalfWidth, wc.frontAxleZ],
      [-wc.trackHalfWidth, wc.frontAxleZ],
      [wc.trackHalfWidth, wc.rearAxleZ],
      [-wc.trackHalfWidth, wc.rearAxleZ],
    ];

    const raycastGroundY = (px: number, pz: number, estY: number): number | null => {
      const originY = estY + 18;
      const ray = new rapier.Ray({ x: px, y: originY, z: pz }, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(
        ray,
        42,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        surfaceFilterGroups,
        undefined,
        undefined,
        (col) => col !== this.chassisCollider,
      );
      if (!hit) return null;
      return originY - hit.timeOfImpact;
    };

    const sampleSupportY = (
      cx: number,
      cz: number,
      yawRad: number,
      trackY: number,
      latOffset: number,
      rightY: number,
    ): { maxY: number; minY: number; hitCount: number } => {
      const sinY = Math.sin(yawRad);
      const cosY = Math.cos(yawRad);
      const bankedTrackY = trackY + latOffset * rightY + 0.16;
      const lakeNorm = this.terrain.sampleLakeNormalizedDistance(cx, cz);
      const lakeY =
        lakeNorm <= 1.0
          ? this.worldColliders.lake.centerY + this.worldColliders.lake.halfThickness
          : -Infinity;

      let maxY = Math.max(bankedTrackY, lakeY);
      let minY = bankedTrackY;
      let hitCount = 0;

      for (let i = 0; i < cornerOffsets.length; i++) {
        const [lx, lz] = cornerOffsets[i]!;
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        const terrainY = this.terrain.getHeight(wx, wz);
        const rayY = raycastGroundY(wx, wz, bankedTrackY);
        const pointY = rayY !== null ? Math.max(rayY, terrainY) : Math.max(bankedTrackY, terrainY);
        if (rayY !== null) hitCount++;
        if (pointY > maxY) maxY = pointY;
        if (i === 0) minY = Math.min(minY, pointY);
        else if (pointY < minY) minY = pointY;
      }
      return { maxY, minY, hitCount };
    };

    const isClear = (cx: number, cy: number, cz: number, yawRad: number): boolean => {
      for (let i = 0; i < this.worldColliders.obstacles.length; i++) {
        const obs = this.worldColliders.obstacles[i]!;
        const minDist = obs.radius + rc.obstacleClearancePadding;
        const dx = cx - obs.x;
        const dz = cz - obs.z;
        if (dx * dx + dz * dz < minDist * minDist) return false;
      }
      for (let i = 0; i < avoidVehicles.length; i++) {
        const v = avoidVehicles[i]!;
        const dx = cx - v.x;
        const dz = cz - v.z;
        if (dx * dx + dz * dz < rc.vehicleClearanceRadius * rc.vehicleClearanceRadius) return false;
      }
      const rot = { x: 0, y: Math.sin(yawRad * 0.5), z: 0, w: Math.cos(yawRad * 0.5) };
      let blocked = false;
      world.intersectionsWithShape(
        { x: cx, y: cy, z: cz },
        rot,
        testShape,
        (collider) => {
          if (collider === this.chassisCollider) return true;
          blocked = true;
          return false;
        },
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        overlapFilterGroups,
      );
      return !blocked;
    };

    // Search closest track point laterally first, then step upstream up to 92m if blocked.
    const distOffsets = [0, -6, -12, -20, -30, -42, -56, -72, -92];
    const latOffsets = [0, -Math.min(3.5, safeLatLimit), Math.min(3.5, safeLatLimit), -safeLatLimit, safeLatLimit];

    let chosenX = baseQuery.sample.position.x;
    let chosenZ = baseQuery.sample.position.z;
    let chosenYaw = Math.atan2(baseQuery.sample.tangent.x, baseQuery.sample.tangent.z);
    let chosenSupport = sampleSupportY(chosenX, chosenZ, chosenYaw, baseQuery.sample.position.y, 0, baseQuery.sample.right.y);
    let chosenY = chosenSupport.maxY + rc.minSafeClearanceY;
    let foundClear = false;
    let usedFallback = false;
    let reason: RecoveryResult['reason'] = 'clear';

    for (let di = 0; di < distOffsets.length && !foundClear; di++) {
      const dOff = distOffsets[di]!;
      const t = ((baseQuery.sample.t + dOff / totalLen) % 1 + 1) % 1;
      const idx = Math.floor(t * sampleCount) % sampleCount;
      const s = this.track.samples[idx]!;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      for (let li = 0; li < latOffsets.length; li++) {
        const lat = latOffsets[li]!;
        const cx = s.position.x + s.right.x * lat;
        const cz = s.position.z + s.right.z * lat;
        const sup = sampleSupportY(cx, cz, yaw, s.position.y, lat, s.right.y);
        // Reject sharp ledges/cliffs where wheel corners diverge excessively.
        if (sup.maxY - sup.minY > 1.25) continue;
        const cy = sup.maxY + rc.minSafeClearanceY;
        if (isClear(cx, cy, cz, yaw)) {
          chosenX = cx;
          chosenZ = cz;
          chosenY = cy;
          chosenYaw = yaw;
          chosenSupport = sup;
          foundClear = true;
          if (di > 0) {
            usedFallback = true;
            reason = 'fallback-clear';
          }
          break;
        }
      }
    }

    if (!foundClear) {
      usedFallback = true;
      if (this.hasLastValidTrackPos) {
        const lastQ = this.track.exactClosestXZ(this.lastValidTrackPos.x, this.lastValidTrackPos.z);
        const sup = sampleSupportY(
          this.lastValidTrackPos.x,
          this.lastValidTrackPos.z,
          this.lastValidTrackYaw,
          lastQ.sample.position.y,
          lastQ.signedLateral,
          lastQ.sample.right.y,
        );
        const cy = sup.maxY + rc.minSafeClearanceY + 0.25;
        if (isClear(this.lastValidTrackPos.x, cy, this.lastValidTrackPos.z, this.lastValidTrackYaw)) {
          chosenX = this.lastValidTrackPos.x;
          chosenZ = this.lastValidTrackPos.z;
          chosenY = cy;
          chosenYaw = this.lastValidTrackYaw;
          chosenSupport = sup;
          reason = 'fallback-clear';
          foundClear = true;
        }
      }
      if (!foundClear) {
        // Guaranteed upright spawn elevated above any crowded pack.
        chosenY = chosenSupport.maxY + rc.minSafeClearanceY + 0.65;
        reason = 'crowded-fallback';
      }
    }

    const pos = new THREE.Vector3(chosenX, chosenY, chosenZ);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), chosenYaw);

    this.clearWheelAndMotionState();
    this.teleport(pos, quat);
    world.propagateModifiedBodyPositionsToColliders();
    body.wakeUp();
    this.recoveryStabilizeTimerSec = rc.stabilizationSeconds;
    this.recoveryCount++;

    // Run 2 zero-input controller query updates so suspension lengths & wheel contacts stabilize immediately.
    for (let k = 0; k < 2; k++) {
      controller.updateVehicle(
        1 / 60,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        surfaceFilterGroups,
        (col) => col !== this.chassisCollider,
      );
      for (let i = 0; i < 4; i++) {
        this.wheelContacts[i] = controller.wheelIsInContact(i);
        this.wheelSuspLengths[i] =
          controller.wheelSuspensionLength(i) ?? wc.suspensionRestLength;
        const cp = controller.wheelContactPoint(i);
        const cn = controller.wheelContactNormal(i);
        if (cp) {
          this.wheelContactPoints[i]!.x = cp.x;
          this.wheelContactPoints[i]!.y = cp.y;
          this.wheelContactPoints[i]!.z = cp.z;
        }
        if (cn) {
          this.wheelContactNormals[i]!.x = cn.x;
          this.wheelContactNormals[i]!.y = cn.y;
          this.wheelContactNormals[i]!.z = cn.z;
        }
      }
    }

    // Zero any tiny residual impulse added by suspension-settling query passes.
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.resetForces(true);
    body.resetTorques(true);

    if (reason !== 'crowded-fallback') {
      this.lastValidTrackPos.copy(pos);
      this.lastValidTrackYaw = chosenYaw;
      this.hasLastValidTrackPos = true;
    }

    if (this.debugGroup.visible) {
      this.updateDebugVisuals();
    }

    return {
      ok: true,
      usedFallback,
      reason,
      supportY: Math.round(chosenSupport.maxY * 100) / 100,
      wheelContactsAfter: [...this.wheelContacts] as [boolean, boolean, boolean, boolean],
      position: {
        x: Math.round(chosenX * 100) / 100,
        y: Math.round(chosenY * 100) / 100,
        z: Math.round(chosenZ * 100) / 100,
      },
    };
  }

  /**
   * Returns live rigid-body, orientation, wheel-contact, and ground-clearance
   * telemetry directly from Rapier for diagnostics and verification.
   */
  public getRecoveryDiagnostics(): RecoveryDiagnostics {
    const body = this.chassisBody;
    const rapier = this.physics.getRapier();
    const world = this.physics.getWorld();
    const t = body ? body.translation() : { x: this.currPos.x, y: this.currPos.y, z: this.currPos.z };
    const r = body ? body.rotation() : { x: this.currQuat.x, y: this.currQuat.y, z: this.currQuat.z, w: this.currQuat.w };
    const lv = body ? body.linvel() : { x: 0, y: 0, z: 0 };
    const av = body ? body.angvel() : { x: 0, y: 0, z: 0 };

    this.scratchQuat.set(r.x, r.y, r.z, r.w);
    this.scratchUp.set(0, 1, 0).applyQuaternion(this.scratchQuat);
    const upY = this.scratchUp.y;
    const tiltDeg = (Math.acos(clamp(upY, -1, 1)) * 180) / Math.PI;

    let groundHitY: number | null = null;
    if (rapier && world) {
      const originY = t.y + 8;
      const filter = makeCollisionGroups(
        COLLISION_LAYERS.VEHICLE,
        COLLISION_LAYERS.TERRAIN | COLLISION_LAYERS.TRACK | COLLISION_LAYERS.LAKE,
      );
      const hit = world.castRay(
        new rapier.Ray({ x: t.x, y: originY, z: t.z }, { x: 0, y: -1, z: 0 }),
        24,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        filter,
        undefined,
        undefined,
        (col) => col !== this.chassisCollider,
      );
      if (hit) groundHitY = originY - hit.timeOfImpact;
    }

    const chassisBottomY = t.y - VEHICLE_CONFIG.chassis.halfHeight;
    return {
      position: { x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, z: Math.round(t.z * 100) / 100 },
      quaternion: { x: r.x, y: r.y, z: r.z, w: r.w },
      linearVelocity: { x: Math.round(lv.x * 100) / 100, y: Math.round(lv.y * 100) / 100, z: Math.round(lv.z * 100) / 100 },
      angularVelocity: { x: Math.round(av.x * 100) / 100, y: Math.round(av.y * 100) / 100, z: Math.round(av.z * 100) / 100 },
      chassisUpY: Math.round(upY * 1000) / 1000,
      tiltDeg: Math.round(tiltDeg * 10) / 10,
      wheelContacts: [...this.wheelContacts] as [boolean, boolean, boolean, boolean],
      groundHitY: groundHitY !== null ? Math.round(groundHitY * 100) / 100 : null,
      chassisBottomY: Math.round(chassisBottomY * 100) / 100,
      clearanceAboveGround: groundHitY !== null ? Math.round((chassisBottomY - groundHitY) * 100) / 100 : null,
      recoveryCount: this.recoveryCount,
      isOverturned: this.isOverturned,
      rolloverTimerSec: Math.round(this.rolloverTimerSec * 100) / 100,
      stabilizeRemainingSec: Math.round(this.recoveryStabilizeTimerSec * 100) / 100,
    };
  }

  /**
   * Explicitly orients the chassis (used by automated rollover verification tests).
   */
  public setChassisOrientation(pitchRad: number, rollRad: number, yawRad: number): void {
    const body = this.chassisBody;
    if (!body) return;
    const e = new THREE.Euler(pitchRad, yawRad, rollRad, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(e);
    const t = body.translation();
    this.teleport(new THREE.Vector3(t.x, t.y, t.z), q);
    this.scratchUp.set(0, 1, 0).applyQuaternion(q);
    this.chassisUpY = this.scratchUp.y;
  }

  /** Prevents downhill creep or launch jitter while starting-grid lights lock controls. */
  public holdGridBrake(): void {
    const body = this.chassisBody;
    if (!body) return;
    const lv = body.linvel();
    const dx = lv.x * 0.05;
    const dz = lv.z * 0.05;
    body.setLinvel({ x: dx, y: Math.min(0, lv.y), z: dz }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.lastSpeedMps = Math.hypot(dx, dz);
  }

  private clearWheelAndMotionState(): void {
    if (this.controller) {
      for (let i = 0; i < 4; i++) {
        this.controller.setWheelEngineForce(i, 0);
        this.controller.setWheelBrake(i, 0);
        this.controller.setWheelSteering(i, 0);
        this.wheelAngularVel[i] = 0;
        this.wheelSpinRadians[i] = 0;
        this.prevWheelSpinRadians[i] = 0;
        this.wheelSuspLengths[i] = VEHICLE_CONFIG.wheels.suspensionRestLength;
        this.wheelContacts[i] = false;
      }
    }
    this.lastSpeedMps = 0;
    this.lastForwardSpeed = 0;
    this.lastLateralSpeed = 0;
    this.lastLongSlip = 0;
    this.lastLatSlip = 0;
    this.lastSlipAngleDeg = 0;
    this.smoothDriftIntensity = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.isReversing = false;
    this.handbrakeActive = false;
    this.lastThrottleInput = 0;
    this.lastBrakeInput = 0;
    this.isColliding = false;
    this.lastCollisionImpulse = 0;
    this.lastGear = 1;
    this.lastRpm = VEHICLE_CONFIG.drivetrain.idleRpm;
    this.isOverturned = false;
    this.rolloverTimerSec = 0;
    this.recoveryStabilizeTimerSec = 0;
    this.prevVelocity.set(0, 0, 0);
    this.chassisUpY = 1.0;
  }

  public teleport(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    if (!this.chassisBody) return;
    this.chassisBody.setTranslation({ x: position.x, y: position.y, z: position.z }, true);
    this.chassisBody.setRotation(
      { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w },
      true,
    );
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.resetForces(true);
    this.chassisBody.resetTorques(true);
    this.physics.getWorld()?.propagateModifiedBodyPositionsToColliders();

    this.prevPos.copy(position);
    this.currPos.copy(position);
    this.prevQuat.copy(quaternion);
    this.currQuat.copy(quaternion);
    this.prevVelocity.set(0, 0, 0);
    this.currentSteerRad = 0;
    this.smoothBodyPitch = 0;
    this.smoothBodyRoll = 0;
  }

  /**
   * Advances vehicle controls, surface-dependent tire friction, raycast suspension,
   * and rigid-body simulation by one deterministic fixed timestep.
   */
  public step(fixedDeltaSeconds: number, input: VehicleInputState): void {
    const controller = this.controller;
    const body = this.chassisBody;
    const rapier = this.physics.getRapier();
    if (!controller || !body || !rapier) return;

    this.lastDt = fixedDeltaSeconds;

    // Cache previous physics transform for render interpolation.
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);

    const t = body.translation();
    const r = body.rotation();
    const lv = body.linvel();
    this.scratchQuat.set(r.x, r.y, r.z, r.w);
    this.scratchVel.set(lv.x, lv.y, lv.z);
    this.scratchForward.set(0, 0, 1).applyQuaternion(this.scratchQuat);
    this.scratchRight.set(1, 0, 0).applyQuaternion(this.scratchQuat);

    const forwardSpeed = this.scratchVel.dot(this.scratchForward);
    const lateralSpeed = this.scratchVel.dot(this.scratchRight);
    const totalSpeed = this.scratchVel.length();

    // 1. Classify snow/ice surface underneath each wheel & compute aggregate handling factors.
    const surfaceTable = this.profile.surfaceTable;
    let avgSteerResp = 0;
    let avgRollingDrag = 0;
    let avgLongGrip = 0;
    let avgSideGrip = 0;
    for (let i = 0; i < 4; i++) {
      const contactPt = controller.wheelContactPoint(i);
      const wx = contactPt ? contactPt.x : t.x;
      const wz = contactPt ? contactPt.z : t.z;
      const surface = classifyDrivingSurface(wx, wz, this.track, this.terrain);
      this.wheelSurfaces[i] = surface;
      const params = surfaceTable[surface];
      const surfDrag = surface === 'powder-snow' ? params.rollingResistance * this.weatherPowderDragScale : params.rollingResistance;
      const wGrip = this.weatherGripScale;
      avgSteerResp += params.steeringResponse;
      avgRollingDrag += surfDrag;
      avgLongGrip += params.longitudinalGrip * wGrip;
      avgSideGrip += params.sideFrictionStiffness * wGrip;

      const isRear = i >= 2;
      const handbrakeDrop =
        input.handbrake && isRear ? VEHICLE_CONFIG.drift.handbrakeRearSideFrictionScale : 1.0;

      // Speed-dependent slight grip curve preserves exhilarating controllable drifts at high speed.
      const speedGripFactor = lerp(1.0, 0.84, clamp(totalSpeed / 40, 0, 1));
      controller.setWheelFrictionSlip(i, params.longitudinalGrip * wGrip * speedGripFactor);
      controller.setWheelSideFrictionStiffness(
        i,
        params.sideFrictionStiffness * wGrip * speedGripFactor * handbrakeDrop,
      );
    }
    avgSteerResp *= 0.25;
    avgRollingDrag *= 0.25;
    avgLongGrip *= 0.25;
    avgSideGrip *= 0.25;
    this.lastPrimarySurface = this.wheelSurfaces[0];

    // Normalized surface traction ceiling (compacted snow baseline = 1.0)
    // so Rapier engine torque and braking visibly respect snow/ice tire grip limits & vehicle setup.
    const baseCompactLong = SURFACE_HANDLING_TABLE['compacted-snow'].longitudinalGrip;
    const baseCompactSide = SURFACE_HANDLING_TABLE['compacted-snow'].sideFrictionStiffness;
    const basePolishedSide = SURFACE_HANDLING_TABLE['polished-ice'].sideFrictionStiffness;
    const tractionFactor = clamp(avgLongGrip / baseCompactLong, 0.38, 1.15);
    // Low-grip slip multiplier (0 on compacted snow -> ~1.0 on polished ice) driving authentic tail-out yaw.
    const lowGripFactor = clamp(
      (baseCompactSide - avgSideGrip) / (baseCompactSide - basePolishedSide),
      0,
      1.25,
    );

    // 2. Speed-sensitive steering + gentle counter-steer assist during active snow/ice drift.
    const steerCfg = VEHICLE_CONFIG.steering;
    const speedT = clamp(totalSpeed / 36, 0, 1);
    const maxSteer = lerp(this.profile.steeringMaxLowRad, this.profile.steeringMaxHighRad, speedT) * avgSteerResp;
    let targetSteer = input.steer * maxSteer;

    if (Math.abs(lateralSpeed) > 1.8 && forwardSpeed > 4.0) {
      // Gently counter-steer into the slide when player isn't actively fighting opposite lock.
      const slideSign = Math.sign(lateralSpeed);
      const autoCounter = clamp(-slideSign * (Math.abs(lateralSpeed) / 14) * steerCfg.counterSteerAssist, -0.18, 0.18);
      if (Math.abs(input.steer) < 0.2) {
        targetSteer += autoCounter;
      }
    }

    const rate = Math.abs(targetSteer) > Math.abs(this.currentSteerRad)
      ? this.profile.steerResponseRate
      : this.profile.steerReturnRate;
    this.currentSteerRad += (targetSteer - this.currentSteerRad) * Math.min(1, rate * fixedDeltaSeconds);

    controller.setWheelSteering(0, this.currentSteerRad);
    controller.setWheelSteering(1, this.currentSteerRad);

    // 3. Drivetrain torque split (AWD 42% front / 58% rear), braking, reversing & handbrake.
    const dtCfg = VEHICLE_CONFIG.drivetrain;
    const wantsReverse = input.brake > 0.05 && forwardSpeed < 1.2;
    const wantsBrake = input.brake > 0.05 && forwardSpeed >= 1.2;

    let totalEngineForce = 0;
    let brakeImpulse = 0;
    // Surface traction limits effective torque transfer & stopping power (longer braking on ice!).
    const engineTractionScale = lerp(0.46, 1.0, tractionFactor);
    const brakeTractionScale = lerp(0.38, 1.0, tractionFactor);

    if (input.throttle > 0.01 && totalSpeed < this.profile.maxSpeedMps) {
      totalEngineForce = input.throttle * this.profile.maxEngineForce * engineTractionScale;
    } else if (wantsReverse && -forwardSpeed < this.profile.maxReverseSpeedMps) {
      totalEngineForce = -input.brake * this.profile.maxReverseForce * engineTractionScale;
    }

    if (wantsBrake) {
      brakeImpulse = input.brake * this.profile.maxBrakeImpulse * brakeTractionScale;
    }

    const frontForce = totalEngineForce * dtCfg.frontTorqueSplit * 0.5;
    const rearForce = totalEngineForce * dtCfg.rearTorqueSplit * 0.5;

    for (let i = 0; i < 4; i++) {
      const isRear = i >= 2;
      const rearDriveScale = isRear && input.handbrake && input.throttle > 0.1 ? 0.35 : 1.0;
      controller.setWheelEngineForce(i, isRear ? rearForce * rearDriveScale : frontForce);
      const handbrakeLock = input.throttle > 0.15 ? this.profile.handbrakeRearImpulse * 0.65 : this.profile.handbrakeRearImpulse;
      const wheelBrake = isRear && input.handbrake ? Math.max(brakeImpulse, handbrakeLock * brakeTractionScale) : brakeImpulse;
      controller.setWheelBrake(i, wheelBrake);
    }

    // Apply surface rolling resistance, subtle aerodynamic drag, and real physical drift yaw/slip forces.
    // Reset accumulated user forces & torques every tick so Rapier never sums them across frames.
    body.resetForces(true);
    body.resetTorques(true);

    const massKg = this.profile.massKg;
    if (totalSpeed > 0.25) {
      const dragForce = -(avgRollingDrag * totalSpeed * massKg * 0.8 + totalSpeed * totalSpeed * 0.65);
      const invSpeed = 1 / totalSpeed;
      body.addForce(
        {
          x: lv.x * invSpeed * dragForce,
          y: 0,
          z: lv.z * invSpeed * dragForce,
        },
        true,
      );
    }

    // Controllable ice/snow rally drift dynamics (real rigid-body yaw torque + lateral rear slip).
    const groundedWheels =
      (this.wheelContacts[0] ? 1 : 0) +
      (this.wheelContacts[1] ? 1 : 0) +
      (this.wheelContacts[2] ? 1 : 0) +
      (this.wheelContacts[3] ? 1 : 0);
    if (groundedWheels >= 2 && totalSpeed > 3.5) {
      const speedNorm = clamp((totalSpeed - 3.5) / 14, 0, 1);
      const steerNorm = clamp(this.currentSteerRad / 0.32, -1, 1);
      const handbrakeBoost = input.handbrake ? 1.0 : 0.0;
      const slipAuthority = clamp(lowGripFactor * 0.62 + handbrakeBoost * (0.65 + lowGripFactor * 0.55), 0, 1.85);
      const dirSign = forwardSpeed >= -0.5 ? 1 : -1;

      if (Math.abs(steerNorm) > 0.08 && slipAuthority > 0.08) {
        // Yaw torque kicks the tail outward around the front axle (+steer = +Y left yaw).
        const yawTorque = steerNorm * dirSign * speedNorm * slipAuthority * massKg * 6.4 * this.profile.driftYawScale;
        body.addTorque({ x: 0, y: yawTorque, z: 0 }, true);

        // Counter-acting slight outward drift momentum so the chassis travels wide while nose points toward apex.
        const slideImpulseForce = -steerNorm * speedNorm * slipAuthority * massKg * 3.8 * this.profile.driftYawScale;
        body.addForce(
          {
            x: this.scratchRight.x * slideImpulseForce,
            y: 0,
            z: this.scratchRight.z * slideImpulseForce,
          },
          true,
        );
      } else if (!input.handbrake && Math.abs(lateralSpeed) > 0.6) {
        // Progressive tire recovery damping when player stops sliding input / straightens out.
        const stabilizeTorque = -body.angvel().y * massKg * lerp(1.6, 4.2, tractionFactor) * this.profile.stabilityDampingScale;
        body.addTorque({ x: 0, y: stabilizeTorque, z: 0 }, true);
      }
    }

    // Step Nitro Boost system safely without altering normal steering/grip constants.
    const nitroAllow = !wantsReverse && (input.throttle > 0.05 || forwardSpeed > 1.5);
    const nitroTel = this.nitroSystem.step(fixedDeltaSeconds, input.nitroRequested, nitroAllow);
    if (nitroTel.active && groundedWheels >= 2 && totalSpeed < NITRO_CONFIG.maxBoostSpeedMps) {
      const boostScale = lerp(0.72, 1.0, tractionFactor);
      const boostN = NITRO_CONFIG.boostForceNewtons * boostScale;
      body.addForce(
        {
          x: this.scratchForward.x * boostN,
          y: 0,
          z: this.scratchForward.z * boostN,
        },
        true,
      );
    }

    // 4. Advance Rapier raycast vehicle controller (exclude vehicle's own collider!) + physics step.
    const wheelQueryGroups = makeCollisionGroups(
      COLLISION_LAYERS.VEHICLE,
      COLLISION_LAYERS.TERRAIN | COLLISION_LAYERS.TRACK | COLLISION_LAYERS.LAKE,
    );
    controller.updateVehicle(
      fixedDeltaSeconds,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      wheelQueryGroups,
      (col) => col !== this.chassisCollider,
    );
    this.physics.step(fixedDeltaSeconds);

    // 5. Read back updated chassis transform & wheel states (including world contact points/normals).
    // 7. Short controlled stabilization window after recovery (preserves steering/braking/collisions).
    const nt = body.translation();
    const nr = body.rotation();
    let nlv = body.linvel();
    this.currPos.set(nt.x, nt.y, nt.z);
    this.currQuat.set(nr.x, nr.y, nr.z, nr.w);

    if (this.recoveryStabilizeTimerSec > 0) {
      this.recoveryStabilizeTimerSec = Math.max(0, this.recoveryStabilizeTimerSec - fixedDeltaSeconds);
      const av = body.angvel();
      const damp = Math.exp(-12.0 * fixedDeltaSeconds);
      // Damp roll (X/Z) angular velocity strongly while keeping steering yaw (Y) responsive.
      body.setAngvel({ x: av.x * damp, y: av.y, z: av.z * damp }, true);
      if (nlv.y > 3.5) {
        body.setLinvel({ x: nlv.x, y: 3.5, z: nlv.z }, true);
        nlv = body.linvel();
      }
      this.scratchUp.set(0, 1, 0).applyQuaternion(this.currQuat);
      if (this.scratchUp.y < 0.85) {
        // Righting torque nudges chassis gently upright if clipped by another vehicle during recovery.
        const rx = this.scratchUp.z;
        const rz = -this.scratchUp.x;
        const gain = this.profile.massKg * 14.0;
        body.addTorque({ x: rx * gain, y: 0, z: rz * gain }, true);
      }
    }

    for (let i = 0; i < 4; i++) {
      const inContact = controller.wheelIsInContact(i);
      this.wheelContacts[i] = inContact;
      this.wheelSuspLengths[i] =
        controller.wheelSuspensionLength(i) ?? VEHICLE_CONFIG.wheels.suspensionRestLength;
      const spin = controller.wheelRotation(i) ?? 0;
      const prevSpin = this.prevWheelSpinRadians[i]!;
      this.wheelAngularVel[i] = (spin - prevSpin) / Math.max(0.001, fixedDeltaSeconds);
      this.prevWheelSpinRadians[i] = spin;
      this.wheelSpinRadians[i] = spin;

      if (inContact) {
        const cp = controller.wheelContactPoint(i);
        const cn = controller.wheelContactNormal(i);
        if (cp) {
          this.wheelContactPoints[i]!.x = cp.x;
          this.wheelContactPoints[i]!.y = cp.y;
          this.wheelContactPoints[i]!.z = cp.z;
        }
        if (cn) {
          this.wheelContactNormals[i]!.x = cn.x;
          this.wheelContactNormals[i]!.y = cn.y;
          this.wheelContactNormals[i]!.z = cn.z;
        }
      }
    }

    // 6. Compute telemetry: collision delta, slip, drift, gear, RPM, body roll/pitch.
    const accelVec = this.scratchVel.set(nlv.x, nlv.y, nlv.z).sub(this.prevVelocity);
    const deltaV = accelVec.length();
    this.prevVelocity.set(nlv.x, nlv.y, nlv.z);

    if (deltaV > 4.2) {
      this.isColliding = true;
      this.lastCollisionImpulse = Math.round(deltaV * this.profile.massKg * 0.1) / 10;
      this.collisionCount++;
    } else {
      this.isColliding = false;
    }

    this.lastForwardSpeed = forwardSpeed;
    this.lastLateralSpeed = lateralSpeed;
    this.lastSpeedMps = totalSpeed;
    this.isBraking = wantsBrake || input.handbrake;
    this.isReversing = wantsReverse;
    this.handbrakeActive = input.handbrake;
    this.lastThrottleInput = input.throttle;
    this.lastBrakeInput = input.brake;
    this.nitroRequested = input.nitroRequested;

    this.lastSlipAngleDeg =
      totalSpeed > 1.5
        ? (Math.atan2(Math.abs(lateralSpeed), Math.max(Math.abs(forwardSpeed), 0.5)) * 180) / Math.PI
        : 0;
    this.lastLatSlip = clamp(Math.abs(lateralSpeed) / Math.max(totalSpeed, 2.5), 0, 1);
    this.lastLongSlip = clamp(
      input.throttle * (1.0 - clamp(Math.abs(forwardSpeed) / 18, 0, 0.72)),
      0,
      1,
    );
    this.isDrifting =
      totalSpeed > VEHICLE_CONFIG.drift.minSpeedMps &&
      Math.abs(lateralSpeed) > VEHICLE_CONFIG.drift.minLateralSpeedMps;
    const rawDriftIntensity = this.isDrifting
      ? clamp((Math.abs(lateralSpeed) - 1.5) / 7.5, 0, 0.65) +
        clamp(this.lastSlipAngleDeg / 38, 0, 0.55)
      : 0;
    const targetDrift = clamp(rawDriftIntensity, 0, 1);
    this.smoothDriftIntensity += (targetDrift - this.smoothDriftIntensity) * Math.min(1, fixedDeltaSeconds * (targetDrift > this.smoothDriftIntensity ? 10 : 4.5));

    // 6-speed automatic RPM curve simulation (stay in R while rolling backward).
    const absFwd = Math.abs(forwardSpeed);
    if (this.isReversing || forwardSpeed < -0.5) {
      this.lastGear = -1;
      this.lastRpm = clamp(
        dtCfg.idleRpm + (absFwd / this.profile.maxReverseSpeedMps) * (dtCfg.redlineRpm - dtCfg.idleRpm) * 0.75,
        dtCfg.idleRpm,
        dtCfg.redlineRpm,
      );
    } else {
      const speedNorm = clamp(absFwd / this.profile.maxSpeedMps, 0, 1);
      const gearIdx = Math.min(dtCfg.gearRatios.length - 1, Math.floor(speedNorm * dtCfg.gearRatios.length));
      this.lastGear = gearIdx + 1;
      const gearBase = gearIdx / dtCfg.gearRatios.length;
      const gearSpan = 1 / dtCfg.gearRatios.length;
      const inGear = clamp((speedNorm - gearBase) / gearSpan, 0, 1);
      const slipRev = input.throttle * 650 * this.lastLongSlip;
      this.lastRpm = clamp(
        dtCfg.idleRpm + inGear * (dtCfg.redlineRpm - dtCfg.idleRpm - 600) + slipRev,
        dtCfg.idleRpm,
        dtCfg.redlineRpm,
      );
    }

    // Visual weight transfer pitch & roll derived from real longitudinal/lateral acceleration.
    const targetPitch = clamp((wantsBrake ? 0.055 : 0) - input.throttle * 0.032, -0.05, 0.07);
    const targetRoll = clamp(-lateralSpeed * 0.0085 - this.currentSteerRad * clamp(totalSpeed / 26, 0, 1) * 0.045, -0.075, 0.075);
    this.smoothBodyPitch += (targetPitch - this.smoothBodyPitch) * Math.min(1, 8 * fixedDeltaSeconds);
    this.smoothBodyRoll += (targetRoll - this.smoothBodyRoll) * Math.min(1, 8 * fixedDeltaSeconds);

    // 7. Rollover detection & last-valid track anchor tracking (ignores jumps & normal drifts!).
    this.scratchUp.set(0, 1, 0).applyQuaternion(this.currQuat);
    this.chassisUpY = this.scratchUp.y;
    const rc = VEHICLE_CONFIG.recovery;
    const contactCount =
      (this.wheelContacts[0] ? 1 : 0) +
      (this.wheelContacts[1] ? 1 : 0) +
      (this.wheelContacts[2] ? 1 : 0) +
      (this.wheelContacts[3] ? 1 : 0);
    const newSpeed = Math.hypot(nlv.x, nlv.y, nlv.z);
    const tiltedOver = this.chassisUpY < rc.tiltDotThreshold && newSpeed < rc.maxStuckSpeedMps;
    // Ignore momentary high-speed vertical launches; roof bounces / resting inverted count immediately.
    const airborneFast = contactCount === 0 && Math.abs(nlv.y) > 4.8;
    if (this.recoveryStabilizeTimerSec <= 0 && tiltedOver && !airborneFast) {
      this.rolloverTimerSec += fixedDeltaSeconds;
      this.isOverturned = this.rolloverTimerSec >= 0.15;
    } else {
      this.rolloverTimerSec = Math.max(0, this.rolloverTimerSec - fixedDeltaSeconds * 3.0);
      if (this.rolloverTimerSec <= 0.05) {
        this.isOverturned = false;
      }
    }

    if (this.chassisUpY >= 0.78 && contactCount >= 2) {
      const nearest = this.track.queryClosestXZ(nt.x, nt.z);
      if (nearest && Math.abs(nearest.signedLateral) <= this.track.halfWidth + 2.0) {
        this.lastValidTrackPos.set(nt.x, nt.y, nt.z);
        this.lastValidTrackYaw = Math.atan2(nearest.sample.tangent.x, nearest.sample.tangent.z);
        this.hasLastValidTrackPos = true;
      }
    }

    // Update debug raycast visuals if toggled on.
    if (this.debugGroup.visible) {
      this.updateDebugVisuals();
    }
  }

  public getInterpolatedPose(alpha: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const a = clamp(alpha, 0, 1);
    outPos.lerpVectors(this.prevPos, this.currPos, a);
    outQuat.slerpQuaternions(this.prevQuat, this.currQuat, a);
  }

  public getVisualState(
    alpha: number,
    headlightsOn: boolean,
  ): {
    chassisPosition: THREE.Vector3;
    chassisQuaternion: THREE.Quaternion;
    wheelSuspensionLengths: readonly [number, number, number, number];
    wheelSpinRadians: readonly [number, number, number, number];
    steerAngleRad: number;
    bodyPitchRad: number;
    bodyRollRad: number;
    braking: boolean;
    reversing: boolean;
    headlightsOn: boolean;
  } {
    this.getInterpolatedPose(alpha, this.visualPosScratch, this.visualQuatScratch);
    return {
      chassisPosition: this.visualPosScratch,
      chassisQuaternion: this.visualQuatScratch,
      wheelSuspensionLengths: this.wheelSuspLengths,
      wheelSpinRadians: this.wheelSpinRadians,
      steerAngleRad: this.currentSteerRad,
      bodyPitchRad: this.smoothBodyPitch,
      bodyRollRad: this.smoothBodyRoll,
      braking: this.isBraking,
      reversing: this.isReversing,
      headlightsOn,
    };
  }

  public getTelemetry(): VehicleTelemetry {
    return {
      speedMps: this.lastSpeedMps,
      speedKmh: this.lastSpeedMps * 3.6,
      forwardSpeedMps: this.lastForwardSpeed,
      lateralSpeedMps: this.lastLateralSpeed,
      gear: this.lastGear,
      engineRpm: Math.round(this.lastRpm),
      steeringAngleRad: this.currentSteerRad,
      steeringAngleDeg: Math.round((this.currentSteerRad * 180) / Math.PI * 10) / 10,
      surface: this.lastPrimarySurface,
      wheelSurfaces: [...this.wheelSurfaces] as [DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType, DrivingSurfaceType],
      wheelContacts: [...this.wheelContacts] as [boolean, boolean, boolean, boolean],
      wheelContactPoints: [
        this.wheelContacts[0] ? { ...this.wheelContactPoints[0] } : null,
        this.wheelContacts[1] ? { ...this.wheelContactPoints[1] } : null,
        this.wheelContacts[2] ? { ...this.wheelContactPoints[2] } : null,
        this.wheelContacts[3] ? { ...this.wheelContactPoints[3] } : null,
      ],
      wheelContactNormals: [
        { ...this.wheelContactNormals[0] },
        { ...this.wheelContactNormals[1] },
        { ...this.wheelContactNormals[2] },
        { ...this.wheelContactNormals[3] },
      ],
      wheelAngularVel: [...this.wheelAngularVel] as [number, number, number, number],
      suspensionTravel: this.wheelSuspLengths.map(
        (l) => Math.round((VEHICLE_CONFIG.wheels.suspensionRestLength - l) * 1000) / 1000,
      ) as [number, number, number, number],
      longitudinalSlip: Math.round(this.lastLongSlip * 100) / 100,
      lateralSlip: Math.round(this.lastLatSlip * 100) / 100,
      slipAngleDeg: Math.round(this.lastSlipAngleDeg * 10) / 10,
      driftIntensity: Math.round(this.smoothDriftIntensity * 100) / 100,
      isDrifting: this.isDrifting,
      handbrakeActive: this.handbrakeActive,
      throttleInput: this.lastThrottleInput,
      brakeInput: this.lastBrakeInput,
      braking: this.isBraking,
      reversing: this.isReversing,
      nitroRequested: this.nitroRequested,
      nitro: this.nitroSystem.getTelemetry(),
      isColliding: this.isColliding,
      lastCollisionImpulse: this.lastCollisionImpulse,
      collisionCount: this.collisionCount,
      fixedTimestep: this.lastDt,
      chassisUpY: Math.round(this.chassisUpY * 100) / 100,
      isOverturned: this.isOverturned,
      rolloverTimerSec: Math.round(this.rolloverTimerSec * 100) / 100,
      autoRecoveryCountdownSec: this.isOverturned
        ? Math.max(0, Math.round((VEHICLE_CONFIG.recovery.autoRecoverDelaySeconds - this.rolloverTimerSec) * 10) / 10)
        : 0,
      recoveryCount: this.recoveryCount,
      recoveryStabilizing: this.recoveryStabilizeTimerSec > 0,
      recoveryStabilizeRemainingSec: Math.round(this.recoveryStabilizeTimerSec * 100) / 100,
      position: {
        x: Math.round(this.currPos.x * 100) / 100,
        y: Math.round(this.currPos.y * 100) / 100,
        z: Math.round(this.currPos.z * 100) / 100,
      },
    };
  }

  public setDebugVisible(visible: boolean): void {
    this.debugGroup.visible = visible;
    if (visible) this.updateDebugVisuals();
  }

  public dispose(): void {
    const world = this.physics.getWorld();
    if (world) {
      if (this.controller) {
        world.removeVehicleController(this.controller);
      }
      if (this.chassisBody) {
        world.removeRigidBody(this.chassisBody);
      }
    }
    this.controller = null;
    this.chassisBody = null;
    this.chassisCollider = null;

    this.debugGroup.traverse((obj) => {
      if (obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.debugGroup.clear();
  }

  private computeStartPose(): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
    const sf = this.track.startFinish;
    const offset = VEHICLE_CONFIG.spawn.startOffsetMeters;
    const spawnX = sf.position.x + sf.tangent.x * offset;
    const spawnZ = sf.position.z + sf.tangent.z * offset;
    const groundY = Math.max(sf.position.y, this.terrain.getHeight(spawnX, spawnZ));
    const yaw = Math.atan2(sf.tangent.x, sf.tangent.z);
    return {
      position: new THREE.Vector3(spawnX, groundY + VEHICLE_CONFIG.spawn.spawnClearanceY, spawnZ),
      quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    };
  }

  private buildDebugVisuals(): void {
    const c = VEHICLE_CONFIG.chassis;
    const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(c.halfWidth * 2, c.halfHeight * 2, c.halfLength * 2));
    const boxMat = new THREE.LineBasicMaterial({ color: '#00ffd5' });
    this.debugChassisBox = new THREE.LineSegments(boxGeo, boxMat);
    this.debugGroup.add(this.debugChassisBox);

    this.debugRayLines = [];
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, -1, 0),
      ]);
      const mat = new THREE.LineBasicMaterial({ color: '#55ff88' });
      const line = new THREE.Line(geo, mat);
      this.debugRayLines.push(line);
      this.debugGroup.add(line);
    }
  }

  private updateDebugVisuals(): void {
    if (!this.controller || !this.debugChassisBox) return;
    this.debugChassisBox.position.copy(this.currPos);
    this.debugChassisBox.quaternion.copy(this.currQuat);

    for (let i = 0; i < 4; i++) {
      const line = this.debugRayLines[i];
      if (!line) continue;
      const hp = this.controller.wheelHardPoint(i);
      const cp = this.controller.wheelContactPoint(i);
      if (!hp) continue;
      const posAttr = line.geometry.attributes['position'];
      if (posAttr) {
        posAttr.setXYZ(0, hp.x, hp.y, hp.z);
        if (cp) {
          posAttr.setXYZ(1, cp.x, cp.y, cp.z);
          (line.material as THREE.LineBasicMaterial).color.set('#38ff8c');
        } else {
          posAttr.setXYZ(1, hp.x, hp.y - VEHICLE_CONFIG.wheels.suspensionRestLength - VEHICLE_CONFIG.wheels.radius, hp.z);
          (line.material as THREE.LineBasicMaterial).color.set('#ff5c5c');
        }
        posAttr.needsUpdate = true;
      }
    }
  }
}
