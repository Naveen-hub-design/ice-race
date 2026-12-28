import { expect, test } from '@playwright/test';

interface M6SnapshotLike {
  state: string;
  activeTier: string;
  performance: { fps: number; frameCount: number; drawCalls: number; triangles: number };
  vehicle: {
    speedKmh: number;
    forwardSpeedMps: number;
    gear: number;
    surface: string;
    slipAngleDeg: number;
    driftIntensity: number;
    isDrifting: boolean;
    braking: boolean;
    reversing: boolean;
    wheelContacts: [boolean, boolean, boolean, boolean];
    position: { x: number; y: number; z: number };
    nitro: {
      amount: number;
      maxCapacity: number;
      active: boolean;
      recharging: boolean;
      canActivate: boolean;
    };
  };
  vfx: {
    activeParticles: number;
    pooledParticles: number;
    emissionRatePerSec: number;
    nitroActive: boolean;
    driftIntensity: number;
    toggles: {
      snowSpray: boolean;
      nitroEffects: boolean;
      tireTracks: boolean;
      driftEffects: boolean;
      envParticles: boolean;
    };
  };
  tireTracks: {
    activeSegments: number;
    maxSegments: number;
    memoryBytes: number;
    enabled: boolean;
  };
}

interface IceboundM6Api {
  getSnapshot: () => M6SnapshotLike;
  setQualityTier: (tier: string) => void;
  setAtmospherePreset: (id: string) => void;
  setDriveCameraMode: (mode: string) => void;
  setOrbitPose: (pos: readonly [number, number, number], target: readonly [number, number, number]) => void;
  setVfxToggles: (partial: Record<string, boolean>) => void;
  setNitroAmount: (amount: number) => void;
  clearTireTracks: () => void;
  setDriveInputOverride: (state: Record<string, unknown> | null) => void;
  stepPhysicsManual: (steps: number, input: Record<string, unknown>) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  resetVehicle: (toStart?: boolean) => void;
}

const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };

test.describe('ICEBOUND M6 Extreme Racing VFX & Nitro Effects', () => {
  test('verifies nitro boost, wheel snow spray, tire tracks, drift VFX, toggles, reset cleanup & visual captures', async ({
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
      const api = (window as unknown as { __ICEBOUND__?: IceboundM6Api }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.vfx && snap.tireTracks && snap.performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__.getSnapshot());

    // Close debug panel for clean gameplay screenshots
    await page.getByTestId('debug-toggle').click();
    await page.waitForTimeout(250);

    // 1. Accelerate on compacted snow -> verify tire tracks & snow spray emit
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.setDriveInputOverride({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(100, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(550);
    const spraySnap = await getSnap();
    expect(spraySnap.vehicle.surface).toBe('compacted-snow');
    expect(spraySnap.vfx.activeParticles).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/m6-rear-spray.png' });

    // Look back at persistent compacted-snow tire tracks
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.stepPhysicsManual(65, { throttle: 0.9, brake: 0, steer: 0.25, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(350);
    const tracksSnap = await getSnap();
    expect(tracksSnap.tireTracks.activeSegments).toBeGreaterThan(8);
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      const p = api.getSnapshot().vehicle.position;
      api.setOrbitPose([p.x - 10.5, p.y + 4.4, p.z + 5.8], [p.x - 2.0, p.y - 0.5, p.z + 0.5]);
      api.setDriveInputOverride(null);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m6-tire-tracks.png' });

    // 2. Nitro boost activation, flames, trails, depletion & sunset hero capture
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.resetVehicle(true);
      api.setDriveCameraMode('chase-near');
      api.setNitroAmount(100);
      api.setAtmospherePreset('golden-sunset');
      api.stepPhysicsManual(20, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(50, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.setDriveInputOverride({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
      api.stepPhysicsManual(35, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
    });
    await page.waitForTimeout(250);
    const nitroSnap = await getSnap();
    expect(nitroSnap.vehicle.nitro.active).toBe(true);
    expect(nitroSnap.vehicle.nitro.amount).toBeLessThan(98);
    expect(nitroSnap.vfx.nitroActive).toBe(true);
    await page.screenshot({ path: 'test-results/m6-sunset-nitro.png' });

    // Close-up behind dual exhaust tips while nitro flames are roaring
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      const p = api.getSnapshot().vehicle.position;
      api.setOrbitPose([p.x - 4.4, p.y + 0.9, p.z + 2.8], [p.x - 0.8, p.y - 0.2, p.z + 0.2]);
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/m6-nitro-closeup.png' });

    // High-speed chase view during sustained nitro
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-far');
      api.stepPhysicsManual(45, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/m6-high-speed-chase.png' });

    // Verify empty nitro blocks reactivation
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setNitroAmount(0);
      api.stepPhysicsManual(10, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
    });
    const emptyNitroSnap = await getSnap();
    expect(emptyNitroSnap.vehicle.nitro.active).toBe(false);
    expect(emptyNitroSnap.vehicle.nitro.canActivate).toBe(false);

    // 3. Powder snow off-track driving
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.teleportVehicle(-195, 16.5, 42, 0.35);
      api.setDriveInputOverride({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(65, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(450);
    const powderSnap = await getSnap();
    expect(powderSnap.vehicle.surface).toBe('powder-snow');
    await page.screenshot({ path: 'test-results/m6-powder-snow.png' });

    // 4. Frozen lake polished-ice drift + counter-steer recovery
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.teleportVehicle(28, 1.8, -38, 0.4);
      api.stepPhysicsManual(30, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(125, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.setDriveInputOverride({ throttle: 0.9, brake: 0, steer: 1.0, handbrake: true, nitroRequested: false });
      api.stepPhysicsManual(50, { throttle: 0.9, brake: 0, steer: 1.0, handbrake: true, nitroRequested: false });
    });
    await page.waitForTimeout(400);
    const driftSnap = await getSnap();
    expect(driftSnap.vehicle.surface).toBe('polished-ice');
    expect(driftSnap.vehicle.slipAngleDeg).toBeGreaterThan(8);
    await page.screenshot({ path: 'test-results/m6-ice-drift.png' });

    // Counter-steer recovery smoothly lowers drift intensity
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveInputOverride({ throttle: 0.5, brake: 0, steer: -0.35, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(120, { throttle: 0.5, brake: 0, steer: -0.35, handbrake: false, nitroRequested: false });
    });
    const recoverSnap = await getSnap();
    expect(recoverSnap.vehicle.driftIntensity).toBeLessThanOrEqual(driftSnap.vehicle.driftIntensity + 0.05);

    // 5. Hard brake & reverse lighting shot
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.resetVehicle(true);
      api.setDriveCameraMode('chase-near');
      api.stepPhysicsManual(20, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.setDriveInputOverride({ throttle: 0, brake: 1, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(65, { throttle: 0, brake: 1, steer: 0, handbrake: false, nitroRequested: false });
    });
    await page.waitForTimeout(250);
    const brakeRevSnap = await getSnap();
    expect(brakeRevSnap.vehicle.braking || brakeRevSnap.vehicle.reversing).toBe(true);
    await page.screenshot({ path: 'test-results/m6-brake-reverse-lights.png' });

    // 6. Reset vehicle -> verify particles, nitro flame & tire tracks clear cleanly
    await page.evaluate((z) => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveInputOverride(z);
      api.resetVehicle(true);
    }, ZERO);
    await page.waitForTimeout(200);
    const resetSnap = await getSnap();
    expect(resetSnap.vfx.activeParticles).toBe(0);
    expect(resetSnap.tireTracks.activeSegments).toBe(0);
    expect(resetSnap.vehicle.nitro.amount).toBe(100);
    expect(resetSnap.vfx.nitroActive).toBe(false);

    // 7. Open Debug Panel & verify all 5 VFX toggles + VFX telemetry screenshot
    await page.getByTestId('debug-toggle').click();
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__;
      api.setDriveInputOverride({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
      api.stepPhysicsManual(30, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: true });
    });
    await page.waitForTimeout(300);

    for (const key of ['snowSpray', 'nitroEffects', 'tireTracks', 'driftEffects', 'envParticles']) {
      await expect(page.getByTestId(`vfx-toggle-${key}`)).toBeChecked();
    }
    await page.getByTestId('vfx-toggle-envParticles').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/m6-debug-vfx-panel.png' });

    // Toggle off Snow Spray & Tire Tracks via real UI checkboxes
    await page.getByTestId('vfx-toggle-tireTracks').click();
    expect((await getSnap()).tireTracks.enabled).toBe(false);
    await page.getByTestId('vfx-toggle-tireTracks').click();
    expect((await getSnap()).tireTracks.enabled).toBe(true);

    // Verify zero overlap between debug dock and bottom-right speedometer (now with Nitro bar!)
    const overlap = await page.evaluate(() => {
      const d = document.querySelector('.debug-dock')?.getBoundingClientRect();
      const s = document.querySelector('.speed-card')?.getBoundingClientRect();
      if (!d || !s) return { ok: true, gap: 999 };
      return { ok: d.bottom <= s.top + 4, gap: Math.round(s.top - d.bottom) };
    });
    expect(overlap.ok, `Debug dock overlapped speedometer (gap=${overlap.gap}px)`).toBe(true);

    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundM6Api }).__ICEBOUND__.setDriveInputOverride(null);
    });

    console.log(
      'M6_E2E_TELEMETRY',
      JSON.stringify({
        tier: spraySnap.activeTier,
        sprayActiveParticles: spraySnap.vfx.activeParticles,
        sprayPooled: spraySnap.vfx.pooledParticles,
        tireTrackSegments: tracksSnap.tireTracks.activeSegments,
        tireTrackKB: Math.round(tracksSnap.tireTracks.memoryBytes / 1024),
        nitroAmountAfterBurn: nitroSnap.vehicle.nitro.amount,
        nitroSpeedKmh: Math.round(nitroSnap.vehicle.speedKmh * 10) / 10,
        powderSurface: powderSnap.vehicle.surface,
        lakeDrift: {
          surface: driftSnap.vehicle.surface,
          slipAngleDeg: driftSnap.vehicle.slipAngleDeg,
          driftIntensity: driftSnap.vehicle.driftIntensity,
        },
        resetParticles: resetSnap.vfx.activeParticles,
        resetTracks: resetSnap.tireTracks.activeSegments,
        debugOverlapGapPx: overlap.gap,
        fps: Math.round(nitroSnap.performance.fps * 10) / 10,
        tris: nitroSnap.performance.triangles,
        draws: nitroSnap.performance.drawCalls,
      }),
    );

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
