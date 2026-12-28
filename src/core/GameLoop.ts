export interface GameLoopCallbacks {
  onFixedUpdate: (fixedDeltaSeconds: number, elapsedSeconds: number) => void;
  onRender: (frameDeltaSeconds: number, elapsedSeconds: number, alpha: number) => void;
  onError?: (error: unknown) => void;
}

export interface GameLoopOptions {
  fixedDeltaSeconds: number;
  maxFrameDeltaSeconds: number;
  maxSubSteps: number;
}

export interface FramePacingInfo {
  capFps: number;
  detectedRefreshHz: number;
  uniformForCap: boolean;
  note: string;
}

/**
 * Fixed-timestep simulation accumulator + variable-rate render loop.
 * Uses a debt-free accumulator scheduler so non-divisible frame caps (e.g., 45 FPS
 * on 60 Hz VSync displays) maintain their exact target average FPS instead of
 * silently dropping to half refresh rate (30 FPS), with zero busy-wait loops.
 */
export class GameLoop {
  private readonly callbacks: GameLoopCallbacks;
  private readonly options: GameLoopOptions;
  private rafId: number | null = null;
  private running = false;
  private lastTimestampMs = 0;
  private lastRafMs = 0;
  private nextFrameDueMs = 0;
  private accumulatorSeconds = 0;
  private elapsedSeconds = 0;
  private totalFixedSteps = 0;
  private frameRateCap = 0;
  private readonly rafDeltaRing = new Float64Array(16);
  private rafDeltaHead = 0;
  private rafDeltaCount = 0;
  private detectedRefreshHz = 0;

  constructor(callbacks: GameLoopCallbacks, options: GameLoopOptions) {
    this.callbacks = callbacks;
    this.options = options;
  }

  public get isRunning(): boolean {
    return this.running;
  }

  public get fixedStepCount(): number {
    return this.totalFixedSteps;
  }

  public getFrameRateCap(): number {
    return this.frameRateCap;
  }

  public getDetectedRefreshHz(): number {
    return this.detectedRefreshHz;
  }

  /**
   * Limits rendered frames per second (e.g., 60, 45, or 30 FPS) without busy-waiting.
   * Pass 0 for uncapped / native browser rAF sync.
   */
  public setFrameRateCap(fps: number): void {
    this.frameRateCap = Number.isFinite(fps) && fps > 0 ? Math.max(15, Math.min(240, Math.round(fps))) : 0;
    this.nextFrameDueMs = 0;
  }

  /**
   * Returns honest pacing diagnostics based on passively observed rAF intervals.
   */
  public getPacingInfo(capOverride?: number): FramePacingInfo {
    const cap = capOverride ?? this.frameRateCap;
    const hz = this.detectedRefreshHz;
    if (cap <= 0) {
      return {
        capFps: 0,
        detectedRefreshHz: hz,
        uniformForCap: true,
        note: hz > 0 ? `Uncapped · synced to ~${hz} Hz display refresh.` : 'Uncapped · synced to display refresh.',
      };
    }
    if (hz <= 0) {
      return {
        capFps: cap,
        detectedRefreshHz: 0,
        uniformForCap: true,
        note: `Target ${cap} FPS (measuring display refresh rate...).`,
      };
    }
    if (cap >= hz - 2) {
      return {
        capFps: cap,
        detectedRefreshHz: hz,
        uniformForCap: true,
        note: `Display ~${hz} Hz · ${cap} FPS renders every refresh tick.`,
      };
    }
    const ratio = hz / cap;
    const nearestDivisor = Math.round(ratio);
    const isExactDivisor = Math.abs(ratio - nearestDivisor) <= 0.06;
    if (isExactDivisor) {
      return {
        capFps: cap,
        detectedRefreshHz: hz,
        uniformForCap: true,
        note: `Display ~${hz} Hz · uniform VSync pacing (1 frame per ${nearestDivisor} ticks).`,
      };
    }
    if (hz >= 58 && hz <= 62 && cap === 45) {
      return {
        capFps: cap,
        detectedRefreshHz: hz,
        uniformForCap: false,
        note: `Display ~${hz} Hz: 45 FPS uses 3:2 VSync cadence (uneven 16.7/33.3ms intervals). For uniform pacing, choose 30 FPS, 60 FPS, or Uncapped.`,
      };
    }
    return {
      capFps: cap,
      detectedRefreshHz: hz,
      uniformForCap: false,
      note: `Display ~${hz} Hz: ${cap} FPS does not evenly divide ${hz} Hz and uses variable VSync cadence. Choose 30 FPS, 60 FPS, or Uncapped for uniform pacing.`,
    };
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    const now = performance.now();
    this.lastTimestampMs = now;
    this.lastRafMs = now;
    this.nextFrameDueMs = now;
    this.rafId = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Evaluates one incoming rAF timestamp against the frame-rate cap accumulator.
   * Returns true if a frame should be rendered on this tick, false if skipped cleanly.
   * Public solely so deterministic unit tests can verify 60/90/120/144/165 Hz cadence.
   */
  public shouldRenderAt(timestampMs: number): boolean {
    if (this.lastRafMs > 0) {
      const rawDt = timestampMs - this.lastRafMs;
      if (rawDt >= 3.0 && rawDt <= 40.0) {
        this.rafDeltaRing[this.rafDeltaHead] = rawDt;
        this.rafDeltaHead = (this.rafDeltaHead + 1) % this.rafDeltaRing.length;
        if (this.rafDeltaCount < this.rafDeltaRing.length) this.rafDeltaCount++;
        if (this.rafDeltaCount >= 8) {
          const sorted = Array.from(this.rafDeltaRing.subarray(0, this.rafDeltaCount)).sort((a, b) => a - b);
          const med = sorted[Math.floor(sorted.length * 0.5)]!;
          const rawHz = 1000 / Math.max(1, med);
          // Snap common panel rates softly while preserving unusual measurements.
          const snapped = [60, 75, 90, 120, 144, 165, 240].find((r) => Math.abs(rawHz - r) <= 3.5);
          this.detectedRefreshHz = snapped ?? Math.round(rawHz);
        }
      }
    }
    this.lastRafMs = timestampMs;

    if (this.frameRateCap <= 0) {
      this.nextFrameDueMs = timestampMs;
      return true;
    }

    const minIntervalMs = 1000 / this.frameRateCap;
    // Debt-free accumulator: keeps exact average FPS (e.g., 3 of 4 ticks = 45.0 FPS on 60 Hz)
    // while clamping after pauses, clock jumps, or cap changes to avoid stalls/bursts.
    if (this.nextFrameDueMs <= 0 || Math.abs(timestampMs - this.nextFrameDueMs) > minIntervalMs * 2) {
      this.nextFrameDueMs = timestampMs + minIntervalMs;
      return true;
    }
    if (timestampMs + 1.5 < this.nextFrameDueMs) {
      return false;
    }
    this.nextFrameDueMs = Math.max(timestampMs - minIntervalMs * 0.5, this.nextFrameDueMs + minIntervalMs);
    return true;
  }

  /**
   * Advances simulation manually (used by unit tests and deterministic stepping).
   */
  public step(deltaSeconds: number): { subSteps: number; alpha: number } {
    const safeDelta = Math.max(0, Math.min(deltaSeconds, this.options.maxFrameDeltaSeconds));
    this.accumulatorSeconds += safeDelta;
    this.elapsedSeconds += safeDelta;

    let subSteps = 0;
    const fixedDt = this.options.fixedDeltaSeconds;

    while (this.accumulatorSeconds >= fixedDt && subSteps < this.options.maxSubSteps) {
      this.callbacks.onFixedUpdate(fixedDt, this.elapsedSeconds);
      this.accumulatorSeconds -= fixedDt;
      this.totalFixedSteps++;
      subSteps++;
    }

    if (subSteps >= this.options.maxSubSteps) {
      this.accumulatorSeconds = 0;
    }

    const alpha = fixedDt > 0 ? this.accumulatorSeconds / fixedDt : 0;
    this.callbacks.onRender(safeDelta, this.elapsedSeconds, alpha);
    return { subSteps, alpha };
  }

  private readonly tick = (timestampMs: number): void => {
    if (!this.running) return;

    if (!this.shouldRenderAt(timestampMs)) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    const elapsedMs = timestampMs - this.lastTimestampMs;
    const deltaSeconds = Math.max(0, elapsedMs / 1000);
    this.lastTimestampMs = timestampMs;

    try {
      this.step(deltaSeconds);
    } catch (error) {
      this.stop();
      this.callbacks.onError?.(error);
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
