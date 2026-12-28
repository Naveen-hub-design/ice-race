import * as THREE from 'three';
import { resolveAIDriverTuning } from '@/ai/AIDifficulty';
import { AIDriver, type AIOpponentProximity } from '@/ai/AIDriver';
import { AIRacingLine } from '@/ai/AIRacingLine';
import {
  AI_ROSTER,
  type AIDifficultyId,
  type GridSlot,
} from '@/config/raceConfig';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import {
  resolveVehiclePhysicsProfile,
  type ResolvedVehiclePhysicsProfile,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import type { Disposable } from '@/core/Disposable';
import type { HeadlightRigSpec } from '@/environment/AlpineWorldScene';
import { LapTracker } from '@/gameplay/LapTracker';
import type { RacerStandingInput } from '@/gameplay/RaceManager';
import { COLLISION_LAYERS, makeCollisionGroups } from '@/physics/ColliderBuilder';
import type { PhysicsEngine } from '@/physics/PhysicsEngine';
import { classifyDrivingSurface } from '@/physics/SurfaceClassifier';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';
import type { TrackSpline } from '@/track/TrackSpline';
import { RallyTruckModel } from '@/vehicles/RallyTruckModel';
import { clamp, lerp } from '@/utils/math';

interface AIRacerInstance {
  driver: AIDriver;
  model: RallyTruckModel;
  profile: ResolvedVehiclePhysicsProfile;
  lapTracker: LapTracker;
  body: import('@dimforge/rapier3d-compat').RigidBody;
  collider: import('@dimforge/rapier3d-compat').Collider;
  prevPos: THREE.Vector3;
  currPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currQuat: THREE.Quaternion;
  yawRad: number;
  speedMps: number;
  steerRad: number;
  wheelSpin: number;
  bodyRoll: number;
  bodyPitch: number;
  braking: boolean;
  reversing: boolean;
  trackT: number;
  signedLateral: number;
  surfaceGrip: number;
  overtaking: boolean;
  recovering: boolean;
  spawnSlot: GridSlot;
}

export interface AITelemetrySummary {
  count: number;
  avgSpeedKmh: number;
  overtakingCount: number;
  recoveringCount: number;
}

/**
 * Manages 0..5 autonomous AI racing opponents backed by real Rapier 3D
 * rigid-body collision physics (so AI physically collides with player & peers),
 * existing LapTracker progression, and distinct RallyTruckModel liveries.
 */
export class AIRacingManager implements Disposable {
  public readonly group = new THREE.Group();
  public readonly racingLine: AIRacingLine;

  private readonly physics: PhysicsEngine;
  private readonly track: TrackSpline;
  private readonly terrain: AlpineTerrain;
  private readonly headlightSpec: HeadlightRigSpec;
  private readonly registerShadowMaterial?: (mat: THREE.MeshStandardMaterial) => void;
  private racers: AIRacerInstance[] = [];
  private proximityScratch: AIOpponentProximity[] = [];

  private readonly interpPos = new THREE.Vector3();
  private readonly interpQuat = new THREE.Quaternion();
  private readonly upScratch = new THREE.Vector3(0, 1, 0);
  private readonly resetQuatScratch = new THREE.Quaternion();
  private readonly positionsScratch: Array<{ x: number; z: number }> = [];

  constructor(
    physics: PhysicsEngine,
    track: TrackSpline,
    terrain: AlpineTerrain,
    headlightSpec: HeadlightRigSpec,
    registerShadowMaterial?: (mat: THREE.MeshStandardMaterial) => void,
  ) {
    this.physics = physics;
    this.track = track;
    this.terrain = terrain;
    this.headlightSpec = headlightSpec;
    this.registerShadowMaterial = registerShadowMaterial;
    this.racingLine = new AIRacingLine(track, terrain);
    this.group.name = 'AIRacingOpponentsGroup';
  }

  public get count(): number {
    return this.racers.length;
  }

  public getOpponentPositionsXZ(): ReadonlyArray<{ x: number; z: number }> {
    this.positionsScratch.length = this.racers.length;
    for (let i = 0; i < this.racers.length; i++) {
      const p = this.racers[i]!.currPos;
      const entry = this.positionsScratch[i];
      if (entry) {
        entry.x = p.x;
        entry.z = p.z;
      } else {
        this.positionsScratch[i] = { x: p.x, z: p.z };
      }
    }
    return this.positionsScratch;
  }

  public spawnOpponents(
    count: number,
    difficulty: AIDifficultyId,
    gridSlots: readonly GridSlot[],
  ): void {
    this.clearOpponents();
    const rapier = this.physics.getRapier();
    const world = this.physics.getWorld();
    if (!rapier || !world || count <= 0) return;

    const clampedCount = Math.max(0, Math.min(AI_ROSTER.length, count));
    const c = VEHICLE_CONFIG.chassis;
    const volume = c.halfWidth * 2 * c.halfHeight * 2 * c.halfLength * 2;

    for (let i = 0; i < clampedCount; i++) {
      const identity = AI_ROSTER[i]!;
      const slot = gridSlots[i + 1] ?? gridSlots[0]!;
      const tuning = resolveAIDriverTuning(difficulty, identity);
      const driver = new AIDriver(identity, tuning, i);
      driver.reset(slot.lateralOffset);

      const variants: ReadonlyArray<VehicleVariantId> = [
        'apex-x',
        'frost-blade',
        'glacier-titan',
      ];
      const variantId = variants[i % variants.length]!;
      const profile = resolveVehiclePhysicsProfile(variantId);
      const density = profile.massKg / volume;
      const model = new RallyTruckModel(
        this.headlightSpec,
        this.registerShadowMaterial,
        identity.livery,
        { isAI: true, variantId },
      );
      model.root.name = `AIOpponent_${identity.id}`;
      this.group.add(model.root);

      const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slot.yawRad);
      const spawnY = slot.y + 0.92;
      const bodyDesc = rapier.RigidBodyDesc.dynamic()
        .setTranslation(slot.x, spawnY, slot.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinearDamping(0.32)
        .setAngularDamping(2.8)
        .lockRotations() // Keep AI upright cleanly against curb/berm bumps; pitch/roll animated visually
        .setCanSleep(false)
        .setCcdEnabled(true);
      const body = world.createRigidBody(bodyDesc);
      const colliderDesc = rapier.ColliderDesc.cuboid(c.halfWidth, c.halfHeight, c.halfLength)
        .setDensity(density)
        .setFriction(0.24)
        .setRestitution(0.14)
        .setCollisionGroups(
          makeCollisionGroups(
            COLLISION_LAYERS.VEHICLE,
            COLLISION_LAYERS.VEHICLE | COLLISION_LAYERS.BOUNDARY | COLLISION_LAYERS.OBSTACLE,
          ),
        );
      const collider = world.createCollider(colliderDesc, body);

      const lapTracker = new LapTracker(this.track);
      lapTracker.update(slot.x, slot.z, 0, false);
      const instance: AIRacerInstance = {
        driver,
        model,
        profile,
        lapTracker,
        body,
        collider,
        prevPos: new THREE.Vector3(slot.x, spawnY, slot.z),
        currPos: new THREE.Vector3(slot.x, spawnY, slot.z),
        prevQuat: quat.clone(),
        currQuat: quat.clone(),
        yawRad: slot.yawRad,
        speedMps: 0,
        steerRad: 0,
        wheelSpin: 0,
        bodyRoll: 0,
        bodyPitch: 0,
        braking: false,
        reversing: false,
        trackT: slot.t,
        signedLateral: slot.lateralOffset,
        surfaceGrip: 1.0,
        overtaking: false,
        recovering: false,
        spawnSlot: slot,
      };
      this.racers.push(instance);
      model.applyState({
        chassisPosition: instance.currPos,
        chassisQuaternion: instance.currQuat,
        wheelSuspensionLengths: [0.46, 0.46, 0.46, 0.46],
        wheelSpinRadians: [0, 0, 0, 0],
        steerAngleRad: 0,
        bodyPitchRad: 0,
        bodyRollRad: 0,
        braking: false,
        reversing: false,
        headlightsOn: true,
      });
    }
  }

  public resetToGrid(): void {
    for (const r of this.racers) {
      const s = r.spawnSlot;
      const y = s.y + 0.92;
      this.resetQuatScratch.setFromAxisAngle(this.upScratch, s.yawRad);
      r.body.setTranslation({ x: s.x, y, z: s.z }, true);
      r.body.setRotation({ x: this.resetQuatScratch.x, y: this.resetQuatScratch.y, z: this.resetQuatScratch.z, w: this.resetQuatScratch.w }, true);
      r.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      r.body.resetForces(true);
      r.prevPos.set(s.x, y, s.z);
      r.currPos.set(s.x, y, s.z);
      r.prevQuat.copy(this.resetQuatScratch);
      r.currQuat.copy(this.resetQuatScratch);
      r.yawRad = s.yawRad;
      r.speedMps = 0;
      r.steerRad = 0;
      r.bodyRoll = 0;
      r.bodyPitch = 0;
      r.braking = false;
      r.reversing = false;
      r.trackT = s.t;
      r.signedLateral = s.lateralOffset;
      r.driver.reset(s.lateralOffset);
      r.lapTracker.reset(false);
    }
  }

  public step(
    fixedDt: number,
    elapsedSeconds: number,
    racingActive: boolean,
    playerInfo: { x: number; z: number; forwardX: number; forwardZ: number; speedMps: number; trackT: number; signedLateral: number },
  ): void {
    if (this.racers.length === 0) return;

    // Build shared proximity array once (reused across all AI drivers, zero per-driver allocs).
    this.proximityScratch.length = 0;
    this.proximityScratch.push({
      id: 'player',
      x: playerInfo.x,
      z: playerInfo.z,
      forwardX: playerInfo.forwardX,
      forwardZ: playerInfo.forwardZ,
      speedMps: playerInfo.speedMps,
      trackT: playerInfo.trackT,
      signedLateral: playerInfo.signedLateral,
    });
    for (const r of this.racers) {
      this.proximityScratch.push({
        id: r.driver.identity.id,
        x: r.currPos.x,
        z: r.currPos.z,
        forwardX: Math.sin(r.yawRad),
        forwardZ: Math.cos(r.yawRad),
        speedMps: r.speedMps,
        trackT: r.trackT,
        signedLateral: r.signedLateral,
      });
    }

    for (const r of this.racers) {
      r.prevPos.copy(r.currPos);
      r.prevQuat.copy(r.currQuat);

      const t = r.body.translation();
      const closest = this.track.queryClosestXZ(t.x, t.z) ?? this.track.exactClosestXZ(t.x, t.z);
      r.trackT = closest.sample.t;
      r.signedLateral = closest.signedLateral;

      // Ground height following keeps AI locked neatly to track/terrain elevation without flipping.
      const groundY = Math.max(closest.sample.position.y + 0.16, this.terrain.getHeight(t.x, t.z));
      const targetY = groundY + 0.92;

      if (!racingActive) {
        r.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        r.body.setTranslation({ x: t.x, y: targetY, z: t.z }, true);
        r.speedMps = 0;
        r.braking = true;
        r.reversing = false;
        r.currPos.set(t.x, targetY, t.z);
        continue;
      }

      const surf = classifyDrivingSurface(t.x, t.z, this.track, this.terrain);
      const surfParams = r.profile.surfaceTable[surf];
      r.surfaceGrip = clamp(surfParams.longitudinalGrip / 2.25, 0.35, 1.12);

      const distToPlayer = Math.hypot(t.x - playerInfo.x, t.z - playerInfo.z);
      const fx = Math.sin(r.yawRad);
      const fz = Math.cos(r.yawRad);

      const decision = r.driver.update(
        fixedDt,
        elapsedSeconds,
        t.x,
        t.z,
        fx,
        fz,
        r.speedMps,
        r.trackT,
        r.signedLateral,
        r.surfaceGrip,
        this.racingLine,
        this.proximityScratch,
        distToPlayer > 180,
      );

      // Smooth steering & physics-compatible yaw rate scaled by surface grip & vehicle variant.
      const targetSteer = decision.steer * lerp(r.profile.steeringMaxLowRad, r.profile.steeringMaxHighRad, clamp(r.speedMps / 35, 0, 1));
      r.steerRad += (targetSteer - r.steerRad) * Math.min(1, r.profile.steerResponseRate * fixedDt);

      const lv = r.body.linvel();
      const fwdSpd = lv.x * fx + lv.z * fz;
      const turnDir = fwdSpd >= -0.4 ? 1 : -1;
      const turnAuthority = clamp(Math.abs(fwdSpd) / 5.0, 0.25, 1.0) * lerp(0.85, 1.08, r.surfaceGrip) * r.profile.handlingScale;
      r.yawRad += r.steerRad * turnAuthority * turnDir * 2.15 * fixedDt;

      const nfx = Math.sin(r.yawRad);
      const nfz = Math.cos(r.yawRad);
      const rightX = nfz;
      const rightZ = -nfx;

      // Combine engine thrust / braking / surface drag onto Rapier dynamic body velocity.
      // Vehicle variant physics (accelScale / massRatio, maxSpeedMps) stay strictly separate from AI difficulty!
      let newFwd = fwdSpd;
      if (decision.recovering) {
        newFwd = Math.max(-7.5, fwdSpd - 8.5 * fixedDt);
      } else {
        const variantAccel = r.profile.accelScale / r.profile.massRatio;
        const accel = decision.throttle * 14.2 * r.driver.tuning.accelerationScale * variantAccel * lerp(0.62, 1.0, r.surfaceGrip);
        const decel = decision.brake * 18.0 * lerp(0.52, 1.0, r.surfaceGrip);
        const drag = (surfParams.rollingResistance * 18 + Math.abs(fwdSpd) * 0.045) * fwdSpd;
        newFwd += (accel - decel - drag) * fixedDt;
        newFwd = clamp(newFwd, -8.0, Math.min(46.0, r.profile.maxSpeedMps * 0.92));
      }

      // Authentic icy lateral slide damping: polished ice drifts noticeably wider than snow!
      const currLat = lv.x * rightX + lv.z * rightZ;
      const latGrip = lerp(1.55, 6.2, r.surfaceGrip) * r.profile.stabilityDampingScale;
      const newLat = currLat * Math.exp(-latGrip * fixedDt);

      // Gentle vertical spring clamping prevents floating on downhill crests or tunneling uphill.
      const vy = clamp((targetY - t.y) * 14.0, -8, 8);
      r.body.setLinvel(
        {
          x: nfx * newFwd + rightX * newLat,
          y: vy,
          z: nfz * newFwd + rightZ * newLat,
        },
        true,
      );

      r.currQuat.setFromAxisAngle(this.upScratch, r.yawRad);
      r.body.setRotation(
        { x: r.currQuat.x, y: r.currQuat.y, z: r.currQuat.z, w: r.currQuat.w },
        true,
      );
      r.currPos.set(t.x, t.y, t.z);
      r.speedMps = Math.hypot(nfx * newFwd + rightX * newLat, nfz * newFwd + rightZ * newLat);
      r.wheelSpin += (newFwd / VEHICLE_CONFIG.wheels.radius) * fixedDt;
      r.braking = decision.brake > 0.15 && fwdSpd > 1.0;
      r.reversing = decision.recovering || fwdSpd < -0.5;
      r.overtaking = decision.overtaking;
      r.recovering = decision.recovering;
      r.bodyRoll += (clamp(-r.steerRad * clamp(r.speedMps / 22, 0, 1) * 0.085, -0.08, 0.08) - r.bodyRoll) * Math.min(1, 8 * fixedDt);
      r.bodyPitch += (clamp((r.braking ? 0.045 : 0) - decision.throttle * 0.025, -0.04, 0.06) - r.bodyPitch) * Math.min(1, 8 * fixedDt);

      r.lapTracker.update(t.x, t.z, fixedDt, true, nfx, nfz, r.speedMps);
    }
  }

  public syncVisuals(alpha: number, headlightsOn: boolean, cameraPos?: THREE.Vector3): void {
    const a = clamp(alpha, 0, 1);
    for (const r of this.racers) {
      this.interpPos.lerpVectors(r.prevPos, r.currPos, a);
      this.interpQuat.slerpQuaternions(r.prevQuat, r.currQuat, a);
      if (cameraPos) {
        r.model.setDistanceLod(this.interpPos.distanceTo(cameraPos));
      }
      r.model.applyState({
        chassisPosition: this.interpPos,
        chassisQuaternion: this.interpQuat,
        wheelSuspensionLengths: [0.46, 0.46, 0.46, 0.46],
        wheelSpinRadians: [r.wheelSpin, r.wheelSpin, r.wheelSpin, r.wheelSpin],
        steerAngleRad: r.steerRad,
        bodyPitchRad: r.bodyPitch,
        bodyRollRad: r.bodyRoll,
        braking: r.braking,
        reversing: r.reversing,
        headlightsOn,
      });
    }
  }

  public getStandingInputs(): RacerStandingInput[] {
    return this.racers.map((r) => {
      const lt = r.lapTracker.getTelemetry();
      return {
        id: r.driver.identity.id,
        name: r.driver.identity.name,
        isPlayer: false,
        color: r.driver.identity.livery.bodyColor,
        lapsCompleted: lt.lapsCompleted,
        checkpointsPassed: lt.checkpointsPassed,
        totalCheckpoints: lt.totalCheckpoints,
        progress: lt.progress,
        bestLapSeconds: lt.bestLapSeconds,
        totalRaceTimeSeconds: null,
        finished: false,
        finishOrder: null,
      };
    });
  }

  public getNearestOpponentInfo(playerX: number, playerZ: number, playerFwdX: number, playerFwdZ: number): {
    label: string;
    distMeters: number;
    ahead: boolean;
    side: number;
  } | null {
    let bestDist = Infinity;
    let best: { label: string; distMeters: number; ahead: boolean; side: number } | null = null;
    for (const r of this.racers) {
      const dx = r.currPos.x - playerX;
      const dz = r.currPos.z - playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < bestDist && dist < 85) {
        bestDist = dist;
        const along = dx * playerFwdX + dz * playerFwdZ;
        const rightX = -playerFwdZ;
        const rightZ = playerFwdX;
        const side = dx * rightX + dz * rightZ;
        best = {
          label: r.driver.identity.name,
          distMeters: Math.round(dist),
          ahead: along >= 0,
          side: clamp(side / 12, -1, 1),
        };
      }
    }
    return best;
  }

  public getTelemetry(): AITelemetrySummary {
    if (this.racers.length === 0) {
      return { count: 0, avgSpeedKmh: 0, overtakingCount: 0, recoveringCount: 0 };
    }
    let sumSpeed = 0;
    let overtakingCount = 0;
    let recoveringCount = 0;
    for (const r of this.racers) {
      sumSpeed += r.speedMps * 3.6;
      if (r.overtaking) overtakingCount++;
      if (r.recovering) recoveringCount++;
    }
    return {
      count: this.racers.length,
      avgSpeedKmh: Math.round((sumSpeed / this.racers.length) * 10) / 10,
      overtakingCount,
      recoveringCount,
    };
  }

  public clearOpponents(): void {
    const world = this.physics.getWorld();
    for (const r of this.racers) {
      this.group.remove(r.model.root);
      r.model.dispose();
      if (world) {
        world.removeRigidBody(r.body);
      }
    }
    this.racers = [];
  }

  public dispose(): void {
    this.clearOpponents();
  }
}
