import { describe, expect, it, vi } from 'vitest';
import { DisposableRegistry } from '@/core/Disposable';
import { EventBus } from '@/core/EventBus';
import { clamp, smoothstep, sunDirectionFromAngles } from '@/utils/math';

describe('Core utilities', () => {
  it('supports typed EventBus subscribe, unsubscribe, emit, and clear', () => {
    const bus = new EventBus<{ ping: number; msg: string }>();
    const fn = vi.fn();
    const unsub = bus.on('ping', fn);

    bus.emit('ping', 7);
    expect(fn).toHaveBeenCalledWith(7);

    unsub();
    bus.emit('ping', 9);
    expect(fn).toHaveBeenCalledTimes(1);

    bus.on('msg', fn);
    bus.clear();
    bus.emit('msg', 'hello');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('disposes registered resources in LIFO order once', () => {
    const order: string[] = [];
    const registry = new DisposableRegistry();
    registry.add(() => order.push('first'));
    registry.add({ dispose: () => order.push('second') });
    registry.add(() => order.push('third'));

    registry.dispose();
    registry.dispose();
    expect(order).toEqual(['third', 'second', 'first']);
    expect(registry.isDisposed).toBe(true);
  });

  it('computes unit sun direction vectors and math helpers cleanly', () => {
    const [dx, dy, dz] = sunDirectionFromAngles(15, -140);
    expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1, 6);
    expect(dy).toBeGreaterThan(0);
    expect(clamp(5, 0, 2)).toBe(2);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 5);
  });
});
