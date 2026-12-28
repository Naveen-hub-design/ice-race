import { describe, expect, it, vi } from 'vitest';
import { GameLoop } from '@/core/GameLoop';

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
});
