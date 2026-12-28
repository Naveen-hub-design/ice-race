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

/**
 * Fixed-timestep simulation accumulator + variable-rate render loop.
 * Decouples future Rapier 3D vehicle physics from display refresh rate.
 */
export class GameLoop {
  private readonly callbacks: GameLoopCallbacks;
  private readonly options: GameLoopOptions;
  private rafId: number | null = null;
  private running = false;
  private lastTimestampMs = 0;
  private accumulatorSeconds = 0;
  private elapsedSeconds = 0;
  private totalFixedSteps = 0;
  private frameRateCap = 0;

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

  /**
   * Limits rendered frames per second (e.g., 60 or 45 FPS) without wasting
   * GPU work on skipped rAF ticks. Pass 0 for uncapped / display rAF sync.
   */
  public setFrameRateCap(fps: number): void {
    this.frameRateCap = Number.isFinite(fps) && fps > 0 ? Math.max(15, Math.min(240, Math.round(fps))) : 0;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestampMs = performance.now();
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

    const elapsedMs = timestampMs - this.lastTimestampMs;
    if (this.frameRateCap > 0) {
      const minIntervalMs = 1000 / this.frameRateCap;
      // 1.5ms tolerance aligns cleanly with 60/120/144 Hz vsync intervals.
      if (elapsedMs < minIntervalMs - 1.5) {
        this.rafId = requestAnimationFrame(this.tick);
        return;
      }
    }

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
