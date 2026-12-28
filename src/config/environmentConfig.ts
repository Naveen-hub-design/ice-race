/**
 * Atmospheric lighting and foundation terrain presets.
 * Values are authored in linear RGB hex strings for physically consistent rendering.
 */

export type TimeOfDayPresetId = 'golden-sunset' | 'crisp-sunrise' | 'polar-twilight';

export interface AtmospherePreset {
  id: TimeOfDayPresetId;
  label: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunColor: string;
  sunIntensity: number;
  skyZenithColor: string;
  skyMidColor: string;
  skyHorizonColor: string;
  horizonGlowColor: string;
  groundBounceColor: string;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  heightFogBaseY: number;
  heightFogFalloff: number;
  sunScatterColor: string;
  godRayStrength: number;
  mistTint: string;
  shadowSplitTint: string;
  highlightSplitTint: string;
  cloudTint: string;
  cloudOpacity: number;
  exposureOffset: number;
  iceTint: string;
  sssColor: string;
}

export const ATMOSPHERE_PRESETS: Readonly<Record<TimeOfDayPresetId, AtmospherePreset>> = {
  'golden-sunset': {
    id: 'golden-sunset',
    label: 'Golden Sunset',
    sunElevationDeg: 11.5,
    sunAzimuthDeg: -148,
    sunColor: '#ffbe82',
    sunIntensity: 3.1,
    skyZenithColor: '#132440',
    skyMidColor: '#3a557c',
    skyHorizonColor: '#e2a37a',
    horizonGlowColor: '#ffcf8f',
    groundBounceColor: '#394c66',
    hemiSkyColor: '#8eb1dc',
    hemiGroundColor: '#3a4a63',
    hemiIntensity: 0.72,
    fogColor: '#cfa793',
    fogDensity: 0.00105,
    heightFogBaseY: 2.0,
    heightFogFalloff: 0.019,
    sunScatterColor: '#ffd4a1',
    godRayStrength: 0.34,
    mistTint: '#d8e3f2',
    shadowSplitTint: '#112a4a',
    highlightSplitTint: '#ffe1be',
    cloudTint: '#ffd8ba',
    cloudOpacity: 0.42,
    exposureOffset: 0.0,
    iceTint: '#4f8db8',
    sssColor: '#58b4e6',
  },

  'crisp-sunrise': {
    id: 'crisp-sunrise',
    label: 'Crisp Sunrise',
    sunElevationDeg: 17.5,
    sunAzimuthDeg: 132,
    sunColor: '#ffe0bd',
    sunIntensity: 3.35,
    skyZenithColor: '#1d4473',
    skyMidColor: '#5e8cc0',
    skyHorizonColor: '#d9e3f0',
    horizonGlowColor: '#ffe6c2',
    groundBounceColor: '#667f9e',
    hemiSkyColor: '#b7d4f2',
    hemiGroundColor: '#5c728a',
    hemiIntensity: 0.85,
    fogColor: '#cad9ea',
    fogDensity: 0.00085,
    heightFogBaseY: 1.5,
    heightFogFalloff: 0.021,
    sunScatterColor: '#fff1d9',
    godRayStrength: 0.28,
    mistTint: '#e5f0fb',
    shadowSplitTint: '#183a61',
    highlightSplitTint: '#fff3df',
    cloudTint: '#fff3e6',
    cloudOpacity: 0.34,
    exposureOffset: -0.05,
    iceTint: '#4e96c7',
    sssColor: '#66c9f2',
  },

  'polar-twilight': {
    id: 'polar-twilight',
    label: 'Polar Twilight',
    sunElevationDeg: 4.5,
    sunAzimuthDeg: -165,
    sunColor: '#ff9675',
    sunIntensity: 1.9,
    skyZenithColor: '#091124',
    skyMidColor: '#1c2f54',
    skyHorizonColor: '#7a5974',
    horizonGlowColor: '#f29572',
    groundBounceColor: '#182438',
    hemiSkyColor: '#4c6ea1',
    hemiGroundColor: '#1f2b40',
    hemiIntensity: 0.62,
    fogColor: '#424766',
    fogDensity: 0.00125,
    heightFogBaseY: 2.5,
    heightFogFalloff: 0.017,
    sunScatterColor: '#ffab88',
    godRayStrength: 0.38,
    mistTint: '#8ba4cc',
    shadowSplitTint: '#0d1d3d',
    highlightSplitTint: '#ffbba3',
    cloudTint: '#e5a496',
    cloudOpacity: 0.36,
    exposureOffset: 0.14,
    iceTint: '#3675a6',
    sssColor: '#419ed9',
  },
};

export const FOUNDATION_TERRAIN_CONFIG = {
  size: 420,
  seed: 20261227,
  baseHeight: 0,
  maxElevation: 26,
  lakeLevel: 0.2,
  lakeCenterX: 10,
  lakeCenterZ: -26,
  lakeRadiusX: 38,
  lakeRadiusZ: 28,
} as const;

export const ALPINE_WORLD_CONFIG = {
  size: 1600,
  /** Outer distant skirt extends visible alpine horizon cleanly into fog. */
  outerSkirtSize: 2800,
  seed: 20261228,
  baseHeight: 4.0,
  maxMountainHeight: 195,
  lakeLevel: 0.0,
  lakeCenterX: 28,
  lakeCenterZ: -38,
  lakeRadiusX: 150,
  lakeRadiusZ: 106,
  trackWidth: 18,
  trackShoulderWidth: 5.5,
  trackSampleCount: 280,
  checkpointCount: 4,
  colliderGridResolution: 96,
} as const;
