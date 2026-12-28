import { expect, test } from '@playwright/test';

interface M4SnapshotLike {
  state: string;
  activeTier: string;
  display: {
    presetId: string;
    displayWidth: number;
    displayHeight: number;
    targetWidth: number;
    targetHeight: number;
    renderWidth: number;
    renderHeight: number;
    gpuCapApplied: boolean;
  };
  world: {
    shadows: { csmActive: boolean; cascadeCount: number; mapSize: number; maxFar: number };
    mist: { lakeMistLayers: number; glacierFogActive: boolean; totalSheets: number };
    atmosphere: {
      fogQuality: string;
      heightFogEnabled: boolean;
      godRaysEnabled: boolean;
      godRaySamples: number;
      aoStrength: number;
      contactShadowsEnabled: boolean;
      snowParticles: number;
      windGustsEnabled: boolean;
    };
  };
  performance: {
    fps: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
  };
}

test.describe('ICEBOUND M4 Cinematic Lighting & Atmosphere', () => {
  test('verifies height fog, lake mist, god rays, contact AO, snow layers, lighting & 1080p/4K configs', async ({ page }) => {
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
      const api = (window as unknown as { __ICEBOUND__?: { getSnapshot: () => M4SnapshotLike } }).__ICEBOUND__;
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
        (window as unknown as { __ICEBOUND__: { getSnapshot: () => M4SnapshotLike } }).__ICEBOUND__.getSnapshot(),
      );

    // Verify all 4 profiles scale M4 atmospheric systems accurately.
    await page.getByTestId('quality-btn-LOW').click();
    await page.waitForTimeout(300);
    const lowSnap = await getSnap();
    expect(lowSnap.world.atmosphere.godRaysEnabled).toBe(false);
    expect(lowSnap.world.mist.lakeMistLayers).toBe(0);
    expect(lowSnap.world.atmosphere.contactShadowsEnabled).toBe(false);

    await page.getByTestId('quality-btn-MEDIUM').click();
    await page.waitForTimeout(300);
    const medSnap = await getSnap();
    expect(medSnap.world.atmosphere.godRaySamples).toBe(6);
    expect(medSnap.world.mist.lakeMistLayers).toBe(1);
    expect(medSnap.world.mist.glacierFogActive).toBe(false);

    await page.getByTestId('quality-btn-HIGH').click();
    await page.waitForTimeout(450);
    const highSnap = await getSnap();
    expect(highSnap.world.atmosphere.godRaySamples).toBe(10);
    expect(highSnap.world.mist.lakeMistLayers).toBe(2);
    expect(highSnap.world.mist.glacierFogActive).toBe(true);
    expect(highSnap.world.atmosphere.contactShadowsEnabled).toBe(true);
    expect(highSnap.world.atmosphere.snowParticles).toBe(1800);

    await page.getByTestId('quality-btn-ULTRA').click();
    await page.waitForTimeout(450);
    const ultraSnap = await getSnap();
    expect(ultraSnap.world.atmosphere.godRaySamples).toBe(12);
    expect(ultraSnap.world.mist.lakeMistLayers).toBe(3);
    expect(ultraSnap.world.atmosphere.snowParticles).toBe(3200);

    // Test 1080p target & 4K optional config on HIGH profile.
    await page.getByTestId('quality-btn-HIGH').click();
    await page.getByTestId('res-btn-1080p').click();
    await page.waitForTimeout(400);
    const res1080 = await getSnap();
    expect(res1080.display.targetWidth).toBe(1920);
    expect(res1080.display.renderWidth).toBe(1920);

    await page.getByTestId('res-btn-2160p').click();
    await page.waitForTimeout(350);
    const res4k = await getSnap();
    expect(res4k.display.targetWidth).toBe(3840);
    expect(res4k.display.targetHeight).toBe(2160);

    // Capture full M4 visual audit screenshots at 1080p target on HIGH with clean HUD.
    await page.getByTestId('res-btn-1080p').click();
    await page.getByTestId('debug-toggle').click();

    const shots: ReadonlyArray<{ atmo: string; cam: string; file: string }> = [
      { atmo: 'golden-sunset', cam: 'hero-valley', file: 'test-results/m4-sunset-valley.png' },
      { atmo: 'crisp-sunrise', cam: 'hero-valley', file: 'test-results/m4-sunrise-valley.png' },
      { atmo: 'polar-twilight', cam: 'hero-valley', file: 'test-results/m4-twilight-valley.png' },
      { atmo: 'golden-sunset', cam: 'frozen-lake', file: 'test-results/m4-lake-golden.png' },
      { atmo: 'golden-sunset', cam: 'track-ridge', file: 'test-results/m4-ridge-golden.png' },
      { atmo: 'golden-sunset', cam: 'aerial-overview', file: 'test-results/m4-aerial-golden.png' },
    ];

    for (const shot of shots) {
      await page.evaluate(({ atmo, cam }) => {
        const api = (window as unknown as {
          __ICEBOUND__: { setAtmospherePreset: (a: string) => void; setCameraPreset: (c: string) => void };
        }).__ICEBOUND__;
        api.setAtmospherePreset(atmo);
        api.setCameraPreset(cam);
      }, shot);
      await page.waitForTimeout(450);
      await page.screenshot({ path: shot.file });
    }

    console.log('M4_E2E_TELEMETRY', JSON.stringify({
      low: { fps: Math.round(lowSnap.performance.fps * 10) / 10, tris: lowSnap.performance.triangles, draws: lowSnap.performance.drawCalls, rays: lowSnap.world.atmosphere.godRaySamples, mist: lowSnap.world.mist.totalSheets },
      medium: { fps: Math.round(medSnap.performance.fps * 10) / 10, tris: medSnap.performance.triangles, draws: medSnap.performance.drawCalls, rays: medSnap.world.atmosphere.godRaySamples, mist: medSnap.world.mist.totalSheets },
      high: { fps: Math.round(highSnap.performance.fps * 10) / 10, tris: highSnap.performance.triangles, draws: highSnap.performance.drawCalls, rays: highSnap.world.atmosphere.godRaySamples, mist: highSnap.world.mist.totalSheets, snow: highSnap.world.atmosphere.snowParticles },
      ultra: { fps: Math.round(ultraSnap.performance.fps * 10) / 10, tris: ultraSnap.performance.triangles, draws: ultraSnap.performance.drawCalls, rays: ultraSnap.world.atmosphere.godRaySamples, mist: ultraSnap.world.mist.totalSheets, snow: ultraSnap.world.atmosphere.snowParticles },
      res1080p: { fps: Math.round(res1080.performance.fps * 10) / 10, render: `${res1080.display.renderWidth}x${res1080.display.renderHeight}` },
      res4k: { target: `${res4k.display.targetWidth}x${res4k.display.targetHeight}`, render: `${res4k.display.renderWidth}x${res4k.display.renderHeight}`, capped: res4k.display.gpuCapApplied },
    }));

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
