import { describe, expect, it } from 'vitest';
import type { PerformanceSnapshot } from '@/core/PerformanceMonitor';
import { QualityManager } from '@/rendering/QualityManager';

function makeSnapshot(fps: number, elapsedSeconds: number): PerformanceSnapshot {
  const avgFrameMs = fps > 0 ? 1000 / fps : 0;
  return {
    fps,
    avgFrameMs,
    minFrameMs: avgFrameMs * 0.9,
    maxFrameMs: avgFrameMs * 1.1,
    p99FrameMs: avgFrameMs * 1.05,
    onePercentLowFps: fps * 0.95,
    frameCount: Math.round(elapsedSeconds * 60),
    sampleCount: 60,
    elapsedSeconds,
    drawCalls: 12,
    triangles: 40000,
    geometries: 8,
    textures: 4,
    jsHeapMb: 42,
  };
}

describe('QualityManager', () => {
  it('ignores samples during warmup window', () => {
    const qm = new QualityManager('HIGH', true);
    expect(qm.evaluatePerformance(makeSnapshot(15, 2.0))).toBeNull();
    expect(qm.getTier()).toBe('HIGH');
    expect(qm.getDynamicScale()).toBe(1.0);
  });

  it('lowers dynamic resolution scale first, then downgrades tier after sustained drops', () => {
    const qm = new QualityManager('HIGH', true);

    // First low evaluation starts streak (no immediate change).
    expect(qm.evaluatePerformance(makeSnapshot(25, 5.0))).toBeNull();
    // Second consecutive low evaluation drops scale 1.0 -> 0.9.
    const e1 = qm.evaluatePerformance(makeSnapshot(25, 8.0));
    expect(e1?.reason).toBe('adaptive-scale');
    expect(qm.getDynamicScale()).toBe(0.9);
    expect(qm.getTier()).toBe('HIGH');

    // Step down until floor (0.75) then downgrade tier HIGH -> MEDIUM.
    qm.evaluatePerformance(makeSnapshot(25, 17.0));
    const e2 = qm.evaluatePerformance(makeSnapshot(25, 20.0));
    expect(e2?.reason).toBe('adaptive-scale');
    expect(qm.getDynamicScale()).toBe(0.8);

    qm.evaluatePerformance(makeSnapshot(25, 29.0));
    const e3 = qm.evaluatePerformance(makeSnapshot(25, 32.0));
    expect(e3?.reason).toBe('adaptive-scale');
    expect(qm.getDynamicScale()).toBe(0.75);

    qm.evaluatePerformance(makeSnapshot(25, 41.0));
    const e4 = qm.evaluatePerformance(makeSnapshot(25, 44.0));
    expect(e4?.reason).toBe('adaptive-downgrade');
    expect(qm.getTier()).toBe('MEDIUM');
    expect(qm.getDynamicScale()).toBe(1.0);
  });

  it('respects manual overrides and disables adaptive changes when turned off', () => {
    const qm = new QualityManager('HIGH', false);
    expect(qm.evaluatePerformance(makeSnapshot(10, 10))).toBeNull();
    expect(qm.evaluatePerformance(makeSnapshot(10, 15))).toBeNull();

    qm.setTier('ULTRA', 'manual');
    expect(qm.getTier()).toBe('ULTRA');
    expect(qm.getDynamicScale()).toBe(1.0);
  });
});
