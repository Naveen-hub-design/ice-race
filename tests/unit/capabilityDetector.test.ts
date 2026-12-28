import { describe, expect, it } from 'vitest';
import {
  classifyRendererString,
  recommendQualityTier,
} from '@/rendering/CapabilityDetector';

describe('CapabilityDetector heuristics', () => {
  it('classifies discrete, integrated, software, and unexposed renderers accurately', () => {
    expect(
      classifyRendererString('ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 6GB Laptop GPU Direct3D11)', true),
    ).toBe('discrete');
    expect(classifyRendererString('AMD Radeon RX 7600M', true)).toBe('discrete');
    expect(classifyRendererString('Intel(R) UHD Graphics', true)).toBe('integrated');
    expect(classifyRendererString('Google SwiftShader', true)).toBe('software');
    expect(classifyRendererString('llvmpipe (LLVM 15.0.7)', true)).toBe('software');
    expect(classifyRendererString('Not exposed by browser', false)).toBe('unknown');
    expect(classifyRendererString('NVIDIA GeForce RTX 4090', false)).toBe('unknown');
  });

  it('defaults RTX 3050 Laptop GPU to HIGH rather than ULTRA', () => {
    const result = recommendQualityTier({
      classification: 'discrete',
      maxTextureSize: 16384,
      floatColorBufferSupported: true,
      deviceMemoryGb: 16,
      renderer: 'NVIDIA GeForce RTX 3050 6GB Laptop GPU',
    });
    expect(result.tier).toBe('HIGH');
  });

  it('selects LOW for software renderers or missing float color buffer support', () => {
    expect(
      recommendQualityTier({
        classification: 'software',
        maxTextureSize: 8192,
        floatColorBufferSupported: true,
        deviceMemoryGb: 16,
        renderer: 'Google SwiftShader',
      }).tier,
    ).toBe('LOW');

    expect(
      recommendQualityTier({
        classification: 'discrete',
        maxTextureSize: 8192,
        floatColorBufferSupported: false,
        deviceMemoryGb: 16,
        renderer: 'NVIDIA GeForce GTX 1050',
      }).tier,
    ).toBe('LOW');
  });

  it('defaults conservatively to MEDIUM when renderer metadata is hidden', () => {
    const result = recommendQualityTier({
      classification: 'unknown',
      maxTextureSize: 8192,
      floatColorBufferSupported: true,
      deviceMemoryGb: null,
      renderer: 'Not exposed by browser',
    });
    expect(result.tier).toBe('MEDIUM');
  });
});
