import type { ResolutionPresetId } from '@/config/displayConfig';
import type { QualityTier } from '@/config/graphicsProfiles';

export interface GameSettings {
  masterVolume: number; // 0..1
  engineVolume: number; // 0..1
  effectsVolume: number; // 0..1
  musicVolume: number; // 0..1 (ambient pad placeholder ready)
  qualityTier: QualityTier;
  resolutionPreset: ResolutionPresetId;
  renderScale: number; // 0.5..1.0
  vsync: boolean;
  frameRateCap: 0 | 30 | 45 | 60;
  cameraMode: 'chase-near' | 'chase-far' | 'hood';
  motionEffects: boolean;
  snowIntensity: number; // 0.25..1.5
  locale: 'en';
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  masterVolume: 0.75,
  engineVolume: 0.8,
  effectsVolume: 0.8,
  musicVolume: 0.5,
  qualityTier: 'HIGH',
  resolutionPreset: 'auto',
  renderScale: 1.0,
  vsync: true,
  frameRateCap: 60,
  cameraMode: 'chase-near',
  motionEffects: true,
  snowIntensity: 1.0,
  locale: 'en',
};

const VALID_TIERS = new Set<string>(['LOW', 'MEDIUM', 'HIGH', 'ULTRA']);
const VALID_RES = new Set<string>(['auto', '720p', '1080p', '1440p', '2160p']);
const VALID_CAM = new Set<string>(['chase-near', 'chase-far', 'hood']);
const VALID_FPS_CAPS = new Set<number>([0, 30, 45, 60]);

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function sanitizeSettings(raw: Partial<GameSettings> | undefined): GameSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GAME_SETTINGS };
  return {
    masterVolume: clampNum(raw.masterVolume, 0, 1, DEFAULT_GAME_SETTINGS.masterVolume),
    engineVolume: clampNum(raw.engineVolume, 0, 1, DEFAULT_GAME_SETTINGS.engineVolume),
    effectsVolume: clampNum(raw.effectsVolume, 0, 1, DEFAULT_GAME_SETTINGS.effectsVolume),
    musicVolume: clampNum(raw.musicVolume, 0, 1, DEFAULT_GAME_SETTINGS.musicVolume),
    qualityTier: VALID_TIERS.has(String(raw.qualityTier))
      ? (raw.qualityTier as QualityTier)
      : DEFAULT_GAME_SETTINGS.qualityTier,
    resolutionPreset: VALID_RES.has(String(raw.resolutionPreset))
      ? (raw.resolutionPreset as ResolutionPresetId)
      : DEFAULT_GAME_SETTINGS.resolutionPreset,
    renderScale: clampNum(raw.renderScale, 0.5, 1.0, DEFAULT_GAME_SETTINGS.renderScale),
    vsync: typeof raw.vsync === 'boolean' ? raw.vsync : DEFAULT_GAME_SETTINGS.vsync,
    frameRateCap: VALID_FPS_CAPS.has(Number(raw.frameRateCap))
      ? (Number(raw.frameRateCap) as 0 | 30 | 45 | 60)
      : DEFAULT_GAME_SETTINGS.frameRateCap,
    cameraMode: VALID_CAM.has(String(raw.cameraMode))
      ? (raw.cameraMode as GameSettings['cameraMode'])
      : DEFAULT_GAME_SETTINGS.cameraMode,
    motionEffects: typeof raw.motionEffects === 'boolean' ? raw.motionEffects : DEFAULT_GAME_SETTINGS.motionEffects,
    snowIntensity: clampNum(raw.snowIntensity, 0.25, 1.5, DEFAULT_GAME_SETTINGS.snowIntensity),
    locale: 'en',
  };
}
