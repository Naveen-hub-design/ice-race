import type { GraphicsProfile, QualityTier } from '@/config/graphicsProfiles';

/**
 * Physical PBR roughness anchors (linear perceptual roughness in [0, 1])
 * shared across snow terrain, racing track, frozen lake, and glacier shaders.
 */
export const MATERIAL_ROUGHNESS = {
  powderSnowMin: 0.84,
  powderSnowMax: 0.94,
  compactedSnowMin: 0.52,
  compactedSnowMax: 0.68,
  roughIceMin: 0.28,
  roughIceMax: 0.44,
  polishedIceMin: 0.09,
  polishedIceMax: 0.16,
  glacierMin: 0.14,
  glacierMax: 0.36,
  graniteMin: 0.78,
  graniteMax: 0.93,
  /** Schlick F0 for dielectric ice (IOR = 1.31): ((1.31 - 1) / (1.31 + 1))^2. */
  iceDielectricF0: Math.pow((1.31 - 1.0) / (1.31 + 1.0), 2),
} as const;

export interface MaterialShaderVariant {
  tier: QualityTier;
  noiseOctaves: number;
  normalFrequencyLayers: 1 | 2 | 3;
  crackParallaxSteps: number;
  enableSecondaryBranchCracks: boolean;
  enableGlacierSss: boolean;
  enableSparkle: boolean;
  enableRoughnessBlur: boolean;
  detailFadeStart: number;
  detailFadeEnd: number;
}

/**
 * Resolves profile-specific shader complexity budgets so LOW stays fast on
 * weak integrated/software GPUs while HIGH (RTX 3050 target) and ULTRA deliver
 * layered snow normals, branching parallax cracks, and glacier backlighting.
 */
export function resolveMaterialShaderVariant(profile: GraphicsProfile): MaterialShaderVariant {
  switch (profile.id) {
    case 'ULTRA':
      return {
        tier: 'ULTRA',
        noiseOctaves: 5,
        normalFrequencyLayers: 3,
        crackParallaxSteps: 6,
        enableSecondaryBranchCracks: true,
        enableGlacierSss: true,
        enableSparkle: true,
        enableRoughnessBlur: true,
        detailFadeStart: 120,
        detailFadeEnd: 520,
      };
    case 'HIGH':
      return {
        tier: 'HIGH',
        noiseOctaves: 4,
        normalFrequencyLayers: 3,
        crackParallaxSteps: 6,
        enableSecondaryBranchCracks: true,
        enableGlacierSss: true,
        enableSparkle: true,
        enableRoughnessBlur: true,
        detailFadeStart: 95,
        detailFadeEnd: 420,
      };
    case 'MEDIUM':
      return {
        tier: 'MEDIUM',
        noiseOctaves: 3,
        normalFrequencyLayers: 2,
        crackParallaxSteps: 3,
        enableSecondaryBranchCracks: false,
        enableGlacierSss: true,
        enableSparkle: false,
        enableRoughnessBlur: true,
        detailFadeStart: 70,
        detailFadeEnd: 300,
      };
    case 'LOW':
    default:
      return {
        tier: 'LOW',
        noiseOctaves: 2,
        normalFrequencyLayers: 1,
        crackParallaxSteps: 0,
        enableSecondaryBranchCracks: false,
        enableGlacierSss: false,
        enableSparkle: false,
        enableRoughnessBlur: false,
        detailFadeStart: 45,
        detailFadeEnd: 180,
      };
  }
}

export function estimateShaderComplexityScore(variant: MaterialShaderVariant): number {
  let score = variant.noiseOctaves * 10 + variant.normalFrequencyLayers * 15;
  score += variant.crackParallaxSteps * (variant.enableSecondaryBranchCracks ? 12 : 7);
  if (variant.enableGlacierSss) score += 14;
  if (variant.enableSparkle) score += 10;
  if (variant.enableRoughnessBlur) score += 8;
  return score;
}
