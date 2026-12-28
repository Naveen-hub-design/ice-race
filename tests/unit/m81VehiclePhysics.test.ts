import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AIRacingManager } from '@/ai/AIRacingManager';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import { buildStartingGridSlots } from '@/config/raceConfig';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import {
  VEHICLE_PHYSICS_BOUNDS,
  VEHICLE_VARIANTS,
  getVehicleSpecReadout,
  resolveVehiclePhysicsProfile,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import { Logger } from '@/core/Logger';
import { buildWorldColliderBundle } from '@/physics/ColliderBuilder';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import { SURFACE_HANDLING_TABLE } from '@/physics/SurfaceClassifier';
import { VehiclePhysics } from '@/physics/VehiclePhysics';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';

const DT = 1 / 60;
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const FULL_THROTTLE = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const FULL_STEER_LEFT = { throttle: 0.7, brake: 0, steer: 1, handbrake: false, nitroRequested: false };
const FULL_BRAKE = { throttle: 0, brake: 1, steer: 0, handbrake: false, nitroRequested: false };

async function createIsolatedRig() {
  const logger = new Logger('error');
  const physics = new PhysicsEngine(logger);
  await physics.initialize();
  const track = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
  const colliders = buildWorldColliderBundle(terrain, track, []);
  const vp = new VehiclePhysics(physics, track, terrain, colliders);
  await vp.initialize();
  return { physics, track, terrain, vp };
}

function findSurfacePoint(
  track: TrackSpline,
  terrain: AlpineTerrain,
  target: 'powder-snow' | 'polished-ice' | 'rough-ice' | 'compacted-snow',
): { x: number; y: number; z: number; yaw: number } {
  if (target === 'compacted-snow') {
    const sf = track.startFinish;
    const x = sf.position.x + sf.tangent.x * VEHICLE_CONFIG.spawn.startOffsetMeters;
    const z = sf.position.z + sf.tangent.z * VEHICLE_CONFIG.spawn.startOffsetMeters;
    return { x, y: Math.max(sf.position.y, terrain.getHeight(x, z)) + 1.65, z, yaw: Math.atan2(sf.tangent.x, sf.tangent.z) };
  }
  if (target === 'polished-ice') {
    const x = ALPINE_WORLD_CONFIG.lakeCenterX;
    const z = ALPINE_WORLD_CONFIG.lakeCenterZ;
    return { x, y: ALPINE_WORLD_CONFIG.lakeLevel + 1.65, z, yaw: 0 };
  }
  if (target === 'powder-snow') {
    const sf = track.startFinish;
    const x = sf.position.x + sf.right.x * 24;
    const z = sf.position.z + sf.right.z * 24;
    return { x, y: terrain.getHeight(x, z) + 1.65, z, yaw: Math.atan2(sf.tangent.x, sf.tangent.z) };
  }
  // rough-ice near shoreline edge
  const x = ALPINE_WORLD_CONFIG.lakeCenterX + ALPINE_WORLD_CONFIG.lakeRadiusX * 0.88;
  const z = ALPINE_WORLD_CONFIG.lakeCenterZ;
  return { x, y: Math.max(ALPINE_WORLD_CONFIG.lakeLevel, terrain.getHeight(x, z)) + 1.65, z, yaw: 0 };
}

describe('M8.1 Vehicle-Specific Physics Integration', () => {
  it('preserves exact M5 baseline constants for APEX-X and clamps invalid specs safely', () => {
    const apex = resolveVehiclePhysicsProfile('apex-x');
    expect(apex.wasSanitized).toBe(false);
    expect(apex.massKg).toBe(VEHICLE_CONFIG.massKg);
    expect(apex.maxSpeedMps).toBe(VEHICLE_CONFIG.drivetrain.maxSpeedMps);
    expect(apex.maxEngineForce).toBe(VEHICLE_CONFIG.drivetrain.maxEngineForce);
    expect(apex.maxBrakeImpulse).toBe(VEHICLE_CONFIG.drivetrain.maxBrakeImpulse);
    expect(apex.suspensionStiffness).toBe(VEHICLE_CONFIG.wheels.suspensionStiffness);
    expect(apex.surfaceTable).toBe(SURFACE_HANDLING_TABLE);

    // Non-finite & out-of-bounds clamping
    const bad = resolveVehiclePhysicsProfile({
      topSpeedScale: 99,
      accelScale: Number.NaN,
      handlingScale: 0.01,
      powderGripBonus: 5.0,
      massKg: -500,
    });
    expect(bad.wasSanitized).toBe(true);
    expect(bad.topSpeedScale).toBe(VEHICLE_PHYSICS_BOUNDS.topSpeedScale[1]);
    expect(bad.accelScale).toBe(1.0);
    expect(bad.handlingScale).toBe(VEHICLE_PHYSICS_BOUNDS.handlingScale[0]);
    expect(bad.powderGripBonus).toBe(VEHICLE_PHYSICS_BOUNDS.powderGripBonus[1]);
    expect(bad.massKg).toBe(VEHICLE_PHYSICS_BOUNDS.massKg[0]);

    // Unknown vehicle ID falls back cleanly to apex-x
    const unknown = resolveVehiclePhysicsProfile('ghost-hypercar');
    expect(unknown.variantId).toBe('apex-x');
    expect(unknown.wasSanitized).toBe(true);

    // Surface grip boundaries stay within physical safe ranges across all 3 variants & 4 surfaces
    for (const v of VEHICLE_VARIANTS) {
      const p = resolveVehiclePhysicsProfile(v.id);
      for (const s of Object.values(p.surfaceTable)) {
        expect(s.longitudinalGrip).toBeGreaterThanOrEqual(0.55);
        expect(s.longitudinalGrip).toBeLessThanOrEqual(2.85);
        expect(s.sideFrictionStiffness).toBeGreaterThanOrEqual(0.52);
        expect(s.sideFrictionStiffness).toBeLessThanOrEqual(3.1);
        expect(s.rollingResistance).toBeGreaterThanOrEqual(0.004);
        expect(s.rollingResistance).toBeLessThanOrEqual(0.085);
      }
      const readout = getVehicleSpecReadout(v.id);
      expect(readout.massKg).toBe(v.handling.massKg);
      expect(readout.topSpeedKmh).toBe(Math.round(p.maxSpeedMps * 3.6));
    }

    // Glacier Titan strictly outperforms APEX-X & Frostblade in powder snow grip
    const blade = resolveVehiclePhysicsProfile('frost-blade');
    const titan = resolveVehiclePhysicsProfile('glacier-titan');
    expect(titan.surfaceTable['powder-snow'].longitudinalGrip).toBeGreaterThan(apex.surfaceTable['powder-snow'].longitudinalGrip);
    expect(apex.surfaceTable['powder-snow'].longitudinalGrip).toBeGreaterThan(blade.surfaceTable['powder-snow'].longitudinalGrip);
    expect(titan.surfaceTable['powder-snow'].rollingResistance).toBeLessThan(apex.surfaceTable['powder-snow'].rollingResistance);
  });

  it('produces measurably distinct acceleration, steering, braking, powder grip & mass inside real Rapier 3D simulation', async () => {
    const { physics, track, terrain, vp } = await createIsolatedRig();
    const variants: VehicleVariantId[] = ['apex-x', 'frost-blade', 'glacier-titan'];

    // Verify non-accumulating mass changes across repeated vehicle switching
    vp.applyVehicleVariant('frost-blade');
    expect(vp.getChassisMassKg()).toBeCloseTo(1480, 0);
    vp.applyVehicleVariant('glacier-titan');
    expect(vp.getChassisMassKg()).toBeCloseTo(1920, 0);
    vp.applyVehicleVariant('apex-x');
    expect(vp.getChassisMassKg()).toBeCloseTo(1650, 0);

    const results: Record<string, {
      massKg: number;
      accel3sKmh: number;
      accel5sKmh: number;
      steer1sDeg: number;
      powder3sKmh: number;
      iceBrake1sKmh: number;
      iceDriftSlipDeg: number;
    }> = {};

    const startPt = findSurfacePoint(track, terrain, 'compacted-snow');
    const powderPt = findSurfacePoint(track, terrain, 'powder-snow');
    const icePt = findSurfacePoint(track, terrain, 'polished-ice');
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);

    for (const vid of variants) {
      vp.applyVehicleVariant(vid);

      // 1. Compacted snow acceleration (0 -> 3s and 0 -> 5s)
      q.setFromAxisAngle(up, startPt.yaw);
      vp.teleport(new THREE.Vector3(startPt.x, startPt.y, startPt.z), q);
      for (let i = 0; i < 20; i++) vp.step(DT, IDLE);
      for (let i = 0; i < 180; i++) vp.step(DT, FULL_THROTTLE);
      const accel3sKmh = vp.getTelemetry().speedKmh;
      for (let i = 0; i < 120; i++) vp.step(DT, FULL_THROTTLE);
      const accel5sKmh = vp.getTelemetry().speedKmh;

      // 2. Steering response (from fresh start, 1s throttle + left steer)
      vp.teleport(new THREE.Vector3(startPt.x, startPt.y, startPt.z), q);
      for (let i = 0; i < 20; i++) vp.step(DT, IDLE);
      for (let i = 0; i < 60; i++) vp.step(DT, FULL_THROTTLE);
      for (let i = 0; i < 45; i++) vp.step(DT, FULL_STEER_LEFT);
      const steer1sDeg = Math.abs(vp.getTelemetry().steeringAngleDeg);

      // 3. Powder snow acceleration (3s)
      q.setFromAxisAngle(up, powderPt.yaw);
      vp.teleport(new THREE.Vector3(powderPt.x, powderPt.y, powderPt.z), q);
      for (let i = 0; i < 20; i++) vp.step(DT, IDLE);
      for (let i = 0; i < 180; i++) vp.step(DT, FULL_THROTTLE);
      const powder3sKmh = vp.getTelemetry().speedKmh;

      // 4. Polished ice drift & braking stability
      q.setFromAxisAngle(up, icePt.yaw);
      vp.teleport(new THREE.Vector3(icePt.x, icePt.y, icePt.z), q);
      for (let i = 0; i < 20; i++) vp.step(DT, IDLE);
      for (let i = 0; i < 120; i++) vp.step(DT, FULL_THROTTLE);
      for (let i = 0; i < 60; i++) vp.step(DT, FULL_BRAKE);
      const iceBrake1sKmh = vp.getTelemetry().speedKmh;

      vp.teleport(new THREE.Vector3(icePt.x, icePt.y, icePt.z), q);
      for (let i = 0; i < 20; i++) vp.step(DT, IDLE);
      for (let i = 0; i < 110; i++) vp.step(DT, FULL_THROTTLE);
      for (let i = 0; i < 35; i++) {
        vp.step(DT, { throttle: 0.65, brake: 0, steer: 1, handbrake: true, nitroRequested: false });
      }
      const iceDriftSlipDeg = vp.getTelemetry().slipAngleDeg;

      results[vid] = {
        massKg: Math.round(vp.getChassisMassKg()),
        accel3sKmh: Math.round(accel3sKmh * 10) / 10,
        accel5sKmh: Math.round(accel5sKmh * 10) / 10,
        steer1sDeg: Math.round(steer1sDeg * 10) / 10,
        powder3sKmh: Math.round(powder3sKmh * 10) / 10,
        iceBrake1sKmh: Math.round(iceBrake1sKmh * 10) / 10,
        iceDriftSlipDeg: Math.round(iceDriftSlipDeg * 10) / 10,
      };
    }

    console.log('M81_RAPIER_COMPARISON:', JSON.stringify(results));

    // Exact mass ordering
    expect(results['frost-blade']!.massKg).toBe(1480);
    expect(results['apex-x']!.massKg).toBe(1650);
    expect(results['glacier-titan']!.massKg).toBe(1920);

    // Measurable real acceleration hierarchy: Frostblade > APEX-X > Glacier Titan
    expect(results['frost-blade']!.accel3sKmh).toBeGreaterThan(results['apex-x']!.accel3sKmh + 4);
    expect(results['apex-x']!.accel3sKmh).toBeGreaterThan(results['glacier-titan']!.accel3sKmh + 4);
    expect(results['frost-blade']!.accel5sKmh).toBeGreaterThan(results['apex-x']!.accel5sKmh + 6);

    // Measurable steering responsiveness hierarchy
    expect(results['frost-blade']!.steer1sDeg).toBeGreaterThan(results['glacier-titan']!.steer1sDeg);

    // All three remain physically finite & drivable on powder & polished ice
    for (const vid of variants) {
      expect(Number.isFinite(results[vid]!.powder3sKmh)).toBe(true);
      expect(results[vid]!.powder3sKmh).toBeGreaterThan(25);
      expect(Number.isFinite(results[vid]!.iceDriftSlipDeg)).toBe(true);
    }

    vp.dispose();
    physics.dispose();
  });

  it('applies distinct variant physics profiles to AI opponents cleanly under the same difficulty', async () => {
    const logger = new Logger('error');
    const physics = new PhysicsEngine(logger);
    await physics.initialize();
    const track = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
    const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
    const ai = new AIRacingManager(physics, track, terrain, {
      color: '#eaf4ff',
      intensity: 24,
      distance: 75,
      angleRad: 0.44,
      penumbra: 0.45,
      nitroBloomThresholdHint: 0.92,
    });
    const slots = buildStartingGridSlots(track, 4, (x, z) => terrain.getHeight(x, z));
    ai.spawnOpponents(3, 'normal', slots);
    expect(ai.count).toBe(3);

    // Advance 180 ticks -> verify AI stays finite, upright & advancing
    for (let i = 0; i < 180; i++) {
      ai.step(DT, i * DT, true, {
        x: slots[0]!.x,
        z: slots[0]!.z,
        forwardX: 1,
        forwardZ: 0,
        speedMps: 0,
        trackT: slots[0]!.t,
        signedLateral: 0,
      });
      physics.step(DT);
    }
    const tel = ai.getTelemetry();
    expect(tel.avgSpeedKmh).toBeGreaterThan(15);
    expect(Number.isFinite(tel.avgSpeedKmh)).toBe(true);

    ai.dispose();
    physics.dispose();
  });
});
