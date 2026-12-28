import { describe, expect, it } from 'vitest';
import { getGraphicsProfile } from '@/config/graphicsProfiles';
import { CAMERA_PRESETS } from '@/engine/CameraController';
import {
  MATERIAL_ROUGHNESS,
  estimateShaderComplexityScore,
  resolveMaterialShaderVariant,
} from '@/materials/materialQuality';
import {
  GLSL_NOISE_CORE,
  GLSL_VORONOI_CRACKS,
} from '@/rendering/shaders/iceboundNoise.glsl';

describe('M3 Snow & Ice Material Architecture', () => {
  it('enforces physically ordered dielectric roughness anchors', () => {
    expect(MATERIAL_ROUGHNESS.polishedIceMax).toBeLessThan(MATERIAL_ROUGHNESS.roughIceMin);
    expect(MATERIAL_ROUGHNESS.roughIceMax).toBeLessThan(MATERIAL_ROUGHNESS.compactedSnowMin);
    expect(MATERIAL_ROUGHNESS.compactedSnowMax).toBeLessThan(MATERIAL_ROUGHNESS.powderSnowMin);
    expect(MATERIAL_ROUGHNESS.graniteMin).toBeGreaterThan(0.7);
    // Dielectric ice IOR = 1.31 => F0 ~ 0.018
    expect(MATERIAL_ROUGHNESS.iceDielectricF0).toBeCloseTo(0.018, 3);
  });

  it('scales shader variant complexity monotonically from LOW to ULTRA', () => {
    const low = resolveMaterialShaderVariant(getGraphicsProfile('LOW'));
    const med = resolveMaterialShaderVariant(getGraphicsProfile('MEDIUM'));
    const high = resolveMaterialShaderVariant(getGraphicsProfile('HIGH'));
    const ultra = resolveMaterialShaderVariant(getGraphicsProfile('ULTRA'));

    expect(low.crackParallaxSteps).toBe(0);
    expect(low.enableGlacierSss).toBe(false);
    expect(low.normalFrequencyLayers).toBe(1);

    expect(med.crackParallaxSteps).toBe(3);
    expect(med.enableSecondaryBranchCracks).toBe(false);
    expect(med.normalFrequencyLayers).toBe(2);

    expect(high.crackParallaxSteps).toBe(6);
    expect(high.enableSecondaryBranchCracks).toBe(true);
    expect(high.normalFrequencyLayers).toBe(3);
    expect(high.enableSparkle).toBe(true);

    expect(estimateShaderComplexityScore(low)).toBeLessThan(estimateShaderComplexityScore(med));
    expect(estimateShaderComplexityScore(med)).toBeLessThan(estimateShaderComplexityScore(high));
    expect(estimateShaderComplexityScore(high)).toBeLessThan(estimateShaderComplexityScore(ultra));
  });

  it('keeps shared GLSL helpers prefix-safe and NaN-guarded', () => {
    const combined = `${GLSL_NOISE_CORE}\n${GLSL_VORONOI_CRACKS}`;
    // Prevent regression against Three.js 0.188 built-in `luminance()` collision.
    expect(combined).not.toMatch(/\bfloat\s+luminance\s*\(/);
    expect(combined).toContain('ib_fresnelSchlickRoughness');
    expect(combined).toContain('ib_domainWarp');
    expect(combined).toContain('ib_voronoiEdge');
    expect(combined).toContain('sqrt(max(');
  });

  it('exposes all 5 scene presets and all 5 M3 material showcase presets', () => {
    const scenePresets = CAMERA_PRESETS.filter((p) => p.group === 'scene');
    const matPresets = CAMERA_PRESETS.filter((p) => p.group === 'material');
    expect(scenePresets.length).toBe(5);
    expect(matPresets.map((p) => p.id)).toEqual([
      'mat-powder',
      'mat-track',
      'mat-ice',
      'mat-glacier',
      'mat-granite',
    ]);
  });
});
