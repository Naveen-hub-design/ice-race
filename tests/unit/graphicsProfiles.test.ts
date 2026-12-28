import { describe, expect, it } from 'vitest';
import {
  GRAPHICS_PROFILES,
  QUALITY_TIER_ORDER,
  computeEffectivePixelRatio,
  getGraphicsProfile,
  getHigherQualityTier,
  getLowerQualityTier,
} from '@/config/graphicsProfiles';

describe('graphicsProfiles', () => {
  it('defines all four quality tiers in ascending order', () => {
    expect(QUALITY_TIER_ORDER).toEqual(['LOW', 'MEDIUM', 'HIGH', 'ULTRA']);
    for (const tier of QUALITY_TIER_ORDER) {
      expect(GRAPHICS_PROFILES[tier].id).toBe(tier);
    }
  });

  it('scales terrain segments, shadow resolution, and particle budgets monotonically', () => {
    for (let i = 0; i < QUALITY_TIER_ORDER.length - 1; i++) {
      const lower = getGraphicsProfile(QUALITY_TIER_ORDER[i]!);
      const higher = getGraphicsProfile(QUALITY_TIER_ORDER[i + 1]!);

      expect(higher.terrain.segments).toBeGreaterThan(lower.terrain.segments);
      expect(higher.terrain.detailOctaves).toBeGreaterThan(lower.terrain.detailOctaves);
      expect(higher.terrain.parallaxSteps).toBeGreaterThan(lower.terrain.parallaxSteps);
      expect(higher.shadows.mapSize).toBeGreaterThan(lower.shadows.mapSize);
      expect(higher.particles.maxSnowParticles).toBeGreaterThan(lower.particles.maxSnowParticles);
      expect(higher.maxPixelRatio).toBeGreaterThanOrEqual(lower.maxPixelRatio);
    }
  });

  it('keeps HIGH balanced for RTX 3050 Laptop 6GB target hardware', () => {
    const high = getGraphicsProfile('HIGH');
    expect(high.shadows.mapSize).toBe(2048);
    expect(high.maxPixelRatio).toBeLessThanOrEqual(1.5);
    expect(high.postProcessing.motionBlurPermitted).toBe(false);
  });

  it('navigates adjacent quality tiers accurately', () => {
    expect(getLowerQualityTier('LOW')).toBeNull();
    expect(getLowerQualityTier('MEDIUM')).toBe('LOW');
    expect(getLowerQualityTier('ULTRA')).toBe('HIGH');

    expect(getHigherQualityTier('ULTRA')).toBeNull();
    expect(getHigherQualityTier('HIGH')).toBe('ULTRA');
    expect(getHigherQualityTier('LOW')).toBe('MEDIUM');
  });

  it('clamps effective pixel ratio safely across HiDPI screens and dynamic scale', () => {
    const high = getGraphicsProfile('HIGH');
    expect(computeEffectivePixelRatio(high, 3.0, 1.0)).toBe(1.5);
    expect(computeEffectivePixelRatio(high, 1.0, 0.8)).toBe(0.8);
    expect(computeEffectivePixelRatio(getGraphicsProfile('LOW'), 2.0, 0.5)).toBe(0.5);
    expect(computeEffectivePixelRatio(high, Number.NaN, Number.NaN)).toBe(1.0);
  });
});
