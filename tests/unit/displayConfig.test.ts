import { describe, expect, it } from 'vitest';
import {
  PRIMARY_TARGET_RESOLUTION,
  RESOLUTION_PRESETS,
  computeDisplayMetrics,
} from '@/config/displayConfig';
import { getGraphicsProfile } from '@/config/graphicsProfiles';

describe('Resolution and Display Support', () => {
  it('includes 720p, 1080p, 1440p, and optional 4K presets with 1080p primary target', () => {
    const ids = RESOLUTION_PRESETS.map((p) => p.id);
    expect(ids).toEqual(['auto', '720p', '1080p', '1440p', '2160p']);
    expect(PRIMARY_TARGET_RESOLUTION.width).toBe(1920);
    expect(PRIMARY_TARGET_RESOLUTION.height).toBe(1080);
    expect(PRIMARY_TARGET_RESOLUTION.targetFps).toBe(60);
  });

  it('never forces native 4K internal rendering on software or integrated GPUs', () => {
    const sw = computeDisplayMetrics({
      presetId: '2160p',
      containerWidth: 1920,
      containerHeight: 1080,
      devicePixelRatio: 1,
      userRenderScale: 1.0,
      dynamicScale: 1.0,
      profile: getGraphicsProfile('ULTRA'),
      classification: 'software',
      maxRenderbufferSize: 8192,
    });
    expect(sw.targetWidth).toBe(3840);
    expect(sw.renderWidth).toBe(1280);
    expect(sw.renderHeight).toBe(720);
    expect(sw.gpuCapApplied).toBe(true);
    expect(sw.gpuCapReason).toContain('1280px');

    const igpu = computeDisplayMetrics({
      presetId: '2160p',
      containerWidth: 1920,
      containerHeight: 1080,
      devicePixelRatio: 1,
      userRenderScale: 1.0,
      dynamicScale: 1.0,
      profile: getGraphicsProfile('HIGH'),
      classification: 'integrated',
      maxRenderbufferSize: 16384,
    });
    expect(igpu.targetWidth).toBe(3840);
    expect(igpu.renderWidth).toBe(1920);
    expect(igpu.renderHeight).toBe(1080);
    expect(igpu.gpuCapApplied).toBe(true);
  });

  it('allows native 4K internal rendering on discrete GPU with ULTRA profile', () => {
    const rtx = computeDisplayMetrics({
      presetId: '2160p',
      containerWidth: 1920,
      containerHeight: 1080,
      devicePixelRatio: 1,
      userRenderScale: 1.0,
      dynamicScale: 1.0,
      profile: getGraphicsProfile('ULTRA'),
      classification: 'discrete',
      maxRenderbufferSize: 16384,
    });
    expect(rtx.renderWidth).toBe(3840);
    expect(rtx.renderHeight).toBe(2160);
    expect(rtx.gpuCapApplied).toBe(false);
  });

  it('keeps internal render resolution cleanly separated from display CSS size', () => {
    const scaled = computeDisplayMetrics({
      presetId: '1080p',
      containerWidth: 1280,
      containerHeight: 720,
      devicePixelRatio: 1,
      userRenderScale: 0.75,
      dynamicScale: 0.8,
      profile: getGraphicsProfile('HIGH'),
      classification: 'discrete',
      maxRenderbufferSize: 16384,
    });
    expect(scaled.displayWidth).toBe(1280);
    expect(scaled.displayHeight).toBe(720);
    expect(scaled.targetWidth).toBe(1920);
    expect(scaled.targetHeight).toBe(1080);
    expect(scaled.renderWidth).toBe(1152);
    expect(scaled.renderHeight).toBe(648);
    expect(scaled.effectiveScale).toBeCloseTo(0.6, 2);
  });

  it('preserves 16:9 aspect ratio inside 4:3 and ultrawide containers', () => {
    const letterbox = computeDisplayMetrics({
      presetId: '1080p',
      containerWidth: 960,
      containerHeight: 720,
      devicePixelRatio: 1,
      userRenderScale: 1.0,
      dynamicScale: 1.0,
      profile: getGraphicsProfile('HIGH'),
      classification: 'discrete',
      maxRenderbufferSize: 16384,
    });
    expect(letterbox.displayWidth).toBe(960);
    expect(letterbox.displayHeight).toBe(540);
    expect(letterbox.displayWidth / letterbox.displayHeight).toBeCloseTo(16 / 9, 2);

    const pillarbox = computeDisplayMetrics({
      presetId: '1080p',
      containerWidth: 2560,
      containerHeight: 1080,
      devicePixelRatio: 1,
      userRenderScale: 1.0,
      dynamicScale: 1.0,
      profile: getGraphicsProfile('HIGH'),
      classification: 'discrete',
      maxRenderbufferSize: 16384,
    });
    expect(pillarbox.displayHeight).toBe(1080);
    expect(pillarbox.displayWidth).toBe(1920);
  });
});
