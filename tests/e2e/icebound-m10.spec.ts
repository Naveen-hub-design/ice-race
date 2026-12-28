import { expect, test } from '@playwright/test';

interface M10SnapshotLike {
  state: string;
  activeTier: string;
  capabilities: { renderer: string; classification: string };
  display: { displayWidth: number; displayHeight: number; renderWidth: number; renderHeight: number };
  performance: {
    fps: number;
    onePercentLowFps: number;
    avgFrameMs: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
    jsHeapMb: number | null;
  };
  weather: { state: string; visibilityMeters: number };
  ai: { count: number };
  race: { state: string; mode: string };
  vehicle: { speedKmh: number; isDrifting: boolean; nitro: { active: boolean } } | null;
}

interface IceboundM10Api {
  getSnapshot: () => M10SnapshotLike;
  openMainMenu: (screen?: string) => void;
  startRace: (cfg: Record<string, unknown>) => void;
  restartRace: () => void;
  setQualityTier: (tier: string) => void;
  setResolutionPreset: (id: string) => void;
  setWeather: (id: string, instant?: boolean, durationSec?: number) => void;
  setAtmospherePreset: (id: string) => void;
  setDriveCameraMode: (mode: string) => void;
  setNitroAmount: (amount: number) => void;
  stepRaceManual: (steps: number, input: Record<string, unknown>) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  getCheckpoints: () => Array<{ index: number; x: number; y: number; z: number }>;
  previewVehicle: (vid: string, custom: Record<string, string>) => void;
  getSaveData: () => {
    selectedVehicleId: string;
    achievements: string[];
    customizationsByVehicle: Record<string, Record<string, string>>;
  };
}

const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const BOOST = { throttle: 1, brake: 0, steer: 0.45, handbrake: true, nitroRequested: true };

test.describe('ICEBOUND M10 Final QA, Reliability, Benchmarks & Visual Audit', () => {
  test('recovers cleanly from corrupt save JSON, validates 720p/1080p layouts, context-loss recovery, full gameplay matrix & benchmarks', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore expected simulated context-lost engine error log during explicit recovery test
        if (!text.includes('context lost') && !text.includes('CONTEXT_LOST')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // Inject corrupt save JSON before boot to verify safe automatic recovery
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__m10_corrupt_seeded')) {
        localStorage.setItem('icebound_save_v1', '{CORRUPTED_JSON!!!');
        sessionStorage.setItem('__m10_corrupt_seeded', '1');
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.waitForFunction(() => {
      const api = (window as unknown as { __ICEBOUND__?: IceboundM10Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        return api.getSnapshot().state === 'running' && api.getSnapshot().performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__.getSnapshot());

    // Confirm corrupt save recovered safely to APEX-X with zero crashes
    const recoveredSave = await page.evaluate(() =>
      (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__.getSaveData(),
    );
    expect(recoveredSave.selectedVehicleId).toBe('apex-x');
    expect(recoveredSave.achievements).toEqual([]);

    // 1. 720p Main Menu
    await expect(page.getByTestId('main-menu-hub')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m10-main-menu-720p.png' });

    // 2. Repeated Garage entry/exit stability check + capture all 3 vehicles
    for (let i = 0; i < 3; i++) {
      await page.getByTestId('menu-btn-garage').click();
      await expect(page.getByTestId('garage-panel')).toBeVisible();
      await page.getByTestId('hub-back-btn').click();
      await expect(page.getByTestId('main-menu-hub')).toBeVisible();
    }

    await page.getByTestId('menu-btn-vehicles').click();
    await expect(page.getByTestId('vehicle-selection-panel')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m10-garage-apex-x.png' });

    await page.getByTestId('veh-preview-frost-blade').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m10-garage-frost-blade.png' });

    await page.getByTestId('veh-preview-glacier-titan').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m10-garage-glacier-titan.png' });

    // 3. 1080p Main Menu & Settings visual validation
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.getByTestId('hub-back-btn').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m10-main-menu-1080p.png' });

    await page.getByTestId('menu-btn-settings').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m10-settings-1080p.png' });

    // Back to 720p for standardized benchmark & racing screenshots
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.setResolutionPreset('auto');
      api.setQualityTier('MEDIUM');
      api.setAtmospherePreset('golden-sunset');
    });
    await page.waitForTimeout(200);

    // 4. Repeated race restarts + weather gameplay captures
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.startRace({ mode: 'time-trial', difficulty: 'normal', aiCount: 0, totalLaps: 1 });
      api.restartRace();
      api.restartRace();
      api.setDriveCameraMode('chase-near');
      api.setWeather('clear', true);
      api.stepRaceManual(240, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepRaceManual(100, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m10-clear-racing.png' });
    await page.screenshot({ path: 'test-results/m10-time-trial.png' });

    // Debug panel 720p vertical fit & zero speed-card overlap verification!
    if (await page.getByTestId('debug-panel').isHidden()) {
      await page.getByTestId('debug-toggle').click();
    }
    await expect(page.getByTestId('debug-panel')).toBeVisible();
    await page.waitForTimeout(250);
    const panelOverlap = await page.evaluate(() => {
      const dock = document.querySelector('.debug-dock')?.getBoundingClientRect();
      const speed = document.querySelector('.speed-card')?.getBoundingClientRect();
      const panel = document.querySelector('.debug-panel')?.getBoundingClientRect();
      const weatherTel = document.querySelector('[data-testid="weather-telemetry"]')?.getBoundingClientRect();
      return {
        gapPx: dock && speed ? Math.round(speed.top - dock.bottom) : 0,
        weatherVisibleInPanel: Boolean(panel && weatherTel && weatherTel.bottom <= panel.bottom + 8),
        weatherBottomDiff: panel && weatherTel ? Math.round(panel.bottom - weatherTel.bottom) : -999,
      };
    });
    console.log('M10_DEBUG_720P_CHECK', JSON.stringify(panelOverlap));
    expect(panelOverlap.gapPx).toBeGreaterThanOrEqual(16);
    await page.screenshot({ path: 'test-results/m10-debug-720p.png' });
    await page.getByTestId('debug-toggle').click(); // Hide debug for clean racing shots

    // Heavy snow racing
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.setWeather('heavy-snow', true);
      api.stepRaceManual(60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m10-heavy-snow-racing.png' });

    // Blizzard racing
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.setWeather('blizzard', true);
      api.stepRaceManual(60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m10-blizzard-racing.png' });

    // Nitro & drift on frozen lake
    await page.evaluate((inp) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.setWeather('clear', true);
      api.setNitroAmount(100);
      api.teleportVehicle(28, 1.8, -38, 0);
      api.stepRaceManual(25, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepRaceManual(45, inp);
    }, BOOST);
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/m10-nitro-drift.png' });

    // AI racing action shot (5 AI, light snow)
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      api.setWeather('light-snow', true);
      api.startRace({ mode: 'quick-race', difficulty: 'normal', aiCount: 5, totalLaps: 1 });
      api.stepRaceManual(240, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepRaceManual(80, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m10-ai-racing.png' });

    // Complete race -> Results capture
    await page.evaluate((zero) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
      const cps = api.getCheckpoints();
      for (const cp of cps) {
        api.teleportVehicle(cp.x, cp.y + 1.5, cp.z, 0);
        api.stepRaceManual(10, zero);
      }
      const first = cps[0]!;
      api.teleportVehicle(first.x + 12, first.y + 1.5, first.z, 0);
      api.stepRaceManual(180, zero);
    }, ZERO);
    await page.waitForTimeout(250);
    await expect(page.getByTestId('race-results-overlay')).toBeVisible();
    await page.screenshot({ path: 'test-results/m10-race-results.png' });

    // 5. Full M10 Benchmark Matrix (Intel UHD headless Chrome)
    const bench: Array<Record<string, unknown>> = [];
    const cases: ReadonlyArray<{ tier: string; res: string; ai: number; weather: string }> = [
      { tier: 'LOW', res: '720p', ai: 0, weather: 'clear' },
      { tier: 'MEDIUM', res: '720p', ai: 0, weather: 'clear' },
      { tier: 'MEDIUM', res: '720p', ai: 3, weather: 'light-snow' },
      { tier: 'MEDIUM', res: '720p', ai: 5, weather: 'light-snow' },
      { tier: 'MEDIUM', res: '720p', ai: 5, weather: 'blizzard' },
      { tier: 'HIGH', res: '720p', ai: 0, weather: 'heavy-snow' },
      { tier: 'ULTRA', res: '720p', ai: 0, weather: 'clear' },
      { tier: 'MEDIUM', res: '1080p', ai: 3, weather: 'light-snow' },
    ];

    for (const c of cases) {
      await page.evaluate((cfg) => {
        const api = (window as unknown as { __ICEBOUND__: IceboundM10Api }).__ICEBOUND__;
        api.setQualityTier(cfg.tier);
        api.setResolutionPreset(cfg.res);
        api.setWeather(cfg.weather, true);
        api.startRace({
          mode: cfg.ai > 0 ? 'quick-race' : 'time-trial',
          difficulty: 'normal',
          aiCount: cfg.ai,
          totalLaps: 1,
        });
      }, c);
      await page.waitForTimeout(1400);
      const s = await getSnap();
      bench.push({
        tier: s.activeTier,
        render: `${s.display.renderWidth}x${s.display.renderHeight}`,
        ai: s.ai.count,
        weather: s.weather.state,
        gpu: s.capabilities.renderer,
        fps: Number(s.performance.fps.toFixed(1)),
        low1: Math.round(s.performance.onePercentLowFps),
        frameMs: Number(s.performance.avgFrameMs.toFixed(1)),
        draws: s.performance.drawCalls,
        tris: s.performance.triangles,
        heapMb: s.performance.jsHeapMb,
      });
    }
    console.log('M10_BENCHMARK_MATRIX', JSON.stringify(bench));

    // 6. WebGL2 context loss & recovery test
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (canvas) canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    });
    await page.waitForTimeout(200);
    expect((await getSnap()).state).toBe('context-lost');
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (canvas) canvas.dispatchEvent(new Event('webglcontextrestored'));
    });
    await page.waitForTimeout(200);
    expect((await getSnap()).state).toBe('running');

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
