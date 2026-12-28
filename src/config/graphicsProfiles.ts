/**
 * Graphics quality profile definitions for ICEBOUND — Extreme Ice Racing.
 *
 * Primary reference hardware: NVIDIA GeForce RTX 3050 Laptop GPU (6 GB VRAM),
 * 16 GB system RAM. Default startup profile is intentionally balanced (HIGH on
 * capable discrete GPUs, MEDIUM on unknown/integrated GPUs, LOW on software or
 * severely constrained renderers) rather than ULTRA.
 */

export type QualityTier = 'ULTRA' | 'HIGH' | 'MEDIUM' | 'LOW';

export type ShadowMapTypeSetting = 'basic' | 'pcf' | 'pcf-soft';

export type ToneMappingSetting = 'aces-filmic' | 'agx' | 'neutral' | 'reinhard';

export interface PostProcessingConfig {
  enabled: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  colorGradingEnabled: boolean;
  vignetteStrength: number;
  contrast: number;
  saturation: number;
  motionBlurPermitted: boolean;
  exposure: number;
  toneMapping: ToneMappingSetting;
}

export interface ShadowConfig {
  enabled: boolean;
  type: ShadowMapTypeSetting;
  mapSize: number;
  cascadeCount: number;
  shadowDistance: number;
  bias: number;
  normalBias: number;
}

export interface ReflectionConfig {
  enabled: boolean;
  planarEnabled: boolean;
  resolutionScale: number;
  updateIntervalFrames: number;
  maxDistance: number;
  envMapSize: number;
}

export interface TerrainQualityConfig {
  segments: number;
  detailOctaves: number;
  parallaxSteps: number;
  enableSparkle: boolean;
  enableSubsurfaceScattering: boolean;
  enableIceCracks: boolean;
}

export interface ParticleBudgetConfig {
  maxSnowParticles: number;
  maxSprayParticles: number;
  maxExhaustParticles: number;
}

export interface PropDensityConfig {
  rockCount: number;
  iceBoulderCount: number;
  glacierCount: number;
  snowMoundCount: number;
  pineTreeCount: number;
  markerInterval: number;
  lodDistance: number;
}

export interface AtmosphereQualityConfig {
  fogQuality: 'low' | 'medium' | 'high' | 'ultra';
  heightFogEnabled: boolean;
  godRaysEnabled: boolean;
  godRaySamples: number;
  lakeMistLayers: number;
  glacierFogEnabled: boolean;
  aoStrength: number;
  contactShadowsEnabled: boolean;
  windGustsEnabled: boolean;
}

export interface GraphicsProfile {
  id: QualityTier;
  label: string;
  description: string;
  /** Multiplier applied to window.devicePixelRatio (clamped by maxPixelRatio). */
  resolutionScale: number;
  /** Hard ceiling on effective pixel ratio to prevent runaway fillrate on 4K/HiDPI screens. */
  maxPixelRatio: number;
  antialias: boolean;
  anisotropy: number;
  targetFps: number;
  minAcceptableFps: number;
  shadows: ShadowConfig;
  reflections: ReflectionConfig;
  terrain: TerrainQualityConfig;
  props: PropDensityConfig;
  atmosphere: AtmosphereQualityConfig;
  particles: ParticleBudgetConfig;
  postProcessing: PostProcessingConfig;
  fogDensityScale: number;
  ambientOcclusionEnabled: boolean;
}

export const QUALITY_TIER_ORDER: readonly QualityTier[] = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'] as const;

export const GRAPHICS_PROFILES: Readonly<Record<QualityTier, GraphicsProfile>> = {
  ULTRA: {
    id: 'ULTRA',
    label: 'Ultra',
    description: 'Maximum visual fidelity for desktop RTX-class GPUs.',
    resolutionScale: 1.0,
    maxPixelRatio: 2.0,
    antialias: true,
    anisotropy: 16,
    targetFps: 60,
    minAcceptableFps: 45,
    shadows: {
      enabled: true,
      type: 'pcf-soft',
      mapSize: 3072,
      cascadeCount: 4,
      shadowDistance: 440,
      bias: -0.00022,
      normalBias: 0.032,
    },
    reflections: {
      enabled: true,
      planarEnabled: true,
      resolutionScale: 0.75,
      updateIntervalFrames: 2,
      maxDistance: 580,
      envMapSize: 512,
    },
    terrain: {
      segments: 256,
      detailOctaves: 5,
      parallaxSteps: 12,
      enableSparkle: true,
      enableSubsurfaceScattering: true,
      enableIceCracks: true,
    },
    props: {
      rockCount: 160,
      iceBoulderCount: 85,
      glacierCount: 38,
      snowMoundCount: 130,
      pineTreeCount: 240,
      markerInterval: 2,
      lodDistance: 950,
    },
    atmosphere: {
      fogQuality: 'ultra',
      heightFogEnabled: true,
      godRaysEnabled: true,
      godRaySamples: 12,
      lakeMistLayers: 3,
      glacierFogEnabled: true,
      aoStrength: 0.42,
      contactShadowsEnabled: true,
      windGustsEnabled: true,
    },
    particles: {
      maxSnowParticles: 6000,
      maxSprayParticles: 2400,
      maxExhaustParticles: 800,
    },
    postProcessing: {
      enabled: true,
      bloomEnabled: true,
      bloomStrength: 0.22,
      bloomRadius: 0.4,
      bloomThreshold: 1.12,
      colorGradingEnabled: true,
      vignetteStrength: 0.2,
      contrast: 1.04,
      saturation: 1.07,
      motionBlurPermitted: true,
      exposure: 1.04,
      toneMapping: 'aces-filmic',
    },
    fogDensityScale: 1.0,
    ambientOcclusionEnabled: true,
  },

  HIGH: {
    id: 'HIGH',
    label: 'High',
    description: 'Balanced cinematic target tuned for RTX 3050 Laptop (6 GB VRAM).',
    resolutionScale: 1.0,
    maxPixelRatio: 1.5,
    antialias: true,
    anisotropy: 8,
    targetFps: 60,
    minAcceptableFps: 42,
    shadows: {
      enabled: true,
      type: 'pcf-soft',
      mapSize: 2048,
      cascadeCount: 3,
      shadowDistance: 360,
      bias: -0.00028,
      normalBias: 0.038,
    },
    reflections: {
      enabled: true,
      planarEnabled: true,
      resolutionScale: 0.65,
      updateIntervalFrames: 2,
      maxDistance: 560,
      envMapSize: 256,
    },
    terrain: {
      segments: 192,
      detailOctaves: 4,
      parallaxSteps: 8,
      enableSparkle: true,
      enableSubsurfaceScattering: true,
      enableIceCracks: true,
    },
    props: {
      rockCount: 120,
      iceBoulderCount: 60,
      glacierCount: 28,
      snowMoundCount: 95,
      pineTreeCount: 170,
      markerInterval: 2,
      lodDistance: 720,
    },
    atmosphere: {
      fogQuality: 'high',
      heightFogEnabled: true,
      godRaysEnabled: true,
      godRaySamples: 10,
      lakeMistLayers: 2,
      glacierFogEnabled: true,
      aoStrength: 0.34,
      contactShadowsEnabled: true,
      windGustsEnabled: true,
    },
    particles: {
      maxSnowParticles: 3500,
      maxSprayParticles: 1400,
      maxExhaustParticles: 500,
    },
    postProcessing: {
      enabled: true,
      bloomEnabled: true,
      bloomStrength: 0.18,
      bloomRadius: 0.34,
      bloomThreshold: 1.18,
      colorGradingEnabled: true,
      vignetteStrength: 0.16,
      contrast: 1.03,
      saturation: 1.05,
      motionBlurPermitted: false,
      exposure: 1.02,
      toneMapping: 'aces-filmic',
    },
    fogDensityScale: 1.0,
    ambientOcclusionEnabled: true,
  },

  MEDIUM: {
    id: 'MEDIUM',
    label: 'Medium',
    description: 'Stable performance for integrated GPUs or battery mode.',
    resolutionScale: 0.85,
    maxPixelRatio: 1.25,
    antialias: true,
    anisotropy: 4,
    targetFps: 60,
    minAcceptableFps: 30,
    shadows: {
      enabled: true,
      type: 'pcf',
      mapSize: 1024,
      cascadeCount: 2,
      shadowDistance: 240,
      bias: -0.00045,
      normalBias: 0.055,
    },
    reflections: {
      enabled: true,
      planarEnabled: true,
      resolutionScale: 0.45,
      updateIntervalFrames: 4,
      maxDistance: 420,
      envMapSize: 128,
    },
    terrain: {
      segments: 144,
      detailOctaves: 3,
      parallaxSteps: 4,
      enableSparkle: false,
      enableSubsurfaceScattering: true,
      enableIceCracks: true,
    },
    props: {
      rockCount: 80,
      iceBoulderCount: 40,
      glacierCount: 20,
      snowMoundCount: 60,
      pineTreeCount: 100,
      markerInterval: 3,
      lodDistance: 520,
    },
    atmosphere: {
      fogQuality: 'medium',
      heightFogEnabled: true,
      godRaysEnabled: true,
      godRaySamples: 6,
      lakeMistLayers: 1,
      glacierFogEnabled: false,
      aoStrength: 0.18,
      contactShadowsEnabled: false,
      windGustsEnabled: true,
    },
    particles: {
      maxSnowParticles: 1500,
      maxSprayParticles: 600,
      maxExhaustParticles: 250,
    },
    postProcessing: {
      enabled: true,
      bloomEnabled: true,
      bloomStrength: 0.16,
      bloomRadius: 0.3,
      bloomThreshold: 1.08,
      colorGradingEnabled: true,
      vignetteStrength: 0.12,
      contrast: 1.02,
      saturation: 1.02,
      motionBlurPermitted: false,
      exposure: 1.0,
      toneMapping: 'aces-filmic',
    },
    fogDensityScale: 1.08,
    ambientOcclusionEnabled: false,
  },

  LOW: {
    id: 'LOW',
    label: 'Low',
    description: 'Compatibility profile for weak integrated or software renderers.',
    resolutionScale: 0.65,
    maxPixelRatio: 1.0,
    antialias: false,
    anisotropy: 1,
    targetFps: 30,
    minAcceptableFps: 20,
    shadows: {
      enabled: false,
      type: 'basic',
      mapSize: 512,
      cascadeCount: 1,
      shadowDistance: 90,
      bias: -0.001,
      normalBias: 0.08,
    },
    reflections: {
      enabled: false,
      planarEnabled: false,
      resolutionScale: 0.25,
      updateIntervalFrames: 6,
      maxDistance: 160,
      envMapSize: 64,
    },
    terrain: {
      segments: 88,
      detailOctaves: 2,
      parallaxSteps: 1,
      enableSparkle: false,
      enableSubsurfaceScattering: false,
      enableIceCracks: false,
    },
    props: {
      rockCount: 42,
      iceBoulderCount: 20,
      glacierCount: 12,
      snowMoundCount: 30,
      pineTreeCount: 45,
      markerInterval: 4,
      lodDistance: 360,
    },
    atmosphere: {
      fogQuality: 'low',
      heightFogEnabled: false,
      godRaysEnabled: false,
      godRaySamples: 0,
      lakeMistLayers: 0,
      glacierFogEnabled: false,
      aoStrength: 0.0,
      contactShadowsEnabled: false,
      windGustsEnabled: false,
    },
    particles: {
      maxSnowParticles: 400,
      maxSprayParticles: 180,
      maxExhaustParticles: 80,
    },
    postProcessing: {
      enabled: false,
      bloomEnabled: false,
      bloomStrength: 0.0,
      bloomRadius: 0.0,
      bloomThreshold: 1.5,
      colorGradingEnabled: false,
      vignetteStrength: 0.0,
      contrast: 1.0,
      saturation: 1.0,
      motionBlurPermitted: false,
      exposure: 1.0,
      toneMapping: 'aces-filmic',
    },
    fogDensityScale: 1.15,
    ambientOcclusionEnabled: false,
  },
};

export function getGraphicsProfile(tier: QualityTier): GraphicsProfile {
  return GRAPHICS_PROFILES[tier];
}

export function getLowerQualityTier(tier: QualityTier): QualityTier | null {
  const index = QUALITY_TIER_ORDER.indexOf(tier);
  if (index <= 0) return null;
  return QUALITY_TIER_ORDER[index - 1] ?? null;
}

export function getHigherQualityTier(tier: QualityTier): QualityTier | null {
  const index = QUALITY_TIER_ORDER.indexOf(tier);
  if (index < 0 || index >= QUALITY_TIER_ORDER.length - 1) return null;
  return QUALITY_TIER_ORDER[index + 1] ?? null;
}

export function computeEffectivePixelRatio(
  profile: GraphicsProfile,
  devicePixelRatio: number,
  dynamicScale = 1.0,
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeDyn = Math.max(0.5, Math.min(1.0, Number.isFinite(dynamicScale) ? dynamicScale : 1));
  const scaled = Math.min(safeDpr, profile.maxPixelRatio) * profile.resolutionScale * safeDyn;
  return Math.max(0.5, Math.round(scaled * 100) / 100);
}
