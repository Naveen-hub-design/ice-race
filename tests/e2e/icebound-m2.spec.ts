import { expect, test } from '@playwright/test';

interface M2SnapshotLike {
  state: string;
  activeTier: string;
  cameraPresetId: string;
  capabilities: {
    webgl2Supported: boolean;
    renderer: string;
    classification: string;
    recommendedTier: string;
  };
  world: {
    shadows: {
      csmActive: boolean;
      cascadeCount: number;
      mapSize: number;
      maxFar: number;
      mode: string;
      fadeEnabled: boolean;
    };
    lake: {
      planarActive: boolean;
      textureWidth: number;
      textureHeight: number;
      updateIntervalFrames: number;
      reflectionRenders: number;
      fallbackReason: string | null;
    };
    props: {
      rocks: number;
      iceBoulders: number;
      glaciers: number;
      snowMounds: number;
      pineTrees: number;
      trackMarkers: number;
    };
    trackLengthMeters: number;
    checkpointCount: number;
    colliderCounts: {
      boundaries: number;
      obstacles: number;
      heightfieldSamples: number;
    };
  };
  performance: {
    fps: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
  };
}

test.describe('ICEBOUND M2 Alpine Valley & Frozen Lake', () => {
  test('renders alpine valley, real CSM shadows, planar lake reflections, profiles & cameras cleanly', async ({ page }) => {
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
      const api = (window as unknown as { __ICEBOUND__?: { getSnapshot: () => M2SnapshotLike } }).__ICEBOUND__;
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
        (window as unknown as { __ICEBOUND__: { getSnapshot: () => M2SnapshotLike } }).__ICEBOUND__.getSnapshot(),
      );

    // 1. Capture default hero valley view (debug hidden for pure visual audit).
    await page.keyboard.press('Digit1');
    await page.getByTestId('debug-toggle').click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m2-hero-valley.png' });

    // 2. Test HIGH profile (RTX 3050 target): verify real CSM + real planar lake reflections.
    await page.getByTestId('debug-toggle').click();
    await page.getByTestId('quality-btn-HIGH').click();
    await page.waitForTimeout(600);
    const highSnap = await getSnap();
    expect(highSnap.activeTier).toBe('HIGH');
    expect(highSnap.world.shadows.csmActive).toBe(true);
    expect(highSnap.world.shadows.cascadeCount).toBe(3);
    expect(highSnap.world.shadows.mapSize).toBe(2048);
    expect(highSnap.world.shadows.mode).toBe('practical');
    expect(highSnap.world.shadows.fadeEnabled).toBe(true);
    expect(highSnap.world.lake.planarActive).toBe(true);
    expect(highSnap.world.lake.reflectionRenders).toBeGreaterThan(0);
    expect(highSnap.world.trackLengthMeters).toBeGreaterThan(900);
    expect(highSnap.world.checkpointCount).toBe(4);
    expect(highSnap.world.props.rocks).toBeGreaterThan(20);
    expect(highSnap.world.props.pineTrees).toBeGreaterThan(20);
    expect(highSnap.world.colliderCounts.boundaries).toBeGreaterThan(50);

    // Capture all 5 showcase camera angles on HIGH with debug panel closed.
    await page.getByTestId('debug-toggle').click();

    await page.keyboard.press('Digit2');
    await page.waitForTimeout(550);
    const lakeSnap = await getSnap();
    expect(lakeSnap.cameraPresetId).toBe('frozen-lake');
    await page.screenshot({ path: 'test-results/m2-frozen-lake-reflection.png' });

    await page.keyboard.press('Digit3');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m2-track-ridge.png' });

    await page.keyboard.press('Digit4');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m2-start-gate.png' });

    await page.keyboard.press('Digit5');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/m2-aerial-overview.png' });

    // 3. Test LOW, MEDIUM, ULTRA profile switching + telemetry snapshots.
    await page.keyboard.press('Digit1');
    await page.getByTestId('debug-toggle').click();

    await page.getByTestId('quality-btn-LOW').click();
    await page.waitForTimeout(450);
    const lowSnap = await getSnap();
    expect(lowSnap.world.shadows.csmActive).toBe(false);
    expect(lowSnap.world.lake.planarActive).toBe(false);
    await page.screenshot({ path: 'test-results/m2-profile-low.png' });

    await page.getByTestId('quality-btn-MEDIUM').click();
    await page.waitForTimeout(500);
    const medSnap = await getSnap();
    expect(medSnap.world.shadows.csmActive).toBe(true);
    expect(medSnap.world.shadows.cascadeCount).toBe(2);
    expect(medSnap.world.lake.planarActive).toBe(true);
    await page.screenshot({ path: 'test-results/m2-profile-medium.png' });

    await page.getByTestId('quality-btn-ULTRA').click();
    await page.waitForTimeout(600);
    const ultraSnap = await getSnap();
    expect(ultraSnap.world.shadows.csmActive).toBe(true);
    expect(ultraSnap.world.shadows.cascadeCount).toBe(4);
    expect(ultraSnap.world.shadows.mapSize).toBe(4096);
    expect(ultraSnap.world.lake.planarActive).toBe(true);
    expect(ultraSnap.performance.triangles).toBeGreaterThan(lowSnap.performance.triangles);
    await page.screenshot({ path: 'test-results/m2-profile-ultra.png' });

    console.log('M2_E2E_TELEMETRY', JSON.stringify({
      renderer: highSnap.capabilities.renderer,
      recommendedTier: highSnap.capabilities.recommendedTier,
      trackLengthMeters: highSnap.world.trackLengthMeters,
      props: highSnap.world.props,
      colliders: highSnap.world.colliderCounts,
      low: { fps: Math.round(lowSnap.performance.fps * 10) / 10, tris: lowSnap.performance.triangles, draws: lowSnap.performance.drawCalls },
      medium: { fps: Math.round(medSnap.performance.fps * 10) / 10, tris: medSnap.performance.triangles, draws: medSnap.performance.drawCalls, lakeRes: medSnap.world.lake.textureWidth, csm: medSnap.world.shadows.cascadeCount },
      high: { fps: Math.round(highSnap.performance.fps * 10) / 10, tris: highSnap.performance.triangles, draws: highSnap.performance.drawCalls, lakeRes: highSnap.world.lake.textureWidth, csm: highSnap.world.shadows.cascadeCount },
      ultra: { fps: Math.round(ultraSnap.performance.fps * 10) / 10, tris: ultraSnap.performance.triangles, draws: ultraSnap.performance.drawCalls, lakeRes: ultraSnap.world.lake.textureWidth, csm: ultraSnap.world.shadows.cascadeCount },
    }));

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
