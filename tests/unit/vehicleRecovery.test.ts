import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALPINE_WORLD_CONFIG, ATMOSPHERE_PRESETS } from '@/config/environmentConfig';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import { WEATHER_PRESETS } from '@/config/weatherConfig';
import type { VehicleVariantId } from '@/config/vehiclesCatalog';
import { Logger } from '@/core/Logger';
import { LapTracker } from '@/gameplay/LapTracker';
import { buildWorldColliderBundle, COLLISION_LAYERS, makeCollisionGroups } from '@/physics/ColliderBuilder';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import { VehiclePhysics } from '@/physics/VehiclePhysics';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { buildAlpineTrack } from '@/track/TrackBuilder';
import { TrackSpline } from '@/track/TrackSpline';

const DT = 1 / 60;
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const THROTTLE = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const STEER_LEFT = { throttle: 0.8, brake: 0, steer: 1, handbrake: false, nitroRequested: false };
const BRAKE = { throttle: 0, brake: 1, steer: 0, handbrake: false, nitroRequested: false };

async function createRig() {
  const physics = new PhysicsEngine(new Logger('error'));
  await physics.initialize();
  const track = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
  const colliders = buildWorldColliderBundle(terrain, track, [
    { kind: 'rock', x: track.startFinish.position.x, y: track.startFinish.position.y, z: track.startFinish.position.z, radius: 2.0, height: 2.5 },
  ]);
  const vp = new VehiclePhysics(physics, track, terrain, colliders);
  await vp.initialize();
  // Step once so Rapier broadphase BVH is populated before castRay/overlap checks.
  vp.step(DT, IDLE);
  return { physics, track, terrain, vp };
}

describe('Vehicle Rollover Detection & Safe Recovery System', () => {
  it('verifies visual TrackBuilder winding faces upward matching physics trackDeck collider', () => {
    const track = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
    const tb = buildAlpineTrack(track, ATMOSPHERE_PRESETS['golden-sunset']);
    const tNorm = tb.trackMesh.geometry.attributes['normal']!;
    let up = 0;
    let down = 0;
    for (let i = 0; i < tNorm.count; i++) {
      if (tNorm.getY(i) > 0) up++;
      else down++;
    }
    tb.dispose();
    expect(up).toBeGreaterThan(0);
    expect(down).toBe(0);
  });

  it('recovers all 3 vehicles from left/right side, upside-down, barrier, banked turn, and AI-overlap scenarios across snow/ice/weather with 2s stability', async () => {
    const { physics, track, vp } = await createRig();
    const rapier = physics.getRapier()!;
    const world = physics.getWorld()!;
    const variants: VehicleVariantId[] = ['apex-x', 'frost-blade', 'glacier-titan'];
    const lapTracker = new LapTracker(track);

    // Spawn a real dynamic AI obstacle collider at Checkpoint 1 centerline to verify shape-overlap avoidance.
    const cp1 = track.checkpoints[1]!;
    const aiBody = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(cp1.position.x, cp1.position.y + 1.1, cp1.position.z)
        .lockRotations(),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(1.04, 0.59, 2.3).setCollisionGroups(
        makeCollisionGroups(COLLISION_LAYERS.VEHICLE, COLLISION_LAYERS.VEHICLE),
      ),
      aiBody,
    );
    world.propagateModifiedBodyPositionsToColliders();

    for (const vid of variants) {
      vp.applyVehicleVariant(vid);
      vp.setWeatherModifiers(1, 1);
      vp.resetToStart();
      lapTracker.reset(false);

      // Advance past Checkpoint 1 so real lap/timer/checkpoint progress exists before rollover.
      const yaw = Math.atan2(cp1.tangent.x, cp1.tangent.z);
      vp.teleport(
        new THREE.Vector3(cp1.position.x + cp1.right.x * 3.8, cp1.position.y + 1.65, cp1.position.z + cp1.right.z * 3.8),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      );
      for (let i = 0; i < 20; i++) {
        vp.step(DT, IDLE);
        const p = vp.getTelemetry().position;
        lapTracker.update(p.x, p.z, DT, true);
      }
      const beforeLap = lapTracker.getTelemetry();
      expect(beforeLap.checkpointsPassed).toBeGreaterThanOrEqual(1);
      expect(beforeLap.lapTimeSeconds).toBeGreaterThan(0.2);

      // Test left side, right side, and upside-down
      for (const roll of [-Math.PI / 2, Math.PI / 2, Math.PI]) {
        // Wait for any prior 0.9s stabilization window to expire naturally before flipping.
        if (vp.getTelemetry().recoveryStabilizing) {
          for (let i = 0; i < 65; i++) vp.step(DT, IDLE);
          expect(vp.getTelemetry().recoveryStabilizing).toBe(false);
        }
        vp.setChassisOrientation(0, roll, yaw);
        for (let i = 0; i < 35; i++) vp.step(DT, IDLE);
        expect(vp.getTelemetry().isOverturned).toBe(true);
        expect(vp.getTelemetry().chassisUpY).toBeLessThan(VEHICLE_CONFIG.recovery.tiltDotThreshold);

        const res = vp.recoverToSafePose([{ x: cp1.position.x, z: cp1.position.z }]);
        expect(res.ok).toBe(true);
        const diag0 = vp.getRecoveryDiagnostics();
        expect(diag0.chassisUpY).toBeGreaterThan(0.98);
        expect(Math.hypot(diag0.linearVelocity.x, diag0.linearVelocity.y, diag0.linearVelocity.z)).toBeLessThan(0.05);
        expect(Math.hypot(diag0.angularVelocity.x, diag0.angularVelocity.y, diag0.angularVelocity.z)).toBeLessThan(0.05);
        expect(diag0.groundHitY).not.toBeNull();
        expect(diag0.clearanceAboveGround!).toBeGreaterThan(0.45);
        expect(diag0.wheelContacts.filter(Boolean).length).toBe(4);
        expect(diag0.stabilizeRemainingSec).toBeGreaterThan(0.5);

        const distFromAi = Math.hypot(res.position.x - cp1.position.x, res.position.z - cp1.position.z);
        expect(distFromAi).toBeGreaterThanOrEqual(VEHICLE_CONFIG.recovery.vehicleClearanceRadius - 0.15);

        // Next physics step must NOT trigger fake collision impulse from stale prevVelocity!
        vp.step(DT, IDLE);
        expect(vp.getTelemetry().isColliding).toBe(false);
        expect(vp.getTelemetry().recoveryStabilizing).toBe(true);
      }

      // 2-second stability test on the banked alpine hairpin (sample 172, outer edge lat=+6.0m) in heavy snow
      vp.setWeatherModifiers(WEATHER_PRESETS['heavy-snow'].gripScale, WEATHER_PRESETS['heavy-snow'].powderDragScale);
      const banked = track.samples[172]!;
      const bYaw = Math.atan2(banked.tangent.x, banked.tangent.z);
      vp.teleport(
        new THREE.Vector3(banked.position.x + banked.right.x * 6.0, banked.position.y + 1.4, banked.position.z + banked.right.z * 6.0),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bYaw),
      );
      vp.setChassisOrientation(0, Math.PI / 2, bYaw);
      for (let i = 0; i < 30; i++) vp.step(DT, IDLE);
      const bankRec = vp.recoverToSafePose([]);
      expect(bankRec.ok).toBe(true);
      const bDiag0 = vp.getRecoveryDiagnostics();
      expect(bDiag0.clearanceAboveGround!).toBeGreaterThan(0.42);
      // Step 120 ticks (2 full seconds) -> stabilization expires & vehicle stays upright above surface!
      for (let i = 0; i < 120; i++) vp.step(DT, IDLE);
      const bDiag2s = vp.getRecoveryDiagnostics();
      expect(bDiag2s.chassisUpY).toBeGreaterThan(0.95);
      expect(bDiag2s.isOverturned).toBe(false);
      expect(bDiag2s.stabilizeRemainingSec).toBe(0);
      expect(bDiag2s.clearanceAboveGround!).toBeGreaterThan(0.32);
      expect(bDiag2s.wheelContacts.filter(Boolean).length).toBe(4);

      // Rough ice recovery & 5 repeated consecutive recoveries near outer barrier
      vp.setWeatherModifiers(WEATHER_PRESETS.blizzard.gripScale, WEATHER_PRESETS.blizzard.powderDragScale);
      const iceSample = track.samples[88]!;
      const iYaw = Math.atan2(iceSample.tangent.x, iceSample.tangent.z);
      for (let r = 0; r < 5; r++) {
        vp.teleport(
          new THREE.Vector3(iceSample.position.x + iceSample.right.x * 8.1, iceSample.position.y + 1.0, iceSample.position.z + iceSample.right.z * 8.1),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), iYaw),
        );
        vp.setChassisOrientation(0, r % 2 === 0 ? Math.PI : -Math.PI / 2, iYaw);
        const rr = vp.recoverToSafePose([]);
        expect(rr.ok).toBe(true);
        const rd = vp.getRecoveryDiagnostics();
        expect(rd.chassisUpY).toBeGreaterThan(0.98);
        expect(rd.clearanceAboveGround!).toBeGreaterThan(0.4);
      }

      // Immediately accelerate, steer, and brake cleanly after recovery
      for (let i = 0; i < 130; i++) vp.step(DT, THROTTLE);
      const accelSpeed = vp.getTelemetry().speedKmh;
      expect(accelSpeed).toBeGreaterThan(22);

      for (let i = 0; i < 30; i++) vp.step(DT, STEER_LEFT);
      expect(Math.abs(vp.getTelemetry().steeringAngleDeg)).toBeGreaterThan(5);

      for (let i = 0; i < 50; i++) vp.step(DT, BRAKE);
      expect(vp.getTelemetry().speedKmh).toBeLessThan(accelSpeed);

      // LapTracker state was never wiped by vehicle recovery!
      const afterLap = lapTracker.getTelemetry();
      expect(afterLap.checkpointsPassed).toBe(beforeLap.checkpointsPassed);
      expect(afterLap.currentLap).toBe(beforeLap.currentLap);
      expect(afterLap.lapTimeSeconds).toBeGreaterThanOrEqual(beforeLap.lapTimeSeconds);
    }

    vp.dispose();
    physics.dispose();
  });

  it('rejects airborne jumps from rollover timer and triggers blizzard auto-recovery only when grounded/wedged', async () => {
    const { physics, track, vp } = await createRig();
    const sf = track.startFinish;
    const yaw = Math.atan2(sf.tangent.x, sf.tangent.z);

    vp.teleport(new THREE.Vector3(sf.position.x, sf.position.y + 18, sf.position.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    vp.setChassisOrientation(0.2, Math.PI * 0.6, yaw);
    for (let i = 0; i < 12; i++) vp.step(DT, IDLE);
    expect(vp.getTelemetry().rolloverTimerSec).toBeLessThan(0.25);

    vp.setWeatherModifiers(WEATHER_PRESETS.blizzard.gripScale, WEATHER_PRESETS.blizzard.powderDragScale);
    vp.resetToStart();
    vp.setChassisOrientation(0, Math.PI, yaw);
    const neededTicks = Math.ceil((VEHICLE_CONFIG.recovery.autoRecoverDelaySeconds + 0.4) / DT);
    for (let i = 0; i < neededTicks; i++) vp.step(DT, IDLE);
    expect(vp.getTelemetry().rolloverTimerSec).toBeGreaterThanOrEqual(VEHICLE_CONFIG.recovery.autoRecoverDelaySeconds);
    expect(vp.getTelemetry().isOverturned).toBe(true);

    const rec = vp.recoverToSafePose([]);
    expect(rec.ok).toBe(true);
    expect(vp.getTelemetry().chassisUpY).toBeGreaterThan(0.98);
    expect(vp.getTelemetry().isOverturned).toBe(false);

    vp.dispose();
    physics.dispose();
  });
});
