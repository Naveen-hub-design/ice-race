import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VehicleAudioSystem } from '@/audio/VehicleAudioSystem';
import { ALPINE_WORLD_CONFIG, ATMOSPHERE_PRESETS } from '@/config/environmentConfig';
import {
  NITRO_CONFIG,
  SURFACE_SPRAY_PROFILES,
  VFX_QUALITY_BUDGETS,
} from '@/config/vfxConfig';
import { Logger } from '@/core/Logger';
import { TireTrackSystem } from '@/effects/TireTrackSystem';
import { VehicleVfxManager } from '@/effects/VehicleVfxManager';
import type { VehicleInputState } from '@/gameplay/InputController';
import { NitroSystem } from '@/gameplay/NitroSystem';
import { buildWorldColliderBundle } from '@/physics/ColliderBuilder';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import { VehiclePhysics, type VehicleTelemetry } from '@/physics/VehiclePhysics';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';
import { RallyTruckModel } from '@/vehicles/RallyTruckModel';

const ZERO_INPUT: VehicleInputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitroRequested: false,
};

function makeFakeTelemetry(overrides: Partial<VehicleTelemetry> = {}): VehicleTelemetry {
  return {
    speedMps: 20,
    speedKmh: 72,
    forwardSpeedMps: 20,
    lateralSpeedMps: 0,
    gear: 3,
    engineRpm: 4500,
    steeringAngleRad: 0,
    steeringAngleDeg: 0,
    surface: 'compacted-snow',
    wheelSurfaces: ['compacted-snow', 'compacted-snow', 'compacted-snow', 'compacted-snow'],
    wheelContacts: [true, true, true, true],
    wheelContactPoints: [
      { x: 1, y: 0, z: 1.5 },
      { x: -1, y: 0, z: 1.5 },
      { x: 1, y: 0, z: -1.4 },
      { x: -1, y: 0, z: -1.4 },
    ],
    wheelContactNormals: [
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    wheelAngularVel: [40, 40, 40, 40],
    suspensionTravel: [0.08, 0.08, 0.08, 0.08],
    longitudinalSlip: 0.1,
    lateralSlip: 0,
    slipAngleDeg: 0,
    driftIntensity: 0,
    isDrifting: false,
    handbrakeActive: false,
    throttleInput: 1,
    brakeInput: 0,
    braking: false,
    reversing: false,
    nitroRequested: false,
    nitro: {
      amount: 100,
      maxCapacity: 100,
      normalized: 1,
      active: false,
      ignited: false,
      recharging: false,
      canActivate: true,
    },
    isColliding: false,
    lastCollisionImpulse: 0,
    collisionCount: 0,
    fixedTimestep: 1 / 60,
    chassisUpY: 1,
    isOverturned: false,
    rolloverTimerSec: 0,
    autoRecoveryCountdownSec: 0,
    recoveryCount: 0,
    recoveryStabilizing: false,
    recoveryStabilizeRemainingSec: 0,
    position: { x: 0, y: 1, z: 0 },
    ...overrides,
  };
}

describe('NitroSystem (M6)', () => {
  it('activates, drains, blocks empty reactivation, enforces delay & recharges cleanly', () => {
    const nitro = new NitroSystem(NITRO_CONFIG);
    expect(nitro.currentAmount).toBe(NITRO_CONFIG.maxCapacity);

    // Activate nitro while moving forward
    const first = nitro.step(0.1, true, true);
    expect(first.active).toBe(true);
    expect(first.ignited).toBe(true);
    expect(first.amount).toBeLessThan(NITRO_CONFIG.maxCapacity);

    // Continuous burn does not re-trigger ignited burst every tick
    const second = nitro.step(0.1, true, true);
    expect(second.active).toBe(true);
    expect(second.ignited).toBe(false);

    // Drain to empty in 36 steps (3.6s * 28/s = 100.8 -> empties right on step 36)
    for (let i = 0; i < 36; i++) nitro.step(0.1, true, true);
    expect(nitro.currentAmount).toBe(0);
    expect(nitro.isActive).toBe(false);

    // Trying to re-activate on empty meter must fail
    const emptyTry = nitro.step(0.05, true, true);
    expect(emptyTry.active).toBe(false);
    expect(emptyTry.canActivate).toBe(false);

    // Delay before recharge begins
    const delayed = nitro.step(NITRO_CONFIG.rechargeDelaySec * 0.4, false, true);
    expect(delayed.recharging).toBe(false);

    // After delay passes, meter recharges smoothly
    nitro.step(NITRO_CONFIG.rechargeDelaySec, false, true);
    const recharging = nitro.step(0.5, false, true);
    expect(recharging.recharging).toBe(true);
    expect(recharging.amount).toBeGreaterThan(0);

    // Reverse / disallowed state blocks activation
    nitro.reset();
    expect(nitro.step(0.1, true, false).active).toBe(false);
  });

  it('delivers noticeable controllable boost force inside Rapier 3D VehiclePhysics without breaking reset', async () => {
    const track = new TrackSpline(180);
    const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
    const bundle = buildWorldColliderBundle(terrain, track, [], 48);
    const physics = new PhysicsEngine(new Logger('error'));
    const vehicle = new VehiclePhysics(physics, track, terrain, bundle);
    await vehicle.initialize();

    try {
      // Run A: Normal compacted snow acceleration
      for (let i = 0; i < 30; i++) vehicle.step(1 / 60, ZERO_INPUT);
      for (let i = 0; i < 120; i++) vehicle.step(1 / 60, { ...ZERO_INPUT, throttle: 1 });
      const normalSpeed = vehicle.getTelemetry().forwardSpeedMps;

      // Run B: Identical launch WITH nitro Shift boost
      vehicle.resetToStart();
      expect(vehicle.getTelemetry().nitro.amount).toBe(NITRO_CONFIG.maxCapacity);
      for (let i = 0; i < 30; i++) vehicle.step(1 / 60, ZERO_INPUT);
      for (let i = 0; i < 120; i++) vehicle.step(1 / 60, { ...ZERO_INPUT, throttle: 1, nitroRequested: true });
      const boostedTel = vehicle.getTelemetry();

      expect(boostedTel.forwardSpeedMps).toBeGreaterThan(normalSpeed + 2.5);
      expect(boostedTel.forwardSpeedMps).toBeLessThanOrEqual(NITRO_CONFIG.maxBoostSpeedMps + 1);
      expect(boostedTel.nitro.amount).toBeLessThan(NITRO_CONFIG.maxCapacity);
      expect(boostedTel.driftIntensity).toBeCloseTo(0, 1);

      // Reset restores full nitro & clears drift intensity
      vehicle.resetToStart();
      expect(vehicle.getTelemetry().nitro.amount).toBe(NITRO_CONFIG.maxCapacity);
      expect(vehicle.getTelemetry().nitro.active).toBe(false);
    } finally {
      vehicle.dispose();
      physics.dispose();
    }
  });
});

describe('Surface VFX Budgets, Pooling, TireTracks & Audio (M6)', () => {
  it('orders surface-specific snow/ice spray properties and quality budgets cleanly', () => {
    expect(SURFACE_SPRAY_PROFILES['powder-snow'].baseRate).toBeGreaterThan(
      SURFACE_SPRAY_PROFILES['compacted-snow'].baseRate,
    );
    expect(SURFACE_SPRAY_PROFILES['powder-snow'].maxSize).toBeGreaterThan(
      SURFACE_SPRAY_PROFILES['polished-ice'].maxSize,
    );
    expect(SURFACE_SPRAY_PROFILES['polished-ice'].sparkleChance).toBeGreaterThan(
      SURFACE_SPRAY_PROFILES['powder-snow'].sparkleChance,
    );

    expect(VFX_QUALITY_BUDGETS.ULTRA.sprayPoolSize).toBeGreaterThan(VFX_QUALITY_BUDGETS.HIGH.sprayPoolSize);
    expect(VFX_QUALITY_BUDGETS.HIGH.sprayPoolSize).toBeGreaterThan(VFX_QUALITY_BUDGETS.MEDIUM.sprayPoolSize);
    expect(VFX_QUALITY_BUDGETS.MEDIUM.sprayPoolSize).toBeGreaterThan(VFX_QUALITY_BUDGETS.LOW.sprayPoolSize);
  });

  it('gates particle emission on wheel contact, reuses pool slots, expires lifetimes, and resets cleanly', () => {
    const truck = {
      root: new THREE.Group(),
      bodyGroup: new THREE.Group(),
      dispose: () => {},
    } as unknown as RallyTruckModel;
    const vfx = new VehicleVfxManager(truck, 'HIGH', ATMOSPHERE_PRESETS['golden-sunset'], 1);

    try {
      // Airborne wheels must emit zero particles
      const airborne = makeFakeTelemetry({
        wheelContacts: [false, false, false, false],
        wheelContactPoints: [null, null, null, null],
      });
      for (let i = 0; i < 10; i++) vfx.update(1 / 60, i / 60, airborne, true);
      expect(vfx.getTelemetry().activeParticles).toBe(0);

      // Grounded driving on powder snow emits into fixed pool without exceeding capacity
      const powder = makeFakeTelemetry({
        surface: 'powder-snow',
        wheelSurfaces: ['powder-snow', 'powder-snow', 'powder-snow', 'powder-snow'],
      });
      for (let i = 0; i < 180; i++) vfx.update(1 / 60, i / 60, powder, true);
      const afterEmit = vfx.getTelemetry();
      expect(afterEmit.activeParticles).toBeGreaterThan(10);
      expect(afterEmit.activeParticles).toBeLessThanOrEqual(afterEmit.pooledParticles);

      // Stopping emission lets lifetimes expire cleanly back down to zero
      for (let i = 0; i < 150; i++) vfx.update(1 / 60, 3 + i / 60, airborne, true);
      expect(vfx.getTelemetry().activeParticles).toBe(0);

      // Drift + nitro emit heavily, then reset() clears instantaneously
      const driftNitro = makeFakeTelemetry({
        driftIntensity: 0.9,
        isDrifting: true,
        lateralSpeedMps: 6.5,
        nitro: { amount: 80, maxCapacity: 100, normalized: 0.8, active: true, ignited: true, recharging: false, canActivate: true },
      });
      for (let i = 0; i < 15; i++) vfx.update(1 / 60, 6 + i / 60, driftNitro, true);
      expect(vfx.getTelemetry().activeParticles).toBeGreaterThan(20);
      expect(vfx.getTelemetry().nitroActive).toBe(true);

      vfx.reset();
      expect(vfx.getTelemetry().activeParticles).toBe(0);
      expect(vfx.getTelemetry().nitroActive).toBe(false);
    } finally {
      vfx.dispose();
      truck.dispose();
    }
  });

  it('bounds tire-track ring buffer memory, breaks across teleports, and clears cleanly', () => {
    const tracks = new TireTrackSystem(64, 20, 0.4, 0.42);
    try {
      const baseMem = tracks.getTelemetry().memoryBytes;
      expect(baseMem).toBeGreaterThan(10_000);
      expect(tracks.getTelemetry().maxSegments).toBe(256);

      // Drive 90 steps forward (exceeds 64 segments/wheel -> must wrap without growing memory)
      for (let i = 0; i < 90; i++) {
        const z = i * 0.6;
        const makeW = (x: number, dz: number) => ({
          inContact: true,
          contactPoint: { x, y: 0, z: z + dz },
          contactNormal: { x: 0, y: 1, z: 0 },
          surface: 'compacted-snow' as const,
          slipIntensity: 0.4,
          speedMps: 18,
        });
        tracks.update(i * 0.05, [makeW(1, 1.5), makeW(-1, 1.5), makeW(1, -1.4), makeW(-1, -1.4)]);
      }

      const full = tracks.getTelemetry();
      expect(full.activeSegments).toBe(256);
      expect(full.memoryBytes).toBe(baseMem);

      // Teleport discontinuity (>4.2m jump) does not corrupt/grow buffer
      tracks.update(10, [
        { inContact: true, contactPoint: { x: 100, y: 0, z: 100 }, contactNormal: { x: 0, y: 1, z: 0 }, surface: 'polished-ice', slipIntensity: 0.8, speedMps: 15 },
        { inContact: true, contactPoint: { x: 98, y: 0, z: 100 }, contactNormal: { x: 0, y: 1, z: 0 }, surface: 'polished-ice', slipIntensity: 0.8, speedMps: 15 },
        { inContact: true, contactPoint: { x: 100, y: 0, z: 97 }, contactNormal: { x: 0, y: 1, z: 0 }, surface: 'polished-ice', slipIntensity: 0.8, speedMps: 15 },
        { inContact: true, contactPoint: { x: 98, y: 0, z: 97 }, contactNormal: { x: 0, y: 1, z: 0 }, surface: 'polished-ice', slipIntensity: 0.8, speedMps: 15 },
      ]);
      expect(tracks.getTelemetry().activeSegments).toBe(256);

      tracks.clear();
      expect(tracks.getTelemetry().activeSegments).toBe(0);
    } finally {
      tracks.dispose();
    }
  });

  it('keeps VehicleAudioSystem safely silent and non-throwing while muted', () => {
    const audio = new VehicleAudioSystem();
    try {
      expect(audio.isEnabled()).toBe(false);
      expect(() =>
        audio.update({
          rpm: 6800,
          redlineRpm: 7400,
          throttle: 1,
          speedKmh: 145,
          lateralSlip: 0.7,
          braking: true,
          surface: 'polished-ice',
          collisionImpulse: 420,
          nitroActive: true,
          nitroIgnited: true,
        }),
      ).not.toThrow();
      expect(audio.isEnabled()).toBe(false);
    } finally {
      audio.dispose();
    }
    void THREE;
  });
});
