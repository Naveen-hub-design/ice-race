import { describe, expect, it, vi } from 'vitest';
import { GameLoop } from '@/core/GameLoop';

function simulateRefresh(loop: GameLoop, refreshHz: number, capFps: number, durationSec: number): number {
  loop.setFrameRateCap(capFps);
  const stepMs = 1000 / refreshHz;
  let rendered = 0;
  const totalTicks = Math.round(durationSec * refreshHz);
  for (let i = 0; i < totalTicks; i++) {
    if (loop.shouldRenderAt(1000 + i * stepMs)) {
      rendered++;
    }
  }
  return rendered / durationSec;
}

describe('GameLoop', () => {
  it('runs deterministic fixed steps and caps frame delta spikes', () => {
    const onFixedUpdate = vi.fn();
    const onRender = vi.fn();
    const loop = new GameLoop(
      { onFixedUpdate, onRender },
      { fixedDeltaSeconds: 1 / 60, maxFrameDeltaSeconds: 0.1, maxSubSteps: 4 },
    );

    const r1 = loop.step(1 / 60);
    expect(r1.subSteps).toBe(1);
    expect(onFixedUpdate).toHaveBeenCalledTimes(1);
    expect(onRender).toHaveBeenCalledTimes(1);

    // Huge tab-switch delta should clamp to maxSubSteps (4), avoiding spiral-of-death.
    const r2 = loop.step(5.0);
    expect(r2.subSteps).toBe(4);
    expect(loop.fixedStepCount).toBe(5);
  });

  it('maintains 45 FPS average cadence on 60Hz instead of silently dropping to 30 FPS and reports honest pacing note', () => {
    const loop = new GameLoop(
      { onFixedUpdate: vi.fn(), onRender: vi.fn() },
      { fixedDeltaSeconds: 1 / 60, maxFrameDeltaSeconds: 0.1, maxSubSteps: 4 },
    );

    const fps60_45 = simulateRefresh(loop, 60, 45, 4);
    expect(fps60_45).toBeGreaterThanOrEqual(44);
    expect(fps60_45).toBeLessThanOrEqual(46);
    const info60_45 = loop.getPacingInfo(45);
    expect(info60_45.detectedRefreshHz).toBe(60);
    expect(info60_45.uniformForCap).toBe(false);
    expect(info60_45.note).toContain('3:2');
    expect(info60_45.note).toContain('30 FPS');

    // Uniform VSync alternatives on 60Hz
    expect(simulateRefresh(loop, 60, 30, 4)).toBeCloseTo(30, 0);
    expect(loop.getPacingInfo(30).uniformForCap).toBe(true);
    expect(simulateRefresh(loop, 60, 60, 4)).toBeCloseTo(60, 0);
    expect(loop.getPacingInfo(60).uniformForCap).toBe(true);
    expect(simulateRefresh(loop, 60, 0, 4)).toBeCloseTo(60, 0);
  });

  it('paces 45 FPS accurately on 90Hz, 120Hz, 144Hz, and 165Hz displays without burst catch-up after pauses', () => {
    const cases: Array<[number, boolean]> = [
      [90, true],
      [120, false],
      [144, false],
      [165, false],
    ];
    for (const [hz, expectedUniform] of cases) {
      const loop = new GameLoop(
        { onFixedUpdate: vi.fn(), onRender: vi.fn() },
        { fixedDeltaSeconds: 1 / 60, maxFrameDeltaSeconds: 0.1, maxSubSteps: 4 },
      );
      const renderedFps = simulateRefresh(loop, hz, 45, 4);
      expect(renderedFps).toBeGreaterThanOrEqual(43.5);
      expect(renderedFps).toBeLessThanOrEqual(46.5);
      expect(loop.getPacingInfo(45).detectedRefreshHz).toBe(hz);
      expect(loop.getPacingInfo(45).uniformForCap).toBe(expectedUniform);
    }

    // After a 2-second tab pause, next two ticks must NOT burst both frames consecutively.
    const loop = new GameLoop(
      { onFixedUpdate: vi.fn(), onRender: vi.fn() },
      { fixedDeltaSeconds: 1 / 60, maxFrameDeltaSeconds: 0.1, maxSubSteps: 4 },
    );
    loop.setFrameRateCap(45);
    expect(loop.shouldRenderAt(1000)).toBe(true);
    expect(loop.shouldRenderAt(3000)).toBe(true); // resume cleanly
    expect(loop.shouldRenderAt(3008)).toBe(false); // must not burst immediately
  });
});
