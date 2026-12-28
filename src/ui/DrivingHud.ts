import type { DriveCameraMode } from '@/engine/CameraController';
import type { LapTelemetry } from '@/gameplay/LapTracker';
import type { RaceTelemetry } from '@/gameplay/RaceManager';
import { SURFACE_HANDLING_TABLE } from '@/physics/SurfaceClassifier';
import type { VehicleTelemetry } from '@/physics/VehiclePhysics';

export interface DrivingHudCallbacks {
  onTogglePause: () => void;
  onResetVehicle: () => void;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onToggleAudio: () => void;
  onOpenRaceMenu: () => void;
  onRestartRace: () => void;
  onOpenMainMenu?: () => void;
}

export interface NearestOpponentHud {
  label: string;
  distMeters: number;
  ahead: boolean;
  side: number;
}

/**
 * Translucent motorsport driving HUD displaying race position, lap/time/best,
 * starting countdown lights, wrong-way & finish banners, opponent proximity,
 * speed/gear/RPM/nitro bar, surface badge, DRIFT pill, and pause overlay.
 */
export class DrivingHud {
  public readonly element: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly posEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly gearEl: HTMLElement;
  private readonly rpmBarEl: HTMLElement;
  private readonly nitroBarEl: HTMLElement;
  private readonly nitroStateEl: HTMLElement;
  private readonly surfaceEl: HTMLElement;
  private readonly driftEl: HTMLElement;
  private readonly lapEl: HTMLElement;
  private readonly timeEl: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly camBadgeEl: HTMLElement;
  private readonly countdownWrapEl: HTMLElement;
  private readonly countdownTextEl: HTMLElement;
  private readonly countdownLights: HTMLElement[];
  private readonly wrongWayEl: HTMLElement;
  private readonly rolloverBannerEl: HTMLElement;
  private readonly finishBannerEl: HTMLElement;
  private readonly proximityEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private toastTimer = 0;

  constructor(parent: HTMLElement, callbacks: DrivingHudCallbacks) {
    this.element = document.createElement('section');
    this.element.className = 'driving-hud';
    this.element.setAttribute('data-testid', 'driving-hud');
    this.element.setAttribute('aria-label', 'Vehicle Driving HUD');
    this.element.innerHTML = `
      <div class="lap-card">
        <div class="lap-row">
          <span class="pos-badge" data-testid="hud-position">TT</span>
          <span class="lap-label">LAP</span>
          <span class="lap-value" data-testid="hud-lap">1/2</span>
          <span class="lap-time" data-testid="hud-time">00:00.0</span>
          <button type="button" class="mini-btn race-btn" data-action="race-menu" data-testid="open-race-menu-btn">RACE</button>
          <button type="button" class="mini-btn" data-action="main-menu" data-testid="open-main-menu-btn">MENU</button>
        </div>
        <div class="lap-best" data-testid="hud-best">BEST --:--.-</div>
      </div>

      <div class="achievement-toast" data-testid="achievement-toast" hidden></div>

      <div class="countdown-overlay" data-testid="countdown-overlay" hidden>
        <div class="start-lights">
          <span class="light-dot"></span>
          <span class="light-dot"></span>
          <span class="light-dot"></span>
        </div>
        <div class="countdown-text" data-testid="countdown-text">3</div>
      </div>

      <div class="wrong-way-banner" data-testid="wrong-way-banner" hidden>WRONG WAY — TURN AROUND</div>
      <div class="rollover-banner" data-testid="rollover-banner" hidden>OVERTURNED — PRESS R TO RESET</div>
      <div class="finish-banner" data-testid="finish-banner" hidden>FINISH!</div>
      <div class="proximity-pill" data-testid="opponent-proximity" hidden></div>

      <div class="speed-card">
        <div class="speed-meta-row">
          <span class="surface-badge" data-testid="hud-surface">COMPACT SNOW</span>
          <span class="drift-badge" data-testid="hud-drift" hidden>DRIFT</span>
        </div>
        <div class="speed-main-row">
          <span class="speed-number" data-testid="hud-speed">0</span>
          <span class="speed-unit">KM/H</span>
          <span class="gear-badge" data-testid="hud-gear">1</span>
        </div>
        <div class="rpm-track"><div class="rpm-fill" data-testid="hud-rpm"></div></div>
        <div class="nitro-row">
          <span class="nitro-label" data-testid="hud-nitro-label">NITRO</span>
          <div class="nitro-track"><div class="nitro-fill" data-testid="hud-nitro-fill"></div></div>
        </div>
        <div class="hud-quick-actions">
          <button type="button" class="mini-btn" data-action="cam">CAM <span data-testid="hud-cam-mode">NEAR</span></button>
          <button type="button" class="mini-btn" data-action="lights">LIGHTS (L)</button>
          <button type="button" class="mini-btn" data-action="audio">AUDIO (M)</button>
          <button type="button" class="mini-btn" data-action="reset">RESET (R)</button>
        </div>
      </div>
    `;

    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'pause-overlay';
    this.pauseOverlay.setAttribute('data-testid', 'pause-overlay');
    this.pauseOverlay.hidden = true;
    this.pauseOverlay.innerHTML = `
      <div class="pause-card">
        <div class="pause-kicker">PAUSED</div>
        <h2 class="pause-title">ICEBOUND</h2>
        <div class="pause-controls-grid">
          <span>W / ↑</span><span>Accelerate</span>
          <span>S / ↓</span><span>Brake / Reverse</span>
          <span>A / D / ← / →</span><span>Steer</span>
          <span>Space</span><span>Handbrake / Drift</span>
          <span>Shift</span><span>Nitro Boost</span>
          <span>R</span><span>Reset Vehicle</span>
          <span>C</span><span>Cycle Camera</span>
          <span>L / M / Tab</span><span>Lights / Audio / Race Menu</span>
        </div>
        <div class="pause-actions">
          <button type="button" class="ui-btn is-primary" data-action="resume">Resume (Esc)</button>
          <button type="button" class="ui-btn" data-action="restart">Restart Race</button>
          <button type="button" class="ui-btn" data-action="menu">Race Setup</button>
          <button type="button" class="ui-btn" data-action="hub">Main Menu</button>
        </div>
      </div>
    `;

    this.posEl = this.element.querySelector('[data-testid="hud-position"]')!;
    this.speedEl = this.element.querySelector('[data-testid="hud-speed"]')!;
    this.gearEl = this.element.querySelector('[data-testid="hud-gear"]')!;
    this.rpmBarEl = this.element.querySelector('[data-testid="hud-rpm"]')!;
    this.nitroBarEl = this.element.querySelector('[data-testid="hud-nitro-fill"]')!;
    this.nitroStateEl = this.element.querySelector('[data-testid="hud-nitro-label"]')!;
    this.surfaceEl = this.element.querySelector('[data-testid="hud-surface"]')!;
    this.driftEl = this.element.querySelector('[data-testid="hud-drift"]')!;
    this.lapEl = this.element.querySelector('[data-testid="hud-lap"]')!;
    this.timeEl = this.element.querySelector('[data-testid="hud-time"]')!;
    this.bestEl = this.element.querySelector('[data-testid="hud-best"]')!;
    this.camBadgeEl = this.element.querySelector('[data-testid="hud-cam-mode"]')!;
    this.countdownWrapEl = this.element.querySelector('[data-testid="countdown-overlay"]')!;
    this.countdownTextEl = this.element.querySelector('[data-testid="countdown-text"]')!;
    this.countdownLights = Array.from(this.element.querySelectorAll('.light-dot'));
    this.wrongWayEl = this.element.querySelector('[data-testid="wrong-way-banner"]')!;
    this.rolloverBannerEl = this.element.querySelector('[data-testid="rollover-banner"]')!;
    this.finishBannerEl = this.element.querySelector('[data-testid="finish-banner"]')!;
    this.proximityEl = this.element.querySelector('[data-testid="opponent-proximity"]')!;
    this.toastEl = this.element.querySelector('[data-testid="achievement-toast"]')!;

    this.element.querySelector('[data-action="race-menu"]')?.addEventListener('click', callbacks.onOpenRaceMenu);
    this.element.querySelector('[data-action="main-menu"]')?.addEventListener('click', () => {
      if (callbacks.onOpenMainMenu) callbacks.onOpenMainMenu();
      else callbacks.onOpenRaceMenu();
    });
    this.element.querySelector('[data-action="cam"]')?.addEventListener('click', callbacks.onCycleCamera);
    this.element.querySelector('[data-action="lights"]')?.addEventListener('click', callbacks.onToggleHeadlights);
    this.element.querySelector('[data-action="audio"]')?.addEventListener('click', callbacks.onToggleAudio);
    this.element.querySelector('[data-action="reset"]')?.addEventListener('click', callbacks.onResetVehicle);
    this.pauseOverlay.querySelector('[data-action="resume"]')?.addEventListener('click', callbacks.onTogglePause);
    this.pauseOverlay.querySelector('[data-action="restart"]')?.addEventListener('click', () => {
      callbacks.onRestartRace();
    });
    this.pauseOverlay.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
      callbacks.onOpenRaceMenu();
    });
    this.pauseOverlay.querySelector('[data-action="hub"]')?.addEventListener('click', () => {
      if (callbacks.onOpenMainMenu) callbacks.onOpenMainMenu();
      else callbacks.onOpenRaceMenu();
    });

    parent.append(this.element, this.pauseOverlay);
  }

  public update(
    vehicle: VehicleTelemetry,
    lap: LapTelemetry,
    cameraMode: DriveCameraMode,
    paused: boolean,
    race?: RaceTelemetry | null,
    nearestOpponent?: NearestOpponentHud | null,
  ): void {
    this.speedEl.textContent = String(Math.round(vehicle.speedKmh));
    this.gearEl.textContent = vehicle.gear < 0 ? 'R' : String(vehicle.gear);
    const rpmPct = Math.max(4, Math.min(100, (vehicle.engineRpm / 7400) * 100));
    this.rpmBarEl.style.width = `${rpmPct}%`;
    this.rpmBarEl.classList.toggle('is-redline', rpmPct > 86);

    const n = vehicle.nitro;
    this.nitroBarEl.style.width = `${Math.max(0, Math.min(100, n.normalized * 100))}%`;
    this.nitroBarEl.classList.toggle('is-active', n.active);
    this.nitroBarEl.classList.toggle('is-low', !n.canActivate && !n.active);
    this.nitroStateEl.textContent = n.active ? 'BOOST' : n.canActivate ? 'NITRO' : 'CHARGE';
    this.nitroStateEl.classList.toggle('is-active', n.active);

    const surf = SURFACE_HANDLING_TABLE[vehicle.surface];
    this.surfaceEl.textContent = surf.label;
    this.surfaceEl.style.color = surf.badgeColor;

    this.driftEl.hidden = !vehicle.isDrifting;

    const totalLaps = race?.totalLaps ?? 2;
    if (race && race.mode === 'quick-race') {
      this.posEl.textContent = `P${race.position}/${race.totalRacers}`;
    } else {
      this.posEl.textContent = 'TT';
    }
    this.lapEl.textContent = `${Math.min(lap.currentLap, totalLaps)}/${totalLaps}`;
    this.timeEl.textContent = formatLapTime(race && race.mode === 'quick-race' ? race.raceTimeSeconds : lap.lapTimeSeconds);
    this.bestEl.textContent =
      lap.bestLapSeconds !== null ? `BEST ${formatLapTime(lap.bestLapSeconds)}` : 'BEST --:--.-';

    const showCountdown = race !== undefined && race !== null && (race.state === 'COUNTDOWN' || race.goBannerTimerSec > 0);
    this.countdownWrapEl.hidden = !showCountdown;
    if (showCountdown && race) {
      const isGo = race.countdownLabel === 'GO!';
      this.countdownTextEl.textContent = race.countdownLabel;
      this.countdownTextEl.classList.toggle('is-go', isGo);
      this.countdownLights.forEach((dot, idx) => {
        const litRed = !isGo && idx >= race.countdownStep - 1;
        dot.classList.toggle('is-red', litRed);
        dot.classList.toggle('is-green', isGo);
      });
    }

    this.wrongWayEl.hidden = !(race?.wrongWay ?? false);
    const showRollover = !paused && race?.state === 'RACING' && vehicle.isOverturned && vehicle.rolloverTimerSec >= 0.45;
    this.rolloverBannerEl.hidden = !showRollover;
    if (showRollover) {
      const rem = vehicle.autoRecoveryCountdownSec;
      this.rolloverBannerEl.textContent =
        rem > 0.05
          ? `OVERTURNED — PRESS R TO RESET (AUTO ${rem.toFixed(1)}s)`
          : 'RECOVERING VEHICLE...';
    }
    this.finishBannerEl.hidden = race?.state !== 'FINISHED';
    if (race?.state === 'FINISHED') {
      this.finishBannerEl.textContent =
        race.mode === 'time-trial' ? 'TIME TRIAL COMPLETE!' : `FINISH! P${race.position}`;
    }

    if (nearestOpponent && race?.state === 'RACING' && race.mode === 'quick-race') {
      this.proximityEl.hidden = false;
      const dir = nearestOpponent.ahead ? '▲' : '▼';
      this.proximityEl.textContent = `${dir} ${nearestOpponent.label} · ${nearestOpponent.distMeters}m`;
    } else {
      this.proximityEl.hidden = true;
    }

    const camLabels: Readonly<Record<DriveCameraMode, string>> = {
      'chase-near': 'NEAR',
      'chase-far': 'FAR',
      hood: 'HOOD',
      orbit: 'ORBIT',
    };
    this.camBadgeEl.textContent = camLabels[cameraMode];
    this.pauseOverlay.hidden = !paused;
  }

  public showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    this.toastTimer = 4.2;
  }

  public tickToast(dt: number): void {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) {
      this.toastEl.hidden = true;
    }
  }

  public setVisible(visible: boolean): void {
    this.element.hidden = !visible;
  }

  public dispose(): void {
    this.element.remove();
    this.pauseOverlay.remove();
  }
}

function formatLapTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
