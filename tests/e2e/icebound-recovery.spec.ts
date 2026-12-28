import { expect, test } from '@playwright/test';

interface RecoveryDiag {
  position: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
  linearVelocity: { x: number; y: number; z: number };
  angularVelocity: { x: number; y: number; z: number };
  chassisUpY: number;
  tiltDeg: number;
  wheelContacts: boolean[];
  groundHitY: number | null;
  chassisBottomY: number;
  clearanceAboveGround: number | null;
  recoveryCount: number;
  isOverturned: boolean;
  rolloverTimerSec: number;
  stabilizeRemainingSec: number;
}

interface RecoverySnap {
  state: string;
  paused: boolean;
  weather: { state: string };
  ai: { count: number };
  lap: { currentLap: number; checkpointsPassed: number; lapTimeSeconds: number };
  race: { state: string; raceTimeSeconds: number };
  vehicle: {
    speedKmh: number;
    chassisUpY: number;
    isOverturned: boolean;
    rolloverTimerSec: number;
    recoveryCount: number;
    recoveryStabilizing: boolean;
    wheelContacts: boolean[];
    position: { x: number; y: number; z: number };
  };
}

interface RecoveryApi {
  getSnapshot: () => RecoverySnap;
  getRecoveryDiagnostics: () => RecoveryDiag | null;
  startRace: (cfg: Record<string, unknown>) => void;
  setWeather: (id: string, instant?: boolean) => void;
  setDriveCameraMode: (mode: string) => void;
  setPhysicsDebugVisible: (visible: boolean) => void;
  setVehicleOrientation: (pitch: number, roll: number, yaw: number) => void;
  recoverPlayerVehicle: (source?: string, bypass?: boolean) => unknown;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  getCheckpoints: () => Array<{ index: number; x: number; y: number; z: number }>;
  stepRaceManual: (steps: number, input: Record<string, unknown>) => void;
}

const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
const THROTTLE = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false };

test.describe('ICEBOUND Critical Fix — Vehicle Rollover & Recovery', () => {
  test('recovers overturned vehicle in 5-AI race & Time Trial via R, HUD RESET, and auto-recovery with 2s stability and ground clearance', async ({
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
      const api = (window as unknown as { __ICEBOUND__?: RecoveryApi }).__ICEBOUND__;
      if (!api) return false;
      try {
        return api.getSnapshot().state === 'running';
      } catch {
        return false;
      }
    }, undefined, { timeout: 35_000 });

    const getSnap = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__.getSnapshot());
    const getDiag = () =>
      page.evaluate(() => (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__.getRecoveryDiagnostics());

    if (await page.getByTestId('debug-panel').isVisible()) {
      await page.getByTestId('debug-toggle').click();
    }

    // 1. Live 5-AI Quick Race in heavy snow: pass CP1, flip onto side on compacted snow track -> verify visible track + flip state
    await page.evaluate((idle) => {
      const api = (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__;
      api.setWeather('heavy-snow', true);
      api.startRace({ mode: 'quick-race', difficulty: 'normal', aiCount: 5, totalLaps: 2 });
      api.setDriveCameraMode('chase-near');
      api.stepRaceManual(240, idle);
      const cp1 = api.getCheckpoints()[1]!;
      api.teleportVehicle(cp1.x, cp1.y + 1.5, cp1.z, 0);
      api.stepRaceManual(35, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitroRequested: false });
      api.setVehicleOrientation(0, Math.PI / 2, 0);
      // Step just past 0.45s banner prompt (well below 2.2s auto-recovery threshold)
      api.stepRaceManual(32, idle);
    }, IDLE);

    const overturnedSnap = await getSnap();
    const overturnedDiag = await getDiag();
    expect(overturnedSnap.race.state).toBe('RACING');
    expect(overturnedSnap.ai.count).toBe(5);
    expect(overturnedSnap.weather.state).toBe('heavy-snow');
    expect(overturnedSnap.lap.checkpointsPassed).toBeGreaterThanOrEqual(1);
    expect(overturnedSnap.vehicle.isOverturned).toBe(true);
    expect(overturnedDiag!.chassisUpY).toBeLessThan(0.2);
    await expect(page.getByTestId('rollover-banner')).toBeVisible();
    // Capture immediately while still overturned (and assert still tilted on side!)
    await page.screenshot({ path: 'test-results/recovery-overturned.png' });
    expect((await getDiag())!.chassisUpY).toBeLessThan(0.25);

    const preRecoveryLap = overturnedSnap.lap.currentLap;
    const preRecoveryCp = overturnedSnap.lap.checkpointsPassed;
    const preRecoveryTimer = overturnedSnap.race.raceTimeSeconds;

    // 2. Pause-menu R guard
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    expect((await getSnap()).paused).toBe(true);
    const countBeforePauseR = (await getSnap()).vehicle.recoveryCount;
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(100);
    expect((await getSnap()).vehicle.recoveryCount).toBe(countBeforePauseR);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);

    // 3. Re-place cleanly on its side right before manual KeyR so slow PNG encoding cannot race the 2.2s auto-recovery
    const countBeforeManualR = await page.evaluate((idle) => {
      const api = (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__;
      api.stepRaceManual(120, idle); // ensure any auto-recovery cooldown/stabilization window has fully ended
      const cp1 = api.getCheckpoints()[1]!;
      api.teleportVehicle(cp1.x, cp1.y + 1.5, cp1.z, 0);
      api.setVehicleOrientation(0, Math.PI / 2, 0);
      api.stepRaceManual(25, idle);
      api.setPhysicsDebugVisible(true);
      return api.getSnapshot().vehicle.recoveryCount;
    }, IDLE);
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(120);
    const diagImmed = await getDiag();
    const afterManual = await getSnap();
    expect(afterManual.vehicle.recoveryCount).toBe(countBeforeManualR + 1);
    expect(diagImmed!.chassisUpY).toBeGreaterThan(0.95);
    expect(diagImmed!.isOverturned).toBe(false);
    expect(diagImmed!.groundHitY).not.toBeNull();
    expect(diagImmed!.clearanceAboveGround!).toBeGreaterThan(0.35);
    expect(diagImmed!.wheelContacts.filter(Boolean).length).toBeGreaterThanOrEqual(3);
    expect(afterManual.lap.currentLap).toBe(preRecoveryLap);
    expect(afterManual.lap.checkpointsPassed).toBe(preRecoveryCp);
    expect(afterManual.race.raceTimeSeconds).toBeGreaterThanOrEqual(preRecoveryTimer);
    expect(afterManual.ai.count).toBe(5);
    expect(afterManual.weather.state).toBe('heavy-snow');
    await page.screenshot({ path: 'test-results/recovery-position-orientation.png' });

    await page.evaluate(() => {
      (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__.setPhysicsDebugVisible(false);
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: 'test-results/recovery-upright.png' });

    // 4. Advance 2 full seconds (120 ticks) idle -> vehicle MUST remain upright, grounded & stable!
    await page.evaluate((idle) => {
      (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__.stepRaceManual(120, idle);
    }, IDLE);
    await page.waitForTimeout(180);
    const diag2s = await getDiag();
    expect(diag2s!.chassisUpY).toBeGreaterThan(0.95);
    expect(diag2s!.isOverturned).toBe(false);
    expect(diag2s!.stabilizeRemainingSec).toBe(0);
    expect(diag2s!.clearanceAboveGround!).toBeGreaterThan(0.32);
    expect(diag2s!.wheelContacts.filter(Boolean).length).toBe(4);
    await page.screenshot({ path: 'test-results/recovery-after-2s.png' });

    // 5. Immediately accelerate & drive cleanly after recovery
    await page.evaluate((thr) => {
      (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__.stepRaceManual(130, thr);
    }, THROTTLE);
    await page.waitForTimeout(180);
    expect((await getSnap()).vehicle.speedKmh).toBeGreaterThan(28);
    await page.screenshot({ path: 'test-results/recovery-driving.png' });

    // 6. Surrounded by 5 AI vehicles right on the starting straight: flip upside down -> recover cleanly avoiding pack!
    await page.evaluate((idle) => {
      const api = (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__;
      api.setWeather('clear', true);
      api.startRace({ mode: 'quick-race', difficulty: 'normal', aiCount: 5, totalLaps: 2 });
      api.setDriveCameraMode('chase-near');
      api.stepRaceManual(250, idle);
      api.setVehicleOrientation(0, Math.PI, 0);
      api.stepRaceManual(40, idle);
      api.recoverPlayerVehicle('manual', true);
      api.stepRaceManual(12, idle);
    }, IDLE);
    const diagPack = await getDiag();
    expect(diagPack!.chassisUpY).toBeGreaterThan(0.95);
    expect(diagPack!.clearanceAboveGround!).toBeGreaterThan(0.32);
    expect(diagPack!.wheelContacts.filter(Boolean).length).toBe(4);
    await page.waitForTimeout(180);
    await page.screenshot({ path: 'test-results/recovery-ai-surround.png' });

    // 7. HUD RESET (R) button on left-side tilt in Time Trial + blizzard + auto-recovery after cooldown expires
    await page.evaluate((idle) => {
      const api = (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__;
      api.setWeather('blizzard', true);
      api.startRace({ mode: 'time-trial', difficulty: 'normal', aiCount: 0, totalLaps: 1 });
      api.stepRaceManual(240, idle);
      api.setVehicleOrientation(0, -Math.PI / 2, 0);
      api.stepRaceManual(35, idle);
    }, IDLE);
    expect((await getSnap()).vehicle.isOverturned).toBe(true);
    const beforeHudBtnCount = (await getSnap()).vehicle.recoveryCount;
    await page.locator('[data-action="reset"]').click();
    await page.waitForTimeout(250);
    expect((await getSnap()).vehicle.recoveryCount).toBeGreaterThan(beforeHudBtnCount);
    expect((await getDiag())!.chassisUpY).toBeGreaterThan(0.95);

    // Wait past stabilization & cooldown, flip upside down, confirm automatic recovery succeeds
    await page.evaluate((idle) => {
      const api = (window as unknown as { __ICEBOUND__: RecoveryApi }).__ICEBOUND__;
      api.stepRaceManual(70, idle); // clear 0.9s stabilization & 0.85s cooldown
      api.setVehicleOrientation(0, Math.PI, 0);
      api.stepRaceManual(160, idle); // >2.2s upside down -> auto recovery!
    }, IDLE);
    const afterAuto = await getDiag();
    expect(afterAuto!.chassisUpY).toBeGreaterThan(0.95);
    expect(afterAuto!.isOverturned).toBe(false);
    expect(afterAuto!.recoveryCount).toBeGreaterThanOrEqual(beforeHudBtnCount + 2);

    console.log('RECOVERY_E2E_DIAGS', JSON.stringify({
      overturned: { upY: overturnedDiag!.chassisUpY, groundHitY: overturnedDiag!.groundHitY, bottomY: overturnedDiag!.chassisBottomY },
      immed: { upY: diagImmed!.chassisUpY, clearance: diagImmed!.clearanceAboveGround, contacts: diagImmed!.wheelContacts, linvel: diagImmed!.linearVelocity },
      after2s: { upY: diag2s!.chassisUpY, clearance: diag2s!.clearanceAboveGround, contacts: diag2s!.wheelContacts },
      pack: { upY: diagPack!.chassisUpY, clearance: diagPack!.clearanceAboveGround, contacts: diagPack!.wheelContacts },
    }));

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
