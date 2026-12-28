import { describe, expect, it } from 'vitest';
import { VehicleAudioSystem } from '@/audio/VehicleAudioSystem';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import {
  WEATHER_MODIFIER_BOUNDS,
  WEATHER_PRESETS,
  WEATHER_QUALITY_BUDGETS,
  WEATHER_STATE_ORDER,
} from '@/config/weatherConfig';
import { Logger } from '@/core/Logger';
import { WeatherSystem } from '@/environment/WeatherSystem';
import { buildWorldColliderBundle } from '@/physics/ColliderBuilder';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import { VehiclePhysics } from '@/physics/VehiclePhysics';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';

describe('M9 Dynamic Weather, Physics Modifiers, Budgets & Audio', () => {
  it('supports all 4 weather states with monotonically stricter storm conditions and safe bounds', () => {
    const ws = new WeatherSystem('clear');
    for (const id of WEATHER_STATE_ORDER) {
      ws.setTargetWeather(id, true);
      const snap = ws.step(1 / 60, 0);
      expect(snap.currentState).toBe(id);
      expect(snap.isTransitioning).toBe(false);
      expect(snap.gripScale).toBeGreaterThanOrEqual(WEATHER_MODIFIER_BOUNDS.gripScale[0]);
      expect(snap.gripScale).toBeLessThanOrEqual(WEATHER_MODIFIER_BOUNDS.gripScale[1]);
      expect(snap.powderDragScale).toBeGreaterThanOrEqual(WEATHER_MODIFIER_BOUNDS.powderDragScale[0]);
      expect(snap.powderDragScale).toBeLessThanOrEqual(WEATHER_MODIFIER_BOUNDS.powderDragScale[1]);
    }

    expect(WEATHER_PRESETS.clear.snowDensityScale).toBeLessThan(WEATHER_PRESETS['light-snow'].snowDensityScale);
    expect(WEATHER_PRESETS['light-snow'].snowDensityScale).toBeLessThan(WEATHER_PRESETS['heavy-snow'].snowDensityScale);
    expect(WEATHER_PRESETS['heavy-snow'].snowDensityScale).toBeLessThan(WEATHER_PRESETS.blizzard.snowDensityScale);

    expect(WEATHER_PRESETS.clear.visibilityMeters).toBeGreaterThan(WEATHER_PRESETS.blizzard.visibilityMeters);
    expect(WEATHER_PRESETS.clear.gripScale).toBeGreaterThan(WEATHER_PRESETS.blizzard.gripScale);
    expect(WEATHER_PRESETS.blizzard.powderDragScale).toBeGreaterThan(WEATHER_PRESETS.clear.powderDragScale);
  });

  it('transitions smoothly, queues audio cue, supports auto-cycle, and resets cleanly', () => {
    const ws = new WeatherSystem('clear');
    ws.setTargetWeather('blizzard', false, 4.0);
    expect(ws.consumeTransitionCue()).toBe(true);
    expect(ws.consumeTransitionCue()).toBe(false);

    // Advance halfway (2.0s) -> values must be smoothly between clear and blizzard
    for (let i = 0; i < 40; i++) ws.step(0.05, i * 0.05);
    const mid = ws.getSnapshot();
    expect(mid.isTransitioning).toBe(true);
    expect(mid.transitionProgress).toBeGreaterThan(0.45);
    expect(mid.transitionProgress).toBeLessThan(0.55);
    expect(mid.fogDensityScale).toBeGreaterThan(WEATHER_PRESETS.clear.fogDensityScale);
    expect(mid.fogDensityScale).toBeLessThan(WEATHER_PRESETS.blizzard.fogDensityScale);
    expect(mid.gripScale).toBeLessThan(WEATHER_PRESETS.clear.gripScale);
    expect(mid.gripScale).toBeGreaterThan(WEATHER_PRESETS.blizzard.gripScale);

    // Finish transition
    for (let i = 0; i < 60; i++) ws.step(0.05, 2.0 + i * 0.05);
    expect(ws.getSnapshot().isTransitioning).toBe(false);
    expect(ws.getSnapshot().currentState).toBe('blizzard');

    // Auto-cycle advances to next weather state
    ws.setAutoCycle(true, 6.0);
    for (let i = 0; i < 140; i++) ws.step(0.05, 5.0 + i * 0.05);
    expect(ws.getSnapshot().targetState).toBe('clear');

    ws.reset('light-snow');
    expect(ws.getSnapshot().currentState).toBe('light-snow');
    expect(ws.getSnapshot().isTransitioning).toBe(false);
  });

  it('scales weather particle budgets strictly across LOW/MEDIUM/HIGH/ULTRA profiles', () => {
    expect(WEATHER_QUALITY_BUDGETS.LOW.maxSnowParticles).toBe(320);
    expect(WEATHER_QUALITY_BUDGETS.MEDIUM.maxSnowParticles).toBe(900);
    expect(WEATHER_QUALITY_BUDGETS.HIGH.maxSnowParticles).toBe(1800);
    expect(WEATHER_QUALITY_BUDGETS.ULTRA.maxSnowParticles).toBe(3200);
    expect(WEATHER_QUALITY_BUDGETS.LOW.ridgeGustRibbons).toBe(0);
    expect(WEATHER_QUALITY_BUDGETS.ULTRA.ridgeGustRibbons).toBeGreaterThan(WEATHER_QUALITY_BUDGETS.MEDIUM.ridgeGustRibbons);
  });

  it('clamps weather grip & powder drag safely inside VehiclePhysics and preserves vehicle reset', async () => {
    const physics = new PhysicsEngine(new Logger('error'));
    await physics.initialize();
    const track = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
    const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
    const colliders = buildWorldColliderBundle(terrain, track, []);
    const vp = new VehiclePhysics(physics, track, terrain, colliders);
    await vp.initialize();

    // Out-of-bounds weather modifiers clamp safely
    vp.setWeatherModifiers(0.1, 9.9);
    expect(vp.getWeatherModifiers().gripScale).toBe(WEATHER_MODIFIER_BOUNDS.gripScale[0]);
    expect(vp.getWeatherModifiers().powderDragScale).toBe(WEATHER_MODIFIER_BOUNDS.powderDragScale[1]);

    // Compare clear vs blizzard driving stability (settle suspension before each pull!)
    const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
    const full = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
    vp.setWeatherModifiers(1.0, 1.0);
    for (let i = 0; i < 20; i++) vp.step(1 / 60, idle);
    for (let i = 0; i < 120; i++) vp.step(1 / 60, full);
    const clearSpeed = vp.getTelemetry().speedKmh;

    vp.resetToStart();
    vp.setWeatherModifiers(WEATHER_PRESETS.blizzard.gripScale, WEATHER_PRESETS.blizzard.powderDragScale);
    for (let i = 0; i < 20; i++) vp.step(1 / 60, idle);
    for (let i = 0; i < 120; i++) vp.step(1 / 60, full);
    const blizzardSpeed = vp.getTelemetry().speedKmh;

    expect(Number.isFinite(blizzardSpeed)).toBe(true);
    expect(blizzardSpeed).toBeGreaterThan(15);
    expect(blizzardSpeed).toBeLessThanOrEqual(clearSpeed + 0.5);

    vp.dispose();
    physics.dispose();
  });

  it('keeps procedural weather audio strictly silent and safe while muted', () => {
    const audio = new VehicleAudioSystem();
    expect(audio.isEnabled()).toBe(false);
    expect(() => audio.updateWeatherAmbience(0.9, 0.9, 1.4)).not.toThrow();
    expect(() => audio.playWeatherTransitionCue()).not.toThrow();
    audio.dispose();
  });
});
