import { expect, test } from '@playwright/test';

interface EngineSnapshotLike {
  state: string;
  activeTier: string;
  atmospherePresetId: string;
  capabilities: {
    webgl2Supported: boolean;
    backend: string;
    maxTextureSize: number;
    renderer: string;
    debugRendererInfoExposed: boolean;
    classification: string;
    recommendedTier: string;
  };
  pipeline: {
    postProcessingActive: boolean;
    renderTargetType: string;
    bloomActive: boolean;
    colorGradingActive: boolean;
  };
  performance: {
    frameCount: number;
    triangles: number;
    drawCalls: number;
  };
  viewport: {
    width: number;
    height: number;
    pixelRatio: number;
  };
}

test.describe('ICEBOUND M1 Foundation', () => {
  test('boots WebGL2, renders foundation scene, switches profiles and resizes cleanly', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/?freerun=1');

    // Wait for loading screen to disappear and engine to reach running state.
    await page.waitForFunction(() => {
      const api = (window as unknown as { __ICEBOUND__?: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 25_000 });

    const loadingScreen = page.getByTestId('loading-screen');
    await expect(loadingScreen).toHaveClass(/is-hidden/);

    const canvas = page.locator('canvas.game-canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width).toBeGreaterThan(1000);
    expect(box?.height).toBeGreaterThan(600);

    const initialSnap = await page.evaluate(() => {
      return (window as unknown as { __ICEBOUND__: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__.getSnapshot();
    });

    expect(initialSnap.capabilities.webgl2Supported).toBe(true);
    expect(initialSnap.capabilities.backend).toBe('webgl2');
    expect(initialSnap.capabilities.maxTextureSize).toBeGreaterThanOrEqual(4096);
    expect(initialSnap.performance.triangles).toBeGreaterThan(1000);
    expect(initialSnap.performance.drawCalls).toBeGreaterThan(0);

    // Capture initial golden sunset screenshot for visual verification.
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m1-initial-sunset.png' });

    // Switch quality profiles via UI and verify pipeline reflects each tier.
    await page.getByTestId('quality-btn-LOW').click();
    await page.waitForTimeout(250);
    const lowSnap = await page.evaluate(() => {
      return (window as unknown as { __ICEBOUND__: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__.getSnapshot();
    });
    expect(lowSnap.activeTier).toBe('LOW');
    expect(lowSnap.pipeline.postProcessingActive).toBe(false);
    expect(lowSnap.pipeline.renderTargetType).toBe('direct');
    expect(lowSnap.performance.triangles).toBeLessThan(initialSnap.performance.triangles);
    await page.screenshot({ path: 'test-results/m1-profile-low.png' });

    await page.getByTestId('quality-btn-ULTRA').click();
    await page.waitForTimeout(350);
    const ultraSnap = await page.evaluate(() => {
      return (window as unknown as { __ICEBOUND__: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__.getSnapshot();
    });
    expect(ultraSnap.activeTier).toBe('ULTRA');
    expect(ultraSnap.pipeline.postProcessingActive).toBe(true);
    expect(ultraSnap.pipeline.bloomActive).toBe(true);
    expect(ultraSnap.performance.triangles).toBeGreaterThan(lowSnap.performance.triangles);

    // Switch atmosphere preset to Crisp Sunrise and Polar Twilight.
    await page.getByTestId('atmo-btn-crisp-sunrise').click();
    await page.waitForTimeout(350);
    const sunriseSnap = await page.evaluate(() => {
      return (window as unknown as { __ICEBOUND__: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__.getSnapshot();
    });
    expect(sunriseSnap.atmospherePresetId).toBe('crisp-sunrise');
    await page.screenshot({ path: 'test-results/m1-atmosphere-sunrise.png' });

    await page.getByTestId('atmo-btn-polar-twilight').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m1-atmosphere-twilight.png' });

    // Verify debug panel toggle button works.
    await page.getByTestId('debug-toggle').click();
    await expect(page.getByTestId('debug-panel')).toBeHidden();
    await page.getByTestId('debug-toggle').click();
    await expect(page.getByTestId('debug-panel')).toBeVisible();

    // Verify viewport resize updates canvas and engine snapshot.
    await page.setViewportSize({ width: 960, height: 540 });
    await page.waitForTimeout(250);
    const resizedSnap = await page.evaluate(() => {
      return (window as unknown as { __ICEBOUND__: { getSnapshot: () => EngineSnapshotLike } }).__ICEBOUND__.getSnapshot();
    });
    expect(resizedSnap.viewport.width).toBe(960);
    expect(resizedSnap.viewport.height).toBe(540);

    // Check non-blank pixels via canvas screenshot variance.
    const pngBuffer = await canvas.screenshot();
    expect(pngBuffer.length).toBeGreaterThan(10_000);

    // Restore golden sunset on HIGH and capture clean screenshot with debug closed.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByTestId('quality-btn-HIGH').click();
    await page.getByTestId('atmo-btn-golden-sunset').click();
    await page.getByTestId('debug-toggle').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m1-clean-viewport.png' });

    // Report telemetry to test stdout for M1 report documentation.
    console.log('M1_E2E_TELEMETRY', JSON.stringify({
      renderer: initialSnap.capabilities.renderer,
      debugRendererInfoExposed: initialSnap.capabilities.debugRendererInfoExposed,
      classification: initialSnap.capabilities.classification,
      recommendedTier: initialSnap.capabilities.recommendedTier,
      maxTextureSize: initialSnap.capabilities.maxTextureSize,
      initialPipeline: initialSnap.pipeline,
      lowTriangles: lowSnap.performance.triangles,
      ultraTriangles: ultraSnap.performance.triangles,
    }));

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
