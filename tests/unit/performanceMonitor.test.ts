import { describe, expect, it } from 'vitest';
import { PerformanceMonitor } from '@/core/PerformanceMonitor';

describe('PerformanceMonitor', () => {
  it('returns zeroed metrics before samples are recorded', () => {
    const monitor = new PerformanceMonitor(30);
    const snap = monitor.getSnapshot();
    expect(snap.fps).toBe(0);
    expect(snap.sampleCount).toBe(0);
    expect(snap.frameCount).toBe(0);
  });

  it('computes accurate FPS, average frame time, min/max, and 1% low', () => {
    const monitor = new PerformanceMonitor(10);
    for (let i = 0; i < 10; i++) {
      monitor.recordFrame(i === 9 ? 50 : 10, {
        drawCalls: 14,
        triangles: 55000,
        geometries: 6,
        textures: 2,
      });
    }

    const snap = monitor.getSnapshot();
    expect(snap.avgFrameMs).toBeCloseTo(14, 5);
    expect(snap.fps).toBeCloseTo(1000 / 14, 4);
    expect(snap.minFrameMs).toBe(10);
    expect(snap.maxFrameMs).toBe(50);
    expect(snap.p99FrameMs).toBe(50);
    expect(snap.onePercentLowFps).toBeCloseTo(20, 4);
    expect(snap.drawCalls).toBe(14);
    expect(snap.triangles).toBe(55000);
  });

  it('wraps circular buffer and resets cleanly', () => {
    const monitor = new PerformanceMonitor(10);
    for (let i = 0; i < 25; i++) {
      monitor.recordFrame(20);
    }
    expect(monitor.getSnapshot().frameCount).toBe(25);
    expect(monitor.getSnapshot().sampleCount).toBe(10);
    expect(monitor.getSnapshot().fps).toBeCloseTo(50, 4);

    monitor.reset();
    expect(monitor.getSnapshot().sampleCount).toBe(0);
    expect(monitor.getSnapshot().frameCount).toBe(0);
  });
});
