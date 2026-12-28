import { expect, test } from '@playwright/test';

interface DisplaySnapshotLike {
  state: string;
  performance: { frameCount: number };
  capabilities: { classification: string };
  display: {
    presetId: string;
    displayWidth: number;
    displayHeight: number;
    targetWidth: number;
    targetHeight: number;
    renderWidth: number;
    renderHeight: number;
    userRenderScale: number;
    effectiveScale: number;
    gpuCapApplied: boolean;
    gpuCapReason: string | null;
  };
}

test.describe('ICEBOUND Display & Resolution Support', () => {
  test('supports 720p/1080p/1440p/4K presets, render scale, GPU cap, and aspect preservation', async ({ page }) => {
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
      const api = (window as unknown as { __ICEBOUND__?: { getSnapshot: () => DisplaySnapshotLike } }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.performance.frameCount >= 4;
      } catch {
        return false;
      }
    }, undefined, { timeout: 30_000 });

    const getSnap = () =>
      page.evaluate(() =>
        (window as unknown as { __ICEBOUND__: { getSnapshot: () => DisplaySnapshotLike } }).__ICEBOUND__.getSnapshot(),
      );

    // 1. Select 1920x1080 primary target resolution inside 1280x720 window.
    await page.getByTestId('res-btn-1080p').click();
    await page.waitForTimeout(300);
    const fhdSnap = await getSnap();
    expect(fhdSnap.display.presetId).toBe('1080p');
    expect(fhdSnap.display.displayWidth).toBe(1280);
    expect(fhdSnap.display.displayHeight).toBe(720);
    expect(fhdSnap.display.targetWidth).toBe(1920);
    expect(fhdSnap.display.targetHeight).toBe(1080);
    expect(fhdSnap.display.renderWidth).toBe(1920);
    expect(fhdSnap.display.renderHeight).toBe(1080);
    await page.screenshot({ path: 'test-results/display-1080p-ui.png' });

    // 2. Render scale slider reduces INTERNAL buffer without changing DISPLAY CSS box.
    await page.getByTestId('render-scale-slider').fill('60');
    await page.getByTestId('render-scale-slider').dispatchEvent('input');
    await page.waitForTimeout(250);
    const scaledSnap = await getSnap();
    expect(scaledSnap.display.displayWidth).toBe(1280);
    expect(scaledSnap.display.displayHeight).toBe(720);
    expect(scaledSnap.display.renderWidth).toBe(1152);
    expect(scaledSnap.display.renderHeight).toBe(648);

    // Restore 100% and test optional 4K output — integrated GPU must cap internal render safely!
    await page.getByTestId('render-scale-slider').fill('100');
    await page.getByTestId('render-scale-slider').dispatchEvent('input');
    await page.getByTestId('res-btn-2160p').click();
    await page.waitForTimeout(300);
    const fourKSnap = await getSnap();
    expect(fourKSnap.display.targetWidth).toBe(3840);
    expect(fourKSnap.display.targetHeight).toBe(2160);
    if (fourKSnap.capabilities.classification !== 'discrete') {
      expect(fourKSnap.display.gpuCapApplied).toBe(true);
      expect(fourKSnap.display.renderWidth).toBeLessThan(3840);
    }
    await page.screenshot({ path: 'test-results/display-4k-capped.png' });

    // 3. Test 720p & 1440p presets.
    await page.getByTestId('res-btn-720p').click();
    await page.waitForTimeout(200);
    expect((await getSnap()).display.targetWidth).toBe(1280);

    await page.getByTestId('res-btn-1440p').click();
    await page.waitForTimeout(200);
    expect((await getSnap()).display.targetWidth).toBe(2560);

    // 4. Aspect-ratio preservation inside a 4:3 window (960x720) -> canvas must letterbox to 960x540.
    await page.setViewportSize({ width: 960, height: 720 });
    await page.getByTestId('res-btn-1080p').click();
    await page.waitForTimeout(300);
    const letterboxSnap = await getSnap();
    expect(letterboxSnap.display.displayWidth).toBe(960);
    expect(letterboxSnap.display.displayHeight).toBe(540);
    const canvasBox = await page.locator('canvas.game-canvas').boundingBox();
    expect(Math.round(canvasBox?.width ?? 0)).toBe(960);
    expect(Math.round(canvasBox?.height ?? 0)).toBe(540);
    await page.screenshot({ path: 'test-results/display-letterbox-4x3.png' });

    // Fullscreen button exists and is interactive.
    await expect(page.getByTestId('fullscreen-toggle')).toBeVisible();

    console.log('DISPLAY_E2E_TELEMETRY', JSON.stringify({
      classification: fourKSnap.capabilities.classification,
      fhd: `${fhdSnap.display.displayWidth}x${fhdSnap.display.displayHeight} disp / ${fhdSnap.display.renderWidth}x${fhdSnap.display.renderHeight} render`,
      scaled60: `${scaledSnap.display.displayWidth}x${scaledSnap.display.displayHeight} disp / ${scaledSnap.display.renderWidth}x${scaledSnap.display.renderHeight} render`,
      fourK: `${fourKSnap.display.targetWidth}x${fourKSnap.display.targetHeight} target / ${fourKSnap.display.renderWidth}x${fourKSnap.display.renderHeight} render (cap=${fourKSnap.display.gpuCapApplied})`,
      letterbox: `${letterboxSnap.display.displayWidth}x${letterboxSnap.display.displayHeight} inside 960x720`,
    }));

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
