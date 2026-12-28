export interface VehicleInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left) in Right-Handed Y-up Rapier convention
  handbrake: boolean;
  nitroRequested: boolean;
}

export interface InputActionCallbacks {
  onResetVehicle: () => void;
  onCycleCamera: () => void;
  onTogglePause: () => void;
  onToggleHeadlights: () => void;
  onToggleAudio: () => void;
}

const DRIVING_PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Keyboard + Gamepad-ready driving input manager.
 * Prevents browser scrolling while driving and separates raw button state from
 * physics simulation stepping.
 */
export class InputController {
  private readonly pressedKeys = new Set<string>();
  private readonly callbacks: Partial<InputActionCallbacks>;
  private enabled = true;
  private disposed = false;

  // Synthetic override used by automated driving tests / replay hooks.
  private overrideState: Partial<VehicleInputState> | null = null;

  constructor(callbacks: Partial<InputActionCallbacks> = {}) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown, { passive: false });
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('blur', this.handleBlur);
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.pressedKeys.clear();
    }
  }

  public setOverride(state: Partial<VehicleInputState> | null): void {
    this.overrideState = state;
  }

  public sample(): VehicleInputState {
    if (this.overrideState) {
      return {
        throttle: clamp01(this.overrideState.throttle ?? 0),
        brake: clamp01(this.overrideState.brake ?? 0),
        steer: Math.max(-1, Math.min(1, this.overrideState.steer ?? 0)),
        handbrake: Boolean(this.overrideState.handbrake),
        nitroRequested: Boolean(this.overrideState.nitroRequested),
      };
    }

    if (!this.enabled) {
      return {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
        nitroRequested: false,
      };
    }

    let throttle =
      this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp') ? 1 : 0;
    let brake =
      this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown') ? 1 : 0;
    const left =
      this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft') ? 1 : 0;
    const right =
      this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight') ? 1 : 0;
    // In Three.js / Rapier (+Y up, +Z forward): +steer turns wheels toward +X (left).
    let steer = left - right;
    let handbrake = this.pressedKeys.has('Space');
    let nitroRequested =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');

    // Gamepad API polling (first connected standard gamepad).
    const gp = readFirstGamepad();
    if (gp) {
      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      const lx = applyDeadzone(gp.axes[0] ?? 0, 0.14);
      if (rt > throttle) throttle = rt;
      if (lt > brake) brake = lt;
      if (Math.abs(lx) > Math.abs(steer)) steer = -lx;
      if (gp.buttons[0]?.pressed) handbrake = true;
      if (gp.buttons[2]?.pressed || gp.buttons[5]?.pressed) nitroRequested = true;
    }

    return {
      throttle: clamp01(throttle),
      brake: clamp01(brake),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
      nitroRequested,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('blur', this.handleBlur);
    }
    this.pressedKeys.clear();
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    const isInputField =
      target !== null &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if (isInputField) return;

    if (DRIVING_PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }

    if (!event.repeat) {
      if (event.code === 'KeyR') {
        this.callbacks.onResetVehicle?.();
        return;
      }
      if (event.code === 'KeyC') {
        this.callbacks.onCycleCamera?.();
        return;
      }
      if (event.code === 'Escape') {
        this.callbacks.onTogglePause?.();
        return;
      }
      if (event.code === 'KeyL') {
        this.callbacks.onToggleHeadlights?.();
        return;
      }
      if (event.code === 'KeyM') {
        this.callbacks.onToggleAudio?.();
        return;
      }
    }

    this.pressedKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.pressedKeys.clear();
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function applyDeadzone(value: number, deadzone: number): number {
  if (Math.abs(value) < deadzone) return 0;
  return (value - Math.sign(value) * deadzone) / (1 - deadzone);
}

function readFirstGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (pad && pad.connected) return pad;
  }
  return null;
}
