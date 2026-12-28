import type { QualityTier } from '@/config/graphicsProfiles';

export type RenderBackendKind = 'webgl2' | 'webgpu';

export type RendererClassification = 'discrete' | 'integrated' | 'software' | 'unknown';

export interface GraphicsCapabilities {
  backend: RenderBackendKind;
  webgl2Supported: boolean;
  webgpuApiPresent: boolean;
  glVersion: string;
  shadingLanguageVersion: string;
  vendor: string;
  renderer: string;
  debugRendererInfoExposed: boolean;
  classification: RendererClassification;
  maxTextureSize: number;
  maxRenderbufferSize: number;
  maxTextureImageUnits: number;
  maxCubeMapTextureSize: number;
  maxVertexUniformVectors: number;
  maxSamples: number;
  maxAnisotropy: number;
  floatColorBufferSupported: boolean;
  floatTextureLinearSupported: boolean;
  compressedFormats: readonly string[];
  deviceMemoryGb: number | null;
  hardwareConcurrency: number | null;
  devicePixelRatio: number;
  recommendedTier: QualityTier;
  recommendationReason: string;
}

export interface RenderPipelineStatus {
  postProcessingActive: boolean;
  renderTargetType: 'half-float' | 'unsigned-byte' | 'direct';
  bloomActive: boolean;
  colorGradingActive: boolean;
  fallbackReason: string | null;
}

export interface QualityChangeEvent {
  previousTier: QualityTier;
  nextTier: QualityTier;
  dynamicScale: number;
  reason: 'initial' | 'manual' | 'adaptive-downgrade' | 'adaptive-scale';
  message: string;
}

export interface RendererStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}
