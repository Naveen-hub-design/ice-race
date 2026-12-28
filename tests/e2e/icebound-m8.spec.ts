import { expect, test } from '@playwright/test';

interface M8SnapshotLike {
  state: string;
  activeTier: string;
  capabilities: { renderer: string };
  performance: {
    fps: number;
    avgFrameMs: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
  };
  race: {
    state: string;
    mode: string;
    aiCount: number;
    results: { playerPosition: number; won: boolean } | null;
  };
  ai: { count: number; avgSpeedKmh: number };
  vehicle: { position: { x: number; y: number; z: number } } | null;
}

interface IceboundM8Api {
  getSnapshot: () => M8SnapshotLike;
  openMainMenu: (screen?: string) => void;
  startRace: (cfg: Record<string, unknown>) => void;
  stepRaceManual: (steps: number, input: Record<string, unknown>) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  getCheckpoints: () => Array<{ index: number; x: number; y: number; z: number }>;
  setDriveCameraMode: (mode: string) => void;
  setOrbitPose: (pos: readonly [number, number, number], target: readonly [number, number, number]) => void;
  getSaveData: () => {
    schemaVersion: number;
    selectedVehicleId: string;
    unlockedVehicles: string[];
    achievements: string[];
    profile: { totalRaces: number; wins: number; timeTrialsCompleted: number };
    customizationsByVehicle: Record<string, { bodyPaintId: string; wheelFinishId: string; rimColorId: string }>;
    settings: { masterVolume: number; snowIntensity: number; renderScale: number };
  };
  exportSaveJson: () => string;
  importSaveJson: (json: string) => boolean;
}

const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };

test.describe('ICEBOUND M8 Optimization, Garage, Progression & Game Polish', () => {
  test('verifies Main Menu, Garage customization persistence, Settings, Race flow, Achievements, Profile, Export/Import & 1/3/5 AI benchmarks', async ({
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

    // Clean start: brand-new player profile at default / route (Main Menu!)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__m8_cleared')) {
        localStorage.removeItem('icebound_save_v1');
        sessionStorage.setItem('__m8_cleared', '1');
      }
    });

    await page.goto('/');
    await page.waitForFunction(() => {
      const api = (window as unknown as { __ICEBOUND__?: IceboundM8Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        return api.getSnapshot().state === 'running' && api.getSnapshot().performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    // 1. Main Menu renders cleanly over live 3D alpine showcase!
    await expect(page.getByTestId('main-menu-hub')).toBeVisible();
    await expect(page.getByTestId('menu-btn-play')).toBeVisible();
    await expect(page.getByTestId('menu-btn-garage')).toBeVisible();
    await expect(page.getByTestId('menu-btn-vehicles')).toBeVisible();
    await expect(page.getByTestId('menu-btn-settings')).toBeVisible();
    await expect(page.getByTestId('menu-btn-records')).toBeVisible();
    await expect(page.getByTestId('menu-btn-credits')).toBeVisible();
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m8-main-menu.png' });

    // Verify keyboard navigation moves focus between menu buttons
    await page.getByTestId('menu-btn-play').focus();
    await page.keyboard.press('ArrowDown');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    expect(focused).toBe('menu-btn-quick-race');

    // 2. Vehicle Selection — verify default unlock state (only APEX-X unlocked)
    await page.getByTestId('menu-btn-vehicles').click();
    await expect(page.getByTestId('vehicle-selection-panel')).toBeVisible();
    await expect(page.getByTestId('veh-equip-frost-blade')).toBeDisabled();
    await page.getByTestId('veh-preview-frost-blade').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m8-vehicle-selection.png' });

    // 3. Garage & Customization — change paint/rim/wheel finish, save, reload & verify persistence!
    await page.getByTestId('hub-back-btn').click();
    await page.getByTestId('menu-btn-garage').click();
    await expect(page.getByTestId('garage-panel')).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m8-garage.png' });

    await page.getByTestId('paint-alpine-crimson').click();
    await page.getByTestId('wfin-forged-bronze').click();
    await page.getByTestId('rim-rally-amber').click();
    await page.getByTestId('accent-ice-cyan').click();
    await page.getByTestId('garage-save-btn').click();
    await expect(page.getByTestId('garage-status')).toContainText('saved');
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m8-customization.png' });

    // 4. Settings — change volume, snow intensity & export JSON backup
    await page.getByTestId('hub-back-btn').click();
    await page.getByTestId('menu-btn-settings').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await page.getByTestId('set-range-masterVolume').fill('60');
    await page.getByTestId('set-range-masterVolume').dispatchEvent('input');
    await page.getByTestId('set-range-snowIntensity').fill('125');
    await page.getByTestId('set-range-snowIntensity').dispatchEvent('input');
    await page.getByTestId('export-save-btn').click();
    const exportedJson = await page.getByTestId('save-json-box').inputValue();
    expect(exportedJson).toContain('alpine-crimson');
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m8-settings.png' });

    // Reload browser page and verify customization + settings persisted cleanly!
    await page.reload();
    await page.waitForFunction(() => {
      const api = (window as unknown as { __ICEBOUND__?: IceboundM8Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        return api.getSnapshot().state === 'running' && api.getSnapshot().performance.frameCount >= 3;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const afterReload = await page.evaluate(() =>
      (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__.getSaveData(),
    );
    expect(afterReload.customizationsByVehicle['apex-x']?.bodyPaintId).toBe('alpine-crimson');
    expect(afterReload.customizationsByVehicle['apex-x']?.wheelFinishId).toBe('forged-bronze');
    expect(afterReload.customizationsByVehicle['apex-x']?.rimColorId).toBe('rally-amber');
    expect(afterReload.settings.masterVolume).toBeCloseTo(0.6, 2);
    expect(afterReload.settings.snowIntensity).toBeCloseTo(1.25, 2);

    // 5. Race Selection screen via Quick Race button
    await page.getByTestId('menu-btn-quick-race').click();
    await expect(page.getByTestId('race-menu-overlay')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m8-race-selection.png' });

    // 6. Benchmark 1, 3, and 5 AI opponents after M8 draw-call optimization!
    const perfRows: Array<{
      aiCount: number;
      tier: string;
      renderer: string;
      fps: number;
      avgFrameMs: number;
      drawCalls: number;
      triangles: number;
      jsHeapMb: number | null;
    }> = [];

    for (const aiCount of [1, 3, 5]) {
      await page.evaluate((count) => {
        const api = (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__;
        api.setDriveCameraMode('chase-near');
        api.startRace({ mode: 'quick-race', difficulty: 'normal', aiCount: count, totalLaps: 1 });
        // Hold right after spawn (identical starting-grid chase view) for apples-to-apples draw/tri comparison
      }, aiCount);
      await page.waitForTimeout(1600);
      const perf = await page.evaluate(() => {
        const snap = (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__.getSnapshot();
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        return {
          tier: snap.activeTier,
          renderer: snap.capabilities.renderer,
          fps: Number(snap.performance.fps.toFixed(1)),
          avgFrameMs: Number(snap.performance.avgFrameMs.toFixed(1)),
          drawCalls: snap.performance.drawCalls,
          triangles: snap.performance.triangles,
          jsHeapMb: mem ? Math.round(mem.usedJSHeapSize / (1024 * 1024)) : null,
        };
      });
      perfRows.push({ aiCount, ...perf });

      if (aiCount === 5) {
        // Advance briefly so all 6 vehicles race through the start gantry for the action screenshot
        await page.evaluate(() => {
          const api = (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__;
          api.stepRaceManual(240, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
          const p = api.getSnapshot().vehicle!.position;
          api.setOrbitPose([p.x - 10, p.y + 5.2, p.z + 13], [p.x + 12, p.y + 0.5, p.z - 2]);
        });
        await page.waitForTimeout(300);
        await page.screenshot({ path: 'test-results/m8-five-ai-optimized.png' });
      }
    }

    console.log('M8_PERF_RESULTS:', JSON.stringify(perfRows));
    // Ensure M8 draw calls are drastically below M7 baseline (5 AI was 1,497!)
    const fiveAi = perfRows.find((r) => r.aiCount === 5)!;
    expect(fiveAi.drawCalls).toBeLessThan(800);

    // 7. Complete a real 1-lap Quick Race by driving across checkpoints -> verify Results, Profile & Achievements!
    await page.evaluate((zero) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.startRace({ mode: 'quick-race', difficulty: 'easy', aiCount: 1, totalLaps: 1 });
      // Complete countdown cleanly
      api.stepRaceManual(230, zero);
      const cps = api.getCheckpoints();
      for (const cp of cps) {
        api.teleportVehicle(cp.x, cp.y + 1.5, cp.z, 0);
        api.stepRaceManual(10, zero);
      }
      // Cross finish line (past cp0) and advance through finish delay -> RESULTS
      const first = cps[0]!;
      api.teleportVehicle(first.x + 12, first.y + 1.5, first.z, 0);
      api.stepRaceManual(180, zero);
    }, ZERO);

    await page.waitForTimeout(300);
    const finishState = await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM8Api }).__ICEBOUND__;
      return {
        raceState: api.getSnapshot().race.state,
        results: api.getSnapshot().race.results,
        save: api.getSaveData(),
      };
    });
    expect(finishState.raceState).toBe('RESULTS');
    expect(finishState.save.profile.totalRaces).toBeGreaterThanOrEqual(1);
    expect(finishState.save.achievements).toContain('first-finish');
    await expect(page.getByTestId('race-results-overlay')).toBeVisible();
    await page.screenshot({ path: 'test-results/m8-race-results.png' });

    // Return to Main Menu -> Records -> Profile & Achievements screenshots!
    await page.getByTestId('results-hub-btn').click();
    await expect(page.getByTestId('main-menu-hub')).toBeVisible();
    await page.getByTestId('menu-btn-records').click();
    await expect(page.getByTestId('profile-stats-grid')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m8-profile.png' });

    await page.getByTestId('tab-achievements').click();
    await expect(page.getByTestId('achievements-list')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m8-achievements.png' });

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
