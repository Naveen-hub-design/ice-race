import { expect, test } from '@playwright/test';

interface M3SnapshotLike {
  state: string;
  activeTier: string;
  atmospherePresetId: string;
  cameraPresetId: string;
  world: {
    shadows: { csmActive: boolean; cascadeCount: number };
    lake: {
      planarActive: boolean;
      parallaxSteps: number;
      secondaryCracks: boolean;
      reflectionRenders: number;
    };
  };
  performance: {
    fps: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
  };
}

test.describe('ICEBOUND M3 Advanced Snow & Ice Materials', () => {
  test('verifies shader variants, material showcase close-ups, and lighting presets with zero errors', async ({ page }) => {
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
      const api = (window as unknown as { __ICEBOUND__?: { getSnapshot: () => M3SnapshotLike } }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 30_000 });

    const getSnap = () =>
      page.evaluate(() =>
        (window as unknown as { __ICEBOUND__: { getSnapshot: () => M3SnapshotLike } }).__ICEBOUND__.getSnapshot(),
      );

    // Verify shader variant flags across LOW -> MEDIUM -> HIGH -> ULTRA.
    await page.getByTestId('quality-btn-LOW').click();
    await page.waitForTimeout(300);
    const lowSnap = await getSnap();
    expect(lowSnap.world.lake.parallaxSteps).toBe(0);
    expect(lowSnap.world.lake.secondaryCracks).toBe(false);

    await page.getByTestId('quality-btn-MEDIUM').click();
    await page.waitForTimeout(350);
    const medSnap = await getSnap();
    expect(medSnap.world.lake.parallaxSteps).toBe(3);
    expect(medSnap.world.lake.secondaryCracks).toBe(false);

    await page.getByTestId('quality-btn-HIGH').click();
    await page.waitForTimeout(450);
    const highSnap = await getSnap();
    expect(highSnap.world.lake.parallaxSteps).toBe(6);
    expect(highSnap.world.lake.secondaryCracks).toBe(true);
    expect(highSnap.world.lake.planarActive).toBe(true);
    expect(highSnap.world.shadows.csmActive).toBe(true);

    // Capture all 5 M3 Material Showcase close-ups on HIGH (debug hidden).
    await page.getByTestId('debug-toggle').click();

    const showcaseTargets: ReadonlyArray<{ id: string; file: string }> = [
      { id: 'mat-powder', file: 'test-results/m3-mat-powder.png' },
      { id: 'mat-track', file: 'test-results/m3-mat-track.png' },
      { id: 'mat-ice', file: 'test-results/m3-mat-ice.png' },
      { id: 'mat-glacier', file: 'test-results/m3-mat-glacier.png' },
      { id: 'mat-granite', file: 'test-results/m3-mat-granite.png' },
    ];

    for (const target of showcaseTargets) {
      await page.evaluate((presetId) => {
        (window as unknown as { __ICEBOUND__: { setCameraPreset: (id: string) => void } }).__ICEBOUND__.setCameraPreset(presetId);
      }, target.id);
      await page.waitForTimeout(400);
      const snap = await getSnap();
      expect(snap.cameraPresetId).toBe(target.id);
      await page.screenshot({ path: target.file });
    }

    // Capture Golden Sunset, Crisp Sunrise, and Polar Twilight across the frozen lake.
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: { setCameraPreset: (id: string) => void } }).__ICEBOUND__.setCameraPreset('frozen-lake');
    });

    for (const atmo of [
      { id: 'golden-sunset', file: 'test-results/m3-lake-sunset.png' },
      { id: 'crisp-sunrise', file: 'test-results/m3-lake-sunrise.png' },
      { id: 'polar-twilight', file: 'test-results/m3-lake-twilight.png' },
    ]) {
      await page.evaluate((presetId) => {
        (window as unknown as { __ICEBOUND__: { setAtmospherePreset: (id: string) => void } }).__ICEBOUND__.setAtmospherePreset(presetId);
      }, atmo.id);
      await page.waitForTimeout(400);
      await page.screenshot({ path: atmo.file });
    }

    // Capture updated M3 Hero Valley for side-by-side comparison vs M2 baseline.
    await page.evaluate(() => {
      const api = (window as unknown as {
        __ICEBOUND__: { setAtmospherePreset: (id: string) => void; setCameraPreset: (id: string) => void };
      }).__ICEBOUND__;
      api.setAtmospherePreset('golden-sunset');
      api.setCameraPreset('hero-valley');
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m3-hero-valley.png' });

    console.log('M3_E2E_TELEMETRY', JSON.stringify({
      low: { fps: Math.round(lowSnap.performance.fps * 10) / 10, tris: lowSnap.performance.triangles, draws: lowSnap.performance.drawCalls, parallax: lowSnap.world.lake.parallaxSteps },
      medium: { fps: Math.round(medSnap.performance.fps * 10) / 10, tris: medSnap.performance.triangles, draws: medSnap.performance.drawCalls, parallax: medSnap.world.lake.parallaxSteps },
      high: { fps: Math.round(highSnap.performance.fps * 10) / 10, tris: highSnap.performance.triangles, draws: highSnap.performance.drawCalls, parallax: highSnap.world.lake.parallaxSteps, branching: highSnap.world.lake.secondaryCracks, lakeRenders: highSnap.world.lake.reflectionRenders },
    }));

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
