import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { RendererClassification } from '@/rendering/types';

export type ResolutionPresetId = 'auto' | '720p' | '1080p' | '1440p' | '2160p';

export interface ResolutionPreset {
  id: ResolutionPresetId;
  label: string;
  shortLabel: string;
  /** Target output dimensions in pixels (null = match responsive viewport). */
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
}

export const RESOLUTION_PRESETS: readonly ResolutionPreset[] = [
  { id: 'auto', label: 'Auto (Viewport)', shortLabel: 'Auto', width: null, height: null, aspectRatio: null },
  { id: '720p', label: '1280×720 (HD)', shortLabel: '720p', width: 1280, height: 720, aspectRatio: 16 / 9 },
  { id: '1080p', label: '1920×1080 (FHD Target)', shortLabel: '1080p', width: 1920, height: 1080, aspectRatio: 16 / 9 },
  { id: '1440p', label: '2560×1440 (QHD)', shortLabel: '1440p', width: 2560, height: 1440, aspectRatio: 16 / 9 },
  { id: '2160p', label: '3840×2160 (4K Optional)', shortLabel: '4K', width: 3840, height: 2160, aspectRatio: 16 / 9 },
] as const;

export const PRIMARY_TARGET_RESOLUTION = {
  width: 1920,
  height: 1080,
  targetFps: 60,
  referenceGpu: 'NVIDIA GeForce RTX 3050 6GB Laptop GPU',
} as const;

export interface ComputedDisplayMetrics {
  presetId: ResolutionPresetId;
  /** CSS display box of the canvas on screen (aspect-ratio preserved). */
  displayWidth: number;
  displayHeight: number;
  /** Intended output target resolution before internal scaling & GPU cap. */
  targetWidth: number;
  targetHeight: number;
  /** Actual internal WebGL2 backbuffer & EffectComposer render resolution. */
  renderWidth: number;
  renderHeight: number;
  aspectRatio: number;
  userRenderScale: number;
  dynamicScale: number;
  effectiveScale: number;
  /** True when GPU/profile safety cap lowered internal resolution below requested target. */
  gpuCapApplied: boolean;
  gpuCapReason: string | null;
}

/**
 * Returns the maximum safe internal horizontal render resolution for the
 * active GPU class and graphics tier so 4K output is never forced onto weaker hardware.
 */
export function getMaxInternalRenderWidth(
  classification: RendererClassification,
  profile: GraphicsProfile,
  maxRenderbufferSize: number,
): { maxWidth: number; reason: string } {
  const hwCap = maxRenderbufferSize > 0 ? maxRenderbufferSize : 4096;

  if (classification === 'software') {
    return {
      maxWidth: Math.min(hwCap, 1280),
      reason: 'Software WebGL renderer capped at 1280px internal width.',
    };
  }

  if (classification === 'integrated' || classification === 'unknown') {
    const cap = profile.id === 'ULTRA' ? 2560 : profile.id === 'LOW' ? 1280 : 1920;
    return {
      maxWidth: Math.min(hwCap, cap),
      reason: `Integrated/unclassified GPU on ${profile.id} capped at ${cap}px internal width.`,
    };
  }

  // Discrete GPU (RTX 3050 6GB target): 1080p–1440p native on HIGH, optional 4K on ULTRA.
  const discreteCap =
    profile.id === 'ULTRA'
      ? 3840
      : profile.id === 'HIGH'
        ? 2560
        : profile.id === 'MEDIUM'
          ? 1920
          : 1280;

  return {
    maxWidth: Math.min(hwCap, discreteCap),
    reason: `Profile ${profile.id} caps internal render width at ${discreteCap}px.`,
  };
}

/**
 * Computes unambiguous display box size (CSS px, aspect-preserved inside container),
 * target output resolution, and actual internal WebGL2 render resolution.
 */
export function computeDisplayMetrics(input: {
  presetId: ResolutionPresetId;
  containerWidth: number;
  containerHeight: number;
  devicePixelRatio: number;
  userRenderScale: number;
  dynamicScale: number;
  profile: GraphicsProfile;
  classification: RendererClassification;
  maxRenderbufferSize: number;
}): ComputedDisplayMetrics {
  const containerW = Math.max(320, Math.round(input.containerWidth));
  const containerH = Math.max(180, Math.round(input.containerHeight));
  const safeDpr = Number.isFinite(input.devicePixelRatio) && input.devicePixelRatio > 0
    ? input.devicePixelRatio
    : 1;
  const userScale = Math.max(0.5, Math.min(1.0, Number.isFinite(input.userRenderScale) ? input.userRenderScale : 1.0));
  const dynScale = Math.max(0.5, Math.min(1.0, Number.isFinite(input.dynamicScale) ? input.dynamicScale : 1.0));

  const preset = RESOLUTION_PRESETS.find((p) => p.id === input.presetId) ?? RESOLUTION_PRESETS[0]!;

  let displayWidth = containerW;
  let displayHeight = containerH;
  let targetWidth: number;
  let targetHeight: number;

  if (preset.width !== null && preset.height !== null) {
    // Fixed output preset: preserve exact aspect ratio inside the viewport container.
    const targetAspect = preset.width / preset.height;
    const containerAspect = containerW / containerH;
    if (containerAspect > targetAspect) {
      displayHeight = containerH;
      displayWidth = Math.max(1, Math.round(containerH * targetAspect));
    } else {
      displayWidth = containerW;
      displayHeight = Math.max(1, Math.round(containerW / targetAspect));
    }
    targetWidth = preset.width;
    targetHeight = preset.height;
  } else {
    // Responsive Auto viewport: target matches physical container pixels clamped by profile max DPR.
    const cappedDpr = Math.min(safeDpr, profileMaxDpr(input.profile));
    targetWidth = Math.max(320, Math.round(containerW * cappedDpr));
    targetHeight = Math.max(180, Math.round(containerH * cappedDpr));
  }

  const baseScale = preset.id === 'auto' ? input.profile.resolutionScale : 1.0;
  let renderWidth = Math.max(320, Math.round(targetWidth * baseScale * userScale * dynScale));
  let renderHeight = Math.max(180, Math.round(targetHeight * baseScale * userScale * dynScale));

  const { maxWidth, reason } = getMaxInternalRenderWidth(
    input.classification,
    input.profile,
    input.maxRenderbufferSize,
  );

  let gpuCapApplied = false;
  let gpuCapReason: string | null = null;
  if (renderWidth > maxWidth) {
    const downFactor = maxWidth / renderWidth;
    renderWidth = Math.max(320, Math.round(renderWidth * downFactor));
    renderHeight = Math.max(180, Math.round(renderHeight * downFactor));
    gpuCapApplied = true;
    gpuCapReason = `${reason} Output ${targetWidth}×${targetHeight} preserved via upscaling from ${renderWidth}×${renderHeight}.`;
  }

  const effectiveScale = Math.round((renderWidth / Math.max(1, targetWidth)) * 100) / 100;

  return {
    presetId: preset.id,
    displayWidth,
    displayHeight,
    targetWidth,
    targetHeight,
    renderWidth,
    renderHeight,
    aspectRatio: targetWidth / Math.max(1, targetHeight),
    userRenderScale: Math.round(userScale * 100) / 100,
    dynamicScale: Math.round(dynScale * 100) / 100,
    effectiveScale,
    gpuCapApplied,
    gpuCapReason,
  };
}

function profileMaxDpr(profile: GraphicsProfile): number {
  return Math.max(1.0, profile.maxPixelRatio);
}
