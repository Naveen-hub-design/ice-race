/**
 * Tracks frame timing, smoothed FPS, 1% low FPS, and renderer draw statistics
 * using a fixed-size circular buffer to avoid per-frame allocations.
 */

export interface PerformanceSnapshot {
  fps: number;
  avgFrameMs: number;
  minFrameMs: number;
  maxFrameMs: number;
  p99FrameMs: number;
  onePercentLowFps: number;
  frameCount: number;
  sampleCount: number;
  elapsedSeconds: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapMb: number | null;
}

export interface RenderStatsInput {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize?: number;
  };
}

export class PerformanceMonitor {
  private readonly samples: Float64Array;
  private readonly sortedScratch: Float64Array;
  private writeIndex = 0;
  private sampleCount = 0;
  private frameCount = 0;
  private elapsedSeconds = 0;
  private lastRenderStats: RenderStatsInput = {
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
  };

  constructor(windowSize = 90) {
    const size = Math.max(10, Math.floor(windowSize));
    this.samples = new Float64Array(size);
    this.sortedScratch = new Float64Array(size);
  }

  public recordFrame(frameDeltaMs: number, renderStats?: RenderStatsInput): void {
    if (!Number.isFinite(frameDeltaMs) || frameDeltaMs <= 0) return;

    const clampedMs = Math.min(frameDeltaMs, 500);
    this.samples[this.writeIndex] = clampedMs;
    this.writeIndex = (this.writeIndex + 1) % this.samples.length;
    if (this.sampleCount < this.samples.length) {
      this.sampleCount++;
    }

    this.frameCount++;
    this.elapsedSeconds += clampedMs / 1000;

    if (renderStats) {
      this.lastRenderStats = renderStats;
    }
  }

  public getSnapshot(): PerformanceSnapshot {
    if (this.sampleCount === 0) {
      return {
        fps: 0,
        avgFrameMs: 0,
        minFrameMs: 0,
        maxFrameMs: 0,
        p99FrameMs: 0,
        onePercentLowFps: 0,
        frameCount: this.frameCount,
        sampleCount: 0,
        elapsedSeconds: this.elapsedSeconds,
        ...this.lastRenderStats,
        jsHeapMb: this.readJsHeapMb(),
      };
    }

    let sum = 0;
    let min = Infinity;
    let max = 0;

    for (let i = 0; i < this.sampleCount; i++) {
      const value = this.samples[i] ?? 0;
      sum += value;
      if (value < min) min = value;
      if (value > max) max = value;
      this.sortedScratch[i] = value;
    }

    const avgFrameMs = sum / this.sampleCount;
    const activeView = this.sortedScratch.subarray(0, this.sampleCount);
    activeView.sort();
    const p99Index = Math.min(this.sampleCount - 1, Math.floor(this.sampleCount * 0.99));
    const p99FrameMs = activeView[p99Index] ?? avgFrameMs;

    return {
      fps: avgFrameMs > 0 ? 1000 / avgFrameMs : 0,
      avgFrameMs,
      minFrameMs: min === Infinity ? 0 : min,
      maxFrameMs: max,
      p99FrameMs,
      onePercentLowFps: p99FrameMs > 0 ? 1000 / p99FrameMs : 0,
      frameCount: this.frameCount,
      sampleCount: this.sampleCount,
      elapsedSeconds: this.elapsedSeconds,
      ...this.lastRenderStats,
      jsHeapMb: this.readJsHeapMb(),
    };
  }

  public reset(): void {
    this.samples.fill(0);
    this.writeIndex = 0;
    this.sampleCount = 0;
    this.frameCount = 0;
    this.elapsedSeconds = 0;
  }

  private readJsHeapMb(): number | null {
    if (typeof performance === 'undefined') return null;
    const mem = (performance as PerformanceWithMemory).memory;
    if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
    return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
  }
}
