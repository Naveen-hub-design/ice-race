import { expect, test } from '@playwright/test';

interface M9SnapshotLike {
  state: string;
  activeTier: string;
  performance: { fps: number; frameCount: number; drawCalls: number; triangles: number };
  weather: {
    state: string;
    targetState: string;
    transitionProgress: number;
    windSpeedMps: number;
    gustFactor: number;
    isGusting: boolean;
    visibilityMeters: number;
    gripScale: number;
    powderDragScale: number;
    accumulationAmount: number;
  };
  race: { state: string };
}

interface IceboundM9Api {
  getSnapshot: () => M9SnapshotLike;
  setWeather: (id: string, instant?: boolean, durationSec?: number) => void;
  setAtmospherePreset: (id: string) => void;
  setAtmosphereSmooth: (id: string, durationSec?: number) => void;
  setCameraPreset: (id: string) => void;
  setDriveCameraMode: (mode: string) => void;
  setDriveInputOverride: (state: Record<string, unknown> | null) => void;
  stepRaceManual: (steps: number, input: Record<string, unknown>) => void;
  resetVehicle: (toStart?: boolean) => void;
  startRace: (cfg: Record<string, unknown>) => void;
}

test.describe('ICEBOUND M9 Dynamic Weather, Living Environment & Audio', () => {
  test('verifies all weather states, smooth transitions, day-lighting blends, driving stability & captures 9 visual audit shots', async ({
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
      const api = (window as unknown as { __ICEBOUND__?: IceboundM9Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        return api.getSnapshot().state === 'running' && api.getSnapshot().performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__.getSnapshot());

    // 1. Clear alpine environment
    await page.getByTestId('debug-toggle').click(); // Hide debug for clean cinematic shots
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setAtmospherePreset('golden-sunset');
      api.setWeather('clear', true);
      api.setCameraPreset('hero-valley');
    });
    await page.waitForTimeout(350);
    expect((await getSnap()).weather.state).toBe('clear');
    expect((await getSnap()).weather.visibilityMeters).toBeGreaterThan(1000);
    await page.screenshot({ path: 'test-results/m9-clear.png' });

    // 2. Light snowfall
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__.setWeather('light-snow', true);
    });
    await page.waitForTimeout(350);
    expect((await getSnap()).weather.state).toBe('light-snow');
    await page.screenshot({ path: 'test-results/m9-light-snow.png' });

    // 3. Heavy snowfall
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__.setWeather('heavy-snow', true);
    });
    await page.waitForTimeout(350);
    expect((await getSnap()).weather.state).toBe('heavy-snow');
    await page.screenshot({ path: 'test-results/m9-heavy-snow.png' });

    // 4. Golden Sunset snowfall close to track/vehicle
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setAtmospherePreset('golden-sunset');
      api.setWeather('heavy-snow', true);
      api.setDriveCameraMode('chase-near');
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m9-sunset-snowfall.png' });

    // 5. Wind gusts across alpine valley
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setCameraPreset('track-ridge');
      api.setWeather('blizzard', true);
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m9-wind-gusts.png' });

    // 6. Blizzard driving with live vehicle acceleration & reset safety
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setAtmospherePreset('golden-sunset');
      api.setWeather('blizzard', true);
      api.setDriveCameraMode('chase-near');
      api.stepRaceManual(110, { throttle: 1, brake: 0, steer: 0.08, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(350);
    const blizzSnap = await getSnap();
    expect(blizzSnap.weather.gripScale).toBeCloseTo(0.86, 2);
    expect(blizzSnap.weather.visibilityMeters).toBeLessThan(250);
    await page.screenshot({ path: 'test-results/m9-blizzard-driving.png' });

    // Reset vehicle during blizzard stays clean & stable
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__.resetVehicle(true);
    });

    // 7. Polar Twilight blizzard
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setAtmospherePreset('polar-twilight');
      api.setWeather('blizzard', true);
      api.setDriveCameraMode('chase-near');
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/m9-twilight-blizzard.png' });

    // 8. Smooth weather + day transition mid-blend capture
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setAtmosphereSmooth('crisp-sunrise', 3.0);
      api.setWeather('clear', false, 3.0);
    });
    await page.waitForTimeout(950);
    const transSnap = await getSnap();
    expect(transSnap.weather.transitionProgress).toBeGreaterThan(0.05);
    expect(transSnap.weather.transitionProgress).toBeLessThan(1.0);
    await page.screenshot({ path: 'test-results/m9-weather-transition.png' });

    // 9. Open Debug panel displaying live weather controls & telemetry
    await page.getByTestId('debug-toggle').click();
    await expect(page.getByTestId('weather-telemetry')).toBeVisible();
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__;
      api.setWeather('heavy-snow', true);
      api.setAtmospherePreset('golden-sunset');
    });
    await page.waitForTimeout(300);
    const finalSnap = await getSnap();
    console.log('M9_E2E_TELEMETRY', JSON.stringify({
      tier: finalSnap.activeTier,
      fps: Number(finalSnap.performance.fps.toFixed(1)),
      draws: finalSnap.performance.drawCalls,
      tris: finalSnap.performance.triangles,
      weather: finalSnap.weather,
    }));
    await page.screenshot({ path: 'test-results/m9-debug-telemetry.png' });

    // Verify Time Trial compatibility during heavy snow
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundM9Api }).__ICEBOUND__.startRace({
        mode: 'time-trial',
        difficulty: 'normal',
        aiCount: 0,
        totalLaps: 1,
      });
    });
    await page.waitForTimeout(200);
    expect((await getSnap()).weather.state).toBe('heavy-snow');

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
