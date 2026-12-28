import { expect, test } from '@playwright/test';

interface M7SnapshotLike {
  state: string;
  activeTier: string;
  performance: { fps: number; frameCount: number; drawCalls: number; triangles: number };
  vehicle: {
    speedKmh: number;
    position: { x: number; y: number; z: number };
  };
  race: {
    state: string;
    mode: string;
    difficulty: string;
    aiCount: number;
    totalLaps: number;
    countdownLabel: string;
    raceTimeSeconds: number;
    controlsLocked: boolean;
    position: number;
    totalRacers: number;
    wrongWay: boolean;
    results: {
      playerPosition: number;
      playerTimeSeconds: number;
      won: boolean;
      standings: Array<{ name: string; position: number; isPlayer: boolean }>;
    } | null;
  };
  ai: {
    count: number;
    avgSpeedKmh: number;
    overtakingCount: number;
    recoveringCount: number;
  };
}

interface IceboundM7Api {
  getSnapshot: () => M7SnapshotLike;
  openRaceMenu: () => void;
  startRace: (cfg: Record<string, unknown>) => void;
  restartRace: () => void;
  resumeFreeDrive: () => void;
  setDriveCameraMode: (mode: string) => void;
  setOrbitPose: (pos: readonly [number, number, number], target: readonly [number, number, number]) => void;
  setDriveInputOverride: (state: Record<string, unknown> | null) => void;
  stepRaceManual: (steps: number, input: Record<string, unknown>) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
}

const THROTTLE = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };

test.describe('ICEBOUND M7 AI Racing, Race Management & Competition', () => {
  test('runs Quick Race menu, starting grid, 3-2-1-GO countdown, AI cornering/pack drift, 1/3/5 AI perf, Time Trial & results', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/?freerun=1');

    await page.waitForFunction(() => {
      const api = (window as unknown as { __ICEBOUND__?: IceboundM7Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.race && snap.performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__.getSnapshot());

    await page.getByTestId('debug-toggle').click();

    // 1. Open Race Menu -> select Quick Race, 3 AI, Normal, 1 Lap -> Start Race!
    await page.getByTestId('open-race-menu-btn').click();
    await expect(page.getByTestId('race-menu-overlay')).toBeVisible();
    await page.getByTestId('ai-count-3').click();
    await page.getByTestId('diff-btn-normal').click();
    await page.getByTestId('laps-btn-1').click();
    await page.screenshot({ path: 'test-results/m7-race-menu.png' });
    await page.getByTestId('start-race-btn').click();
    await page.waitForTimeout(250);

    const gridSnap = await getSnap();
    expect(gridSnap.race.state).toBe('COUNTDOWN');
    expect(gridSnap.race.controlsLocked).toBe(true);
    expect(gridSnap.ai.count).toBe(3);
    expect(gridSnap.race.totalRacers).toBe(4);
    await expect(page.getByTestId('countdown-overlay')).toBeVisible();
    await page.screenshot({ path: 'test-results/m7-countdown.png' });

    // Capture crisp 3/4 starting grid shot showing player + Arctic Red, Glacier Blue, Obsidian Black rivals!
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      const p = api.getSnapshot().vehicle.position;
      api.setOrbitPose([p.x - 9.0, p.y + 4.8, p.z + 12.0], [p.x + 11.0, p.y + 0.5, p.z - 2.0]);
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-starting-grid.png' });

    // False-start test: restart fresh into COUNTDOWN, settle grid drop, then hold throttle -> must stay locked!
    await page.evaluate((inp) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.restartRace();
      api.setDriveCameraMode('chase-near');
      api.stepRaceManual(25, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepRaceManual(30, inp);
    }, THROTTLE);
    expect((await getSnap()).race.state).toBe('COUNTDOWN');
    expect((await getSnap()).vehicle.speedKmh).toBeLessThan(3);

    // 2. Finish countdown -> GO! -> Race start screenshot
    await page.evaluate((inp) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.stepRaceManual(200, inp);
    }, ZERO);
    const goSnap = await getSnap();
    expect(goSnap.race.state).toBe('RACING');
    expect(goSnap.race.controlsLocked).toBe(false);

    // Launch cleanly into pack racing!
    await page.evaluate((inp) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.setDriveInputOverride(inp);
      api.stepRaceManual(100, inp);
    }, { ...THROTTLE, nitroRequested: true });
    await page.waitForTimeout(250);
    const racingSnap = await getSnap();
    expect(racingSnap.ai.avgSpeedKmh).toBeGreaterThan(25);
    await page.screenshot({ path: 'test-results/m7-race-start.png' });

    // Continue racing into sweeping track curve -> AI cornering & overtake screenshot
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.stepRaceManual(150, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-race-hud.png' });

    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      const p = api.getSnapshot().vehicle.position;
      api.setOrbitPose([p.x + 16, p.y + 6.5, p.z + 18], [p.x + 4, p.y + 0.5, p.z - 6]);
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-ai-cornering.png' });

    // Pack overtake shot in chase-far with nitro boost
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-far');
      api.stepRaceManual(120, { throttle: 1, brake: 0, steer: -0.1, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-overtake.png' });

    // Frozen lake multi-vehicle showcase shot
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.teleportVehicle(88, 1.8, -62, -2.0);
      api.stepRaceManual(35, { throttle: 0.9, brake: 0, steer: 0.85, handbrake: true, nitroRequested: false });
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-lake-pack-drift.png' });

    // 3. Measure actual performance with 1, 3, and 5 AI opponents
    const perfByAi: Record<string, { fps: number; tris: number; draws: number }> = {};
    for (const count of [1, 3, 5]) {
      await page.evaluate((c) => {
        const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
        api.setDriveInputOverride(null);
        api.startRace({ mode: 'quick-race', difficulty: 'hard', aiCount: c, totalLaps: 2 });
        api.stepRaceManual(240, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      }, count);
      await page.waitForTimeout(450);
      const s = await getSnap();
      expect(s.ai.count).toBe(count);
      perfByAi[`ai${count}`] = {
        fps: Math.round(s.performance.fps * 10) / 10,
        tris: s.performance.triangles,
        draws: s.performance.drawCalls,
      };
    }

    // Debug panel with 5 AI racers active
    await page.getByTestId('debug-toggle').click();
    await page.evaluate(() => {
      document.querySelector('[data-testid="debug-panel"]')?.scrollTo(0, 9999);
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m7-debug-ai-panel.png' });
    await page.getByTestId('debug-toggle').click();

    // 4. Test Time Trial mode (0 AI)
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.startRace({ mode: 'time-trial', difficulty: 'normal', aiCount: 0, totalLaps: 1 });
      api.stepRaceManual(240, { throttle: 0.9, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(250);
    const ttSnap = await getSnap();
    expect(ttSnap.race.mode).toBe('time-trial');
    expect(ttSnap.ai.count).toBe(0);
    await page.screenshot({ path: 'test-results/m7-time-trial.png' });

    // 5. Complete a 1-lap Quick Race genuinely by traversing checkpoints 1->2->3->0 in sequence -> Results!
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM7Api }).__ICEBOUND__;
      api.startRace({ mode: 'quick-race', difficulty: 'easy', aiCount: 3, totalLaps: 1 });
      // Complete countdown
      api.stepRaceManual(230, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      // Drive through exact track checkpoints 1->2->3->0 in sequence (real checkpoint validation!)
      const cps = (api as unknown as { getCheckpoints: () => Array<{ index: number; x: number; y: number; z: number }> }).getCheckpoints();
      for (const idx of [1, 2, 3, 0]) {
        const cp = cps[idx]!;
        api.teleportVehicle(cp.x, cp.y + 1.5, cp.z, 0);
        api.stepRaceManual(10, { throttle: 0.8, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      }
      // Advance 2.0s finish delay -> RESULTS modal
      api.stepRaceManual(130, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(300);
    const resSnap = await getSnap();
    expect(resSnap.race.state).toBe('RESULTS');
    expect(resSnap.race.results).not.toBeNull();
    expect(resSnap.race.results?.standings.length).toBe(4);
    await expect(page.getByTestId('race-results-overlay')).toBeVisible();
    await page.screenshot({ path: 'test-results/m7-results-screen.png' });

    // Return to Race Menu via button
    await page.getByTestId('results-menu-btn').click();
    await expect(page.getByTestId('race-menu-overlay')).toBeVisible();

    console.log(
      'M7_E2E_TELEMETRY',
      JSON.stringify({
        gridRacers: gridSnap.race.totalRacers,
        racingAiAvgKmh: racingSnap.ai.avgSpeedKmh,
        perfByAi,
        timeTrialAiCount: ttSnap.ai.count,
        resultsPos: resSnap.race.results?.playerPosition,
        resultsTimeSec: Math.round((resSnap.race.results?.playerTimeSeconds ?? 0) * 10) / 10,
      }),
    );

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
