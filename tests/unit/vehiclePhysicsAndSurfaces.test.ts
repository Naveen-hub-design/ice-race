import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import { Logger } from '@/core/Logger';
import { InputController, type VehicleInputState } from '@/gameplay/InputController';
import { LapTracker } from '@/gameplay/LapTracker';
import { buildWorldColliderBundle } from '@/physics/ColliderBuilder';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import {
  SURFACE_HANDLING_TABLE,
  classifyDrivingSurface,
} from '@/physics/SurfaceClassifier';
import { VehiclePhysics } from '@/physics/VehiclePhysics';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';

const ZERO_INPUT: VehicleInputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitroRequested: false,
};

function stepMany(vehicle: VehiclePhysics, steps: number, input: VehicleInputState, dt = 1 / 60): void {
  for (let i = 0; i < steps; i++) {
    vehicle.step(dt, input);
  }
}

async function createTestRig() {
  const track = new TrackSpline(180);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
  const bundle = buildWorldColliderBundle(terrain, track, [], 48);
  const physics = new PhysicsEngine(new Logger('error'));
  const vehicle = new VehiclePhysics(physics, track, terrain, bundle);
  await vehicle.initialize();
  return { track, terrain, physics, vehicle };
}

describe('SurfaceClassifier, LapTracker & InputController (M5)', () => {
  const track = new TrackSpline(180);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);

  it('classifies compacted snow, polished ice, rough ice, and powder snow consistently', () => {
    const snowSample = track.samples.find((s) => s.iceWeight < 0.1)!;
    const iceSample = track.samples.find((s) => s.iceWeight > 0.7)!;

    expect(classifyDrivingSurface(snowSample.position.x, snowSample.position.z, track, terrain)).toBe(
      'compacted-snow',
    );
    expect(classifyDrivingSurface(iceSample.position.x, iceSample.position.z, track, terrain)).toBe(
      'polished-ice',
    );
    expect(
      classifyDrivingSurface(
        ALPINE_WORLD_CONFIG.lakeCenterX,
        ALPINE_WORLD_CONFIG.lakeCenterZ,
        track,
        terrain,
      ),
    ).toBe('polished-ice');

    // Far off-track mountain flank must classify as powder snow.
    expect(classifyDrivingSurface(-320, 320, track, terrain)).toBe('powder-snow');

    // Ensure physically ordered grip hierarchy: compacted-snow > powder-snow > rough-ice > polished-ice.
    expect(SURFACE_HANDLING_TABLE['compacted-snow'].longitudinalGrip).toBeGreaterThan(
      SURFACE_HANDLING_TABLE['powder-snow'].longitudinalGrip,
    );
    expect(SURFACE_HANDLING_TABLE['powder-snow'].longitudinalGrip).toBeGreaterThan(
      SURFACE_HANDLING_TABLE['rough-ice'].longitudinalGrip,
    );
    expect(SURFACE_HANDLING_TABLE['rough-ice'].longitudinalGrip).toBeGreaterThan(
      SURFACE_HANDLING_TABLE['polished-ice'].longitudinalGrip,
    );
  });

  it('tracks sequential checkpoints and completes timed laps cleanly', () => {
    const tracker = new LapTracker(track);
    expect(tracker.getTelemetry().currentLap).toBe(1);
    expect(tracker.getTelemetry().checkpointsPassed).toBe(0);

    // Jumping straight to start/finish (cp 0) must NOT complete a lap early.
    const cp0 = track.checkpoints[0]!;
    tracker.update(cp0.position.x, cp0.position.z, 1.0, true);
    expect(tracker.getTelemetry().currentLap).toBe(1);

    // Pass checkpoints 1..N-1 in order.
    for (let i = 1; i < track.checkpoints.length; i++) {
      const cp = track.checkpoints[i]!;
      tracker.update(cp.position.x, cp.position.z, 12.5, true);
    }
    expect(tracker.getTelemetry().checkpointsPassed).toBe(track.checkpoints.length - 1);

    // Crossing start/finish now completes Lap 1.
    const done = tracker.update(cp0.position.x, cp0.position.z, 10.0, true);
    expect(done.lapsCompleted).toBe(1);
    expect(done.currentLap).toBe(2);
    expect(done.bestLapSeconds).toBeGreaterThan(40);
  });

  it('clamps synthetic override inputs safely in InputController', () => {
    const ctrl = new InputController();
    ctrl.setOverride({ throttle: 2.5, brake: -1, steer: -4.2, handbrake: true });
    const state = ctrl.sample();
    expect(state.throttle).toBe(1);
    expect(state.brake).toBe(0);
    expect(state.steer).toBe(-1);
    expect(state.handbrake).toBe(true);
    ctrl.dispose();
  });
});

describe('Rapier 3D VehiclePhysics Simulation (M5)', () => {
  it('spawns cleanly on start deck with all 4 wheels in contact and suspension compressed', async () => {
    const { physics, vehicle } = await createTestRig();
    try {
      expect(vehicle.staticColliderCount).toBeGreaterThan(50);
      stepMany(vehicle, 60, ZERO_INPUT);

      const tel = vehicle.getTelemetry();
      expect(tel.wheelContacts).toEqual([true, true, true, true]);
      expect(tel.surface).toBe('compacted-snow');
      expect(tel.speedKmh).toBeLessThan(3);
      // Gravity compresses suspension positively relative to rest length.
      for (const travel of tel.suspensionTravel) {
        expect(travel).toBeGreaterThan(0.01);
        expect(Number.isFinite(travel)).toBe(true);
      }
    } finally {
      vehicle.dispose();
      physics.dispose();
    }
  });

  it('accelerates, shifts RPM/gears, steers left/right, brakes, reverses, and resets cleanly', async () => {
    const { physics, vehicle } = await createTestRig();
    try {
      stepMany(vehicle, 40, ZERO_INPUT);
      const startPos = { ...vehicle.getTelemetry().position };

      // Accelerate
      stepMany(vehicle, 180, { ...ZERO_INPUT, throttle: 1 });
      const accel = vehicle.getTelemetry();
      expect(accel.forwardSpeedMps).toBeGreaterThan(10);
      expect(accel.speedKmh).toBeGreaterThan(36);
      expect(accel.engineRpm).toBeGreaterThan(1800);
      expect(Math.hypot(accel.position.x - startPos.x, accel.position.z - startPos.z)).toBeGreaterThan(15);

      // Steer left (+1)
      const qBefore = new THREE.Quaternion();
      const pBefore = new THREE.Vector3();
      vehicle.getInterpolatedPose(1, pBefore, qBefore);
      stepMany(vehicle, 45, { ...ZERO_INPUT, throttle: 0.8, steer: 1 });
      const steered = vehicle.getTelemetry();
      const qAfter = new THREE.Quaternion();
      const pAfter = new THREE.Vector3();
      vehicle.getInterpolatedPose(1, pAfter, qAfter);
      expect(steered.steeringAngleDeg).toBeGreaterThan(5);
      expect(qAfter.angleTo(qBefore)).toBeGreaterThan(0.08);

      // Brake hard
      stepMany(vehicle, 120, { ...ZERO_INPUT, brake: 1 });
      expect(vehicle.getTelemetry().forwardSpeedMps).toBeLessThan(accel.forwardSpeedMps * 0.6);

      // Reset & reverse
      vehicle.resetToStart();
      stepMany(vehicle, 30, ZERO_INPUT);
      expect(vehicle.getTelemetry().speedKmh).toBeLessThan(3);

      stepMany(vehicle, 100, { ...ZERO_INPUT, brake: 1 });
      const rev = vehicle.getTelemetry();
      expect(rev.forwardSpeedMps).toBeLessThan(-2);
      expect(rev.gear).toBe(-1);
      expect(rev.reversing).toBe(true);
    } finally {
      vehicle.dispose();
      physics.dispose();
    }
  });

  it('produces distinctly lower grip and stronger slip/drift on polished ice vs compacted snow', async () => {
    const { physics, vehicle } = await createTestRig();
    try {
      // Run A: Compacted snow straight launch
      stepMany(vehicle, 30, ZERO_INPUT);
      stepMany(vehicle, 150, { ...ZERO_INPUT, throttle: 1 });
      const snowLaunchSpeed = vehicle.getTelemetry().forwardSpeedMps;
      expect(vehicle.getTelemetry().surface).toBe('compacted-snow');

      // Run B: Polished frozen lake launch + handbrake drift initiation
      vehicle.teleport(
        new THREE.Vector3(ALPINE_WORLD_CONFIG.lakeCenterX, 1.8, ALPINE_WORLD_CONFIG.lakeCenterZ),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.35),
      );
      stepMany(vehicle, 30, ZERO_INPUT);
      stepMany(vehicle, 150, { ...ZERO_INPUT, throttle: 1 });
      const iceLaunchSpeed = vehicle.getTelemetry().forwardSpeedMps;
      expect(vehicle.getTelemetry().surface).toBe('polished-ice');

      // Ice traction should visibly lag behind compacted racing snow.
      expect(iceLaunchSpeed).toBeLessThan(snowLaunchSpeed);

      // Initiate handbrake turn on polished ice -> strong lateral slip & drift state.
      stepMany(vehicle, 55, { ...ZERO_INPUT, throttle: 0.9, steer: 1, handbrake: true });
      const driftTel = vehicle.getTelemetry();
      expect(driftTel.slipAngleDeg).toBeGreaterThan(8);
      expect(driftTel.lateralSlip).toBeGreaterThan(0.15);
      expect(driftTel.isDrifting || Math.abs(driftTel.lateralSpeedMps) > 1.8).toBe(true);

      // Ensure finite physics state after aggressive maneuvers.
      expect(Number.isFinite(driftTel.position.x)).toBe(true);
      expect(Number.isFinite(driftTel.position.y)).toBe(true);
      expect(Number.isFinite(driftTel.position.z)).toBe(true);
    } finally {
      vehicle.dispose();
      physics.dispose();
    }
  });

  it('stays numerically stable under repeated high-speed track boundary collisions', async () => {
    const { physics, vehicle, track } = await createTestRig();
    try {
      const s = track.startFinish;
      // Place slightly facing sideways directly toward the outer boundary wall.
      const yaw = Math.atan2(s.right.x, s.right.z);
      vehicle.teleport(
        new THREE.Vector3(s.position.x, s.position.y + 1.6, s.position.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      );
      stepMany(vehicle, 20, ZERO_INPUT);
      stepMany(vehicle, 120, { ...ZERO_INPUT, throttle: 1 });

      const tel = vehicle.getTelemetry();
      expect(Number.isFinite(tel.position.x)).toBe(true);
      expect(Number.isFinite(tel.position.y)).toBe(true);
      expect(Number.isFinite(tel.position.z)).toBe(true);
      // Boundary barrier must prevent driving arbitrarily far off the track tangent corridor.
      const distFromCenter = Math.hypot(tel.position.x - s.position.x, tel.position.z - s.position.z);
      expect(distFromCenter).toBeLessThan(track.halfWidth + 14);
    } finally {
      vehicle.dispose();
      physics.dispose();
    }
  });
});
