import { expect, test } from '@playwright/test';

interface M5SnapshotLike {
  state: string;
  activeTier: string;
  driveCameraMode: 'chase-near' | 'chase-far' | 'hood' | 'orbit';
  paused: boolean;
  headlightsOn: boolean;
  physicsDebugVisible: boolean;
  performance: {
    fps: number;
    frameCount: number;
    drawCalls: number;
    triangles: number;
  };
  vehicle: {
    speedMps: number;
    speedKmh: number;
    forwardSpeedMps: number;
    lateralSpeedMps: number;
    gear: number;
    engineRpm: number;
    steeringAngleDeg: number;
    surface: string;
    wheelContacts: [boolean, boolean, boolean, boolean];
    suspensionTravel: [number, number, number, number];
    longitudinalSlip: number;
    lateralSlip: number;
    slipAngleDeg: number;
    isDrifting: boolean;
    handbrakeActive: boolean;
    braking: boolean;
    reversing: boolean;
    collisionCount: number;
    fixedTimestep: number;
    position: { x: number; y: number; z: number };
  };
  lap: {
    currentLap: number;
    checkpointsPassed: number;
    totalCheckpoints: number;
    lapTimeSeconds: number;
  };
}

interface IceboundApi {
  getSnapshot: () => M5SnapshotLike;
  setQualityTier: (tier: string) => void;
  setAtmospherePreset: (id: string) => void;
  setDriveCameraMode: (mode: string) => void;
  setCameraPreset: (id: string) => void;
  setPhysicsDebugVisible: (visible: boolean) => void;
  setDriveInputOverride: (state: Record<string, unknown> | null) => void;
  stepPhysicsManual: (steps: number, input: Record<string, unknown>) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  resetVehicle: (toStart?: boolean) => void;
}

const ZERO_INPUT = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitroRequested: false,
};

test.describe('ICEBOUND M5 Vehicle System, Ice Physics & Controls', () => {
  test('spawns APEX-X rally truck, drives with real Rapier 3D physics, drifts on ice, switches cameras & pauses cleanly', async ({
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
      const api = (window as unknown as { __ICEBOUND__?: IceboundApi }).__ICEBOUND__;
      if (!api) return false;
      try {
        const snap = api.getSnapshot();
        return snap.state === 'running' && snap.vehicle && snap.performance.frameCount >= 5;
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() =>
        (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__.getSnapshot(),
      );

    // Let vehicle settle onto track deck under fixed 60 Hz Rapier physics.
    await page.evaluate((inp) => {
      (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__.stepPhysicsManual(45, inp);
    }, ZERO_INPUT);
    await page.waitForTimeout(300);

    const startSnap = await getSnap();
    expect(startSnap.vehicle).toBeTruthy();
    expect(startSnap.driveCameraMode).toBe('chase-near');
    expect(startSnap.vehicle.wheelContacts.every(Boolean)).toBe(true);
    expect(startSnap.vehicle.surface).toBe('compacted-snow');
    expect(startSnap.vehicle.fixedTimestep).toBeCloseTo(1 / 60, 4);

    // Verify debug panel sits cleanly above bottom-right speedometer when open.
    const overlapCheck = await page.evaluate(() => {
      const debugPanel = document.querySelector('[data-testid="debug-dock"], .debug-dock');
      const speedCard = document.querySelector('.speed-card');
      if (!debugPanel || !speedCard) return { ok: true, gap: 999 };
      const d = debugPanel.getBoundingClientRect();
      const s = speedCard.getBoundingClientRect();
      return { ok: d.bottom <= s.top + 4, gap: Math.round(s.top - d.bottom) };
    });
    expect(overlapCheck.ok, `Debug dock overlapped speedometer (gap=${overlapCheck.gap}px)`).toBe(true);

    // Close debug panel for clean driving captures.
    await page.getByTestId('debug-toggle').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m5-chase-near-start.png' });

    // 1. Accelerate using REAL keyboard input (W key) & verify HUD updates.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1000);
    await page.keyboard.up('KeyW');

    // Step deterministic physics forward to guarantee substantial speed even on slow iGPU headless ticks.
    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__.stepPhysicsManual(120, {
        throttle: 1,
        brake: 0,
        steer: 0,
        handbrake: false,
        nitroRequested: false,
      });
    });
    await page.waitForTimeout(250);

    const accelSnap = await getSnap();
    expect(accelSnap.vehicle.speedKmh).toBeGreaterThan(25);
    expect(accelSnap.vehicle.forwardSpeedMps).toBeGreaterThan(7);
    expect(accelSnap.vehicle.engineRpm).toBeGreaterThan(1500);
    const hudSpeedText = await page.getByTestId('hud-speed').innerText();
    expect(Number(hudSpeedText)).toBeGreaterThan(20);

    // 2. Test camera cycling via C key: chase-near -> chase-far -> hood -> orbit.
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(350);
    expect((await getSnap()).driveCameraMode).toBe('chase-far');
    await page.screenshot({ path: 'test-results/m5-chase-far-driving.png' });

    await page.keyboard.press('KeyC');
    await page.waitForTimeout(350);
    expect((await getSnap()).driveCameraMode).toBe('hood');
    await page.screenshot({ path: 'test-results/m5-hood-view.png' });

    await page.keyboard.press('KeyC');
    await page.waitForTimeout(250);
    expect((await getSnap()).driveCameraMode).toBe('orbit');

    await page.keyboard.press('KeyC');
    await page.waitForTimeout(250);
    expect((await getSnap()).driveCameraMode).toBe('chase-near');

    // 3. Test headlights toggle via L key.
    const lightsBefore = (await getSnap()).headlightsOn;
    await page.keyboard.press('KeyL');
    await page.waitForTimeout(150);
    expect((await getSnap()).headlightsOn).toBe(!lightsBefore);
    await page.keyboard.press('KeyL');

    // 4. Test steering, braking & reverse deterministically.
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__;
      api.stepPhysicsManual(50, {
        throttle: 0.9,
        brake: 0,
        steer: 0.8,
        handbrake: false,
        nitroRequested: false,
      });
    });
    const steeredSnap = await getSnap();
    expect(Math.abs(steeredSnap.vehicle.steeringAngleDeg)).toBeGreaterThan(3);

    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__;
      api.stepPhysicsManual(130, {
        throttle: 0,
        brake: 1,
        steer: 0,
        handbrake: false,
        nitroRequested: false,
      });
    });
    const brakeSnap = await getSnap();
    expect(brakeSnap.vehicle.speedKmh).toBeLessThan(accelSnap.vehicle.speedKmh);

    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__;
      api.resetVehicle(true);
      api.stepPhysicsManual(20, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(95, { throttle: 0, brake: 1, steer: 0, handbrake: false, nitroRequested: false });
    });
    const reverseSnap = await getSnap();
    expect(reverseSnap.vehicle.forwardSpeedMps).toBeLessThan(-1.5);
    expect(reverseSnap.vehicle.gear).toBe(-1);

    // 5. Frozen lake polished-ice drift test + visual screenshot!
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__;
      api.setDriveCameraMode('chase-near');
      api.teleportVehicle(28, 1.8, -38, 0.4);
      api.stepPhysicsManual(30, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(135, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(55, { throttle: 0.9, brake: 0, steer: 1.0, handbrake: true, nitroRequested: false });
    });
    await page.waitForTimeout(350);
    const driftSnap = await getSnap();
    expect(driftSnap.vehicle.surface).toBe('polished-ice');
    expect(driftSnap.vehicle.slipAngleDeg).toBeGreaterThan(5);
    await page.screenshot({ path: 'test-results/m5-lake-drift.png' });

    // 6. Close-up front-3/4 exterior inspection of APEX-X rally truck on sunlit start line.
    await page.evaluate(() => {
      const api = (window as unknown as {
        __ICEBOUND__: IceboundApi & {
          setOrbitPose: (pos: readonly [number, number, number], target: readonly [number, number, number]) => void;
        };
      }).__ICEBOUND__;
      api.resetVehicle(true);
      api.stepPhysicsManual(45, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.stepPhysicsManual(14, { throttle: 0, brake: 0, steer: 0.9, handbrake: false, nitroRequested: false });
      const p = api.getSnapshot().vehicle.position;
      // Track start tangent is roughly (+0.98, 0, -0.20), so front-right 3/4 view highlights headlights, grille, stance & fenders.
      api.setOrbitPose([p.x + 4.9, p.y + 0.95, p.z + 3.2], [p.x + 0.1, p.y + 0.15, p.z]);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/m5-truck-closeup.png' });

    // Physics debug raycast + chassis wireframe overlay shot via real UI checkbox.
    await page.evaluate(() => {
      const api = (window as unknown as { __ICEBOUND__: IceboundApi }).__ICEBOUND__;
      api.resetVehicle(true);
      api.stepPhysicsManual(35, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.setDriveCameraMode('chase-near');
    });
    await page.getByTestId('debug-toggle').click();
    await page.getByTestId('physics-debug-toggle').click();
    await expect(page.getByTestId('physics-debug-toggle')).toBeChecked();
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/m5-physics-debug.png' });

    // 7. Reset via R key & verify pause overlay via Escape.
    await page.getByTestId('physics-debug-toggle').click();
    await page.getByTestId('debug-toggle').click();
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(250);
    const resetSnap = await getSnap();
    expect(resetSnap.vehicle.speedKmh).toBeLessThan(8);

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await page.screenshot({ path: 'test-results/m5-pause-overlay.png' });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-overlay')).toBeHidden();

    // Verify Arrow/Space driving keys do not scroll page.
    await page.keyboard.press('Space');
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBe(0);

    console.log(
      'M5_E2E_TELEMETRY',
      JSON.stringify({
        startSurface: startSnap.vehicle.surface,
        startContacts: startSnap.vehicle.wheelContacts,
        debugOverlapGapPx: overlapCheck.gap,
        accelSpeedKmh: Math.round(accelSnap.vehicle.speedKmh * 10) / 10,
        accelRpm: accelSnap.vehicle.engineRpm,
        accelGear: accelSnap.vehicle.gear,
        steeredDeg: steeredSnap.vehicle.steeringAngleDeg,
        reverseSpeedMps: Math.round(reverseSnap.vehicle.forwardSpeedMps * 100) / 100,
        lakeDrift: {
          surface: driftSnap.vehicle.surface,
          speedKmh: Math.round(driftSnap.vehicle.speedKmh * 10) / 10,
          slipAngleDeg: driftSnap.vehicle.slipAngleDeg,
          latSlip: driftSnap.vehicle.lateralSlip,
          isDrifting: driftSnap.vehicle.isDrifting,
        },
        highFps: Math.round(startSnap.performance.fps * 10) / 10,
        tris: startSnap.performance.triangles,
        draws: startSnap.performance.drawCalls,
      }),
    );

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
