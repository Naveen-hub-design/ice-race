import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveAIDriverTuning } from '@/ai/AIDifficulty';
import { AIDriver } from '@/ai/AIDriver';
import { AIRacingLine } from '@/ai/AIRacingLine';
import { AIRacingManager } from '@/ai/AIRacingManager';
import { ALPINE_WORLD_CONFIG } from '@/config/environmentConfig';
import {
  AI_ROSTER,
  COUNTDOWN_CONFIG,
  buildStartingGridSlots,
} from '@/config/raceConfig';
import { Logger } from '@/core/Logger';
import { LapTracker } from '@/gameplay/LapTracker';
import { RaceManager, type RacerStandingInput } from '@/gameplay/RaceManager';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { TrackSpline } from '@/track/TrackSpline';

function makeStanding(overrides: Partial<RacerStandingInput>): RacerStandingInput {
  return {
    id: 'r1',
    name: 'Driver',
    isPlayer: false,
    color: '#fff',
    lapsCompleted: 0,
    checkpointsPassed: 0,
    totalCheckpoints: 4,
    progress: 0,
    bestLapSeconds: null,
    totalRaceTimeSeconds: null,
    finished: false,
    finishOrder: null,
    ...overrides,
  };
}

describe('RaceManager 8-State Machine & Ranking (M7)', () => {
  it('enforces valid transitions, blocks invalid jumps & double starts, and runs countdown -> GO! -> racing', () => {
    const rm = new RaceManager();
    rm.enterFreeRunTimeTrial();
    expect(rm.getState()).toBe('RACING');
    // Cannot jump straight from RACING to RESULTS or start a race twice while active.
    expect(rm.transitionTo('RESULTS')).toBe(false);
    expect(rm.prepareRace({ mode: 'quick-race', aiCount: 3 })).toBe(false);

    // Move to MENU -> GRID -> COUNTDOWN cleanly.
    expect(rm.openMenu()).toBe(true);
    expect(rm.transitionTo('FINISHED')).toBe(false);
    expect(rm.prepareRace({ mode: 'quick-race', difficulty: 'hard', aiCount: 3, totalLaps: 2 })).toBe(true);
    expect(rm.getState()).toBe('GRID');
    expect(rm.isControlsLocked()).toBe(true);

    expect(rm.beginCountdown()).toBe(true);
    expect(rm.getState()).toBe('COUNTDOWN');
    expect(rm.isControlsLocked()).toBe(true);
    expect(rm.prepareRace({ mode: 'quick-race', aiCount: 1 })).toBe(false);

    const racers = [
      makeStanding({ id: 'player', isPlayer: true, progress: 0.99 }),
      makeStanding({ id: 'ai-1', progress: 0.995 }),
    ];

    // Step countdown through 3 -> 2 -> 1 -> GO!
    const seenValues: number[] = [];
    let sawGo = false;
    for (let i = 0; i < Math.ceil((COUNTDOWN_CONFIG.totalDurationSec + 0.5) / 0.1); i++) {
      rm.step(0.1, 1022, racers, false);
      for (const cue of rm.consumeCues()) {
        if (cue.type === 'countdown-tick' && cue.countdownValue) seenValues.push(cue.countdownValue);
        if (cue.type === 'go') sawGo = true;
      }
    }
    expect(seenValues).toEqual([3, 2, 1]);
    expect(sawGo).toBe(true);
    expect(rm.getState()).toBe('RACING');
    expect(rm.isControlsLocked()).toBe(false);
    expect(rm.getTelemetry().raceTimeSeconds).toBeGreaterThan(0);

    // Pause & resume preserve RACING state cleanly.
    expect(rm.togglePause()).toBe(true);
    expect(rm.getState()).toBe('PAUSED');
    expect(rm.togglePause()).toBe(true);
    expect(rm.getState()).toBe('RACING');

    // Restart returns straight to fresh COUNTDOWN with zeroed timer.
    expect(rm.restartRace()).toBe(true);
    expect(rm.getState()).toBe('COUNTDOWN');
    expect(rm.getTelemetry().raceTimeSeconds).toBe(0);
  });

  it('ranks racers by laps/checkpoints/spline progress and completes races with genuine results', () => {
    const rm = new RaceManager();
    rm.openMenu();
    rm.prepareRace({ mode: 'quick-race', difficulty: 'normal', aiCount: 2, totalLaps: 1 });
    rm.beginCountdown();
    for (let i = 0; i < 40; i++) rm.step(0.1, 1000, [], false);
    expect(rm.getState()).toBe('RACING');

    // Player is ahead in laps even if behind slightly in wrapped spline progress!
    rm.step(
      0.5,
      1000,
      [
        makeStanding({ id: 'ai-1', name: 'K. Lindholm', lapsCompleted: 0, checkpointsPassed: 3, progress: 0.92 }),
        makeStanding({ id: 'player', name: 'APEX-X', isPlayer: true, lapsCompleted: 1, checkpointsPassed: 0, progress: 0.02, bestLapSeconds: 42.3 }),
        makeStanding({ id: 'ai-2', name: 'S. Takahashi', lapsCompleted: 0, checkpointsPassed: 2, progress: 0.55 }),
      ],
      false,
    );

    expect(rm.getState()).toBe('FINISHED');
    const results = rm.getTelemetry().results;
    expect(results).not.toBeNull();
    expect(results!.won).toBe(true);
    expect(results!.playerPosition).toBe(1);
    expect(results!.playerBestLapSeconds).toBeCloseTo(42.3, 1);
    expect(results!.standings[1]?.name).toBe('K. Lindholm');

    // Advance finish delay -> RESULTS
    for (let i = 0; i < 20; i++) rm.step(0.1, 1000, [], false);
    expect(rm.getState()).toBe('RESULTS');
  });

  it('handles wrong-way detection and blocks checkpoint skipping in LapTracker', () => {
    const track = new TrackSpline(180);
    const tracker = new LapTracker(track);
    const cp0 = track.checkpoints[0]!;

    // Driving opposite the start tangent triggers wrong-way after sustained period.
    for (let i = 0; i < 12; i++) {
      tracker.update(cp0.position.x, cp0.position.z, 0.1, true, -cp0.tangent.x, -cp0.tangent.z, 12);
    }
    expect(tracker.isWrongWay()).toBe(true);

    // Turning back forward clears wrong-way cleanly.
    for (let i = 0; i < 12; i++) {
      tracker.update(cp0.position.x, cp0.position.z, 0.1, true, cp0.tangent.x, cp0.tangent.z, 12);
    }
    expect(tracker.isWrongWay()).toBe(false);

    // Skipping straight to checkpoint 3 must NOT advance passed checkpoints.
    const cp3 = track.checkpoints[3]!;
    tracker.update(cp3.position.x, cp3.position.z, 1.0, true);
    expect(tracker.getTelemetry().checkpointsPassed).toBe(0);
  });
});

describe('AI Difficulty, Racing Line, Overtaking, Recovery & Rapier Spawning (M7)', () => {
  const track = new TrackSpline(180);
  const terrain = new AlpineTerrain(track, ALPINE_WORLD_CONFIG.seed);
  const line = new AIRacingLine(track, terrain);

  it('scales AI target speeds, braking, overtaking & recovery across Easy / Normal / Hard', () => {
    const id = AI_ROSTER[0]!;
    const easy = resolveAIDriverTuning('easy', id);
    const normal = resolveAIDriverTuning('normal', id);
    const hard = resolveAIDriverTuning('hard', id);

    expect(hard.targetSpeedScale).toBeGreaterThan(normal.targetSpeedScale);
    expect(normal.targetSpeedScale).toBeGreaterThan(easy.targetSpeedScale);
    expect(easy.brakingAnticipation).toBeGreaterThan(hard.brakingAnticipation);
    expect(hard.overtakeAggression).toBeGreaterThan(easy.overtakeAggression);
    expect(easy.recoveryDelaySec).toBeGreaterThan(hard.recoveryDelaySec);
  });

  it('computes lower ideal speeds on sharp/icy corners and builds staggered starting grid slots', () => {
    const minSpeed = Math.min(...line.nodes.map((n) => n.idealSpeedMps));
    const maxSpeed = Math.max(...line.nodes.map((n) => n.idealSpeedMps));
    expect(maxSpeed).toBeGreaterThan(minSpeed + 5);

    const slots = buildStartingGridSlots(track, 6, (x, z) => terrain.getHeight(x, z));
    expect(slots.length).toBe(6);
    // All grid slots must stay cleanly separated (>4m apart).
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const d = Math.hypot(slots[i]!.x - slots[j]!.x, slots[i]!.z - slots[j]!.z);
        expect(d).toBeGreaterThan(4.5);
      }
    }
  });

  it('triggers overtaking lane shifts around a slower opponent and stuck recovery reversing', () => {
    const identity = AI_ROSTER[1]!;
    const driver = new AIDriver(identity, resolveAIDriverTuning('hard', identity), 0);
    const node = line.nodes[10]!;

    // Place a slower vehicle directly ahead in the exact same lane.
    const overtake = driver.update(
      0.1,
      2.0,
      node.x,
      node.z,
      node.tangentX,
      node.tangentZ,
      24,
      node.t,
      0,
      0.9,
      line,
      [
        {
          id: 'player',
          x: node.x + node.tangentX * 8,
          z: node.z + node.tangentZ * 8,
          forwardX: node.tangentX,
          forwardZ: node.tangentZ,
          speedMps: 10,
          trackT: node.t + 0.01,
          signedLateral: 0,
        },
      ],
      false,
    );
    expect(overtake.overtaking).toBe(true);
    expect(Math.abs(overtake.activeLaneOffset)).toBeGreaterThan(0.5);

    // Stuck below threshold long enough triggers reverse recovery maneuver.
    let recovering = false;
    for (let i = 0; i < 30; i++) {
      const dec = driver.update(0.1, 3 + i * 0.1, node.x, node.z, node.tangentX, node.tangentZ, 0.2, node.t, 4.0, 0.9, line, [], false);
      if (dec.recovering) recovering = true;
    }
    expect(recovering).toBe(true);
  });

  it('spawns 1, 3, and 5 physics-backed AI opponents in Rapier 3D and advances them smoothly', async () => {
    const physics = new PhysicsEngine(new Logger('error'));
    await physics.initialize();
    const mgr = new AIRacingManager(physics, track, terrain, {
      color: '#eaf4ff',
      intensity: 24,
      distance: 75,
      angleRad: 0.44,
      penumbra: 0.45,
      nitroBloomThresholdHint: 1.18,
    });

    try {
      for (const aiCount of [1, 3, 5]) {
        const slots = buildStartingGridSlots(track, aiCount + 1, (x, z) => terrain.getHeight(x, z));
        mgr.spawnOpponents(aiCount, 'normal', slots);
        expect(mgr.count).toBe(aiCount);

        const startStandings = mgr.getStandingInputs();
        for (let step = 0; step < 150; step++) {
          mgr.step(1 / 60, step / 60, true, {
            x: slots[0]!.x - 20,
            z: slots[0]!.z,
            forwardX: 1,
            forwardZ: 0,
            speedMps: 0,
            trackT: 0,
            signedLateral: 0,
          });
          physics.step(1 / 60);
        }

        const tel = mgr.getTelemetry();
        expect(tel.avgSpeedKmh).toBeGreaterThan(20);
        const endStandings = mgr.getStandingInputs();
        expect(endStandings[0]?.progress).not.toBe(startStandings[0]?.progress);
      }
    } finally {
      mgr.dispose();
      physics.dispose();
    }
    void THREE;
  });
});
