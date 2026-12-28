import type { QualityTier } from '@/config/graphicsProfiles';
import type { GraphicsCapabilities, RendererClassification } from '@/rendering/types';

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number;
  gpu?: unknown;
}

const SOFTWARE_RENDERER_PATTERNS = [
  /swiftshader/i,
  /llvmpipe/i,
  /software/i,
  /microsoft basic render/i,
  /mesa offscreen/i,
  /subzero/i,
];

const DISCRETE_GPU_PATTERNS = [
  /nvidia/i,
  /geforce/i,
  /rtx\s*\d/i,
  /gtx\s*\d/i,
  /quadro/i,
  /radeon\s*rx/i,
  /radeon\s*pro/i,
  /arc\s*a\d/i,
];

const INTEGRATED_GPU_PATTERNS = [
  /intel.*(uhd|hd|iris|graphics)/i,
  /radeon\(tm\)\s*graphics/i,
  /vega\s*\d/i,
  /adreno/i,
  /mali/i,
  /powervr/i,
  /apple\s*m\d/i,
];

export function classifyRendererString(
  renderer: string,
  debugInfoExposed: boolean,
): RendererClassification {
  if (!debugInfoExposed || !renderer || renderer === 'Not exposed by browser') {
    return 'unknown';
  }
  if (SOFTWARE_RENDERER_PATTERNS.some((p) => p.test(renderer))) {
    return 'software';
  }
  if (DISCRETE_GPU_PATTERNS.some((p) => p.test(renderer))) {
    return 'discrete';
  }
  if (INTEGRATED_GPU_PATTERNS.some((p) => p.test(renderer))) {
    return 'integrated';
  }
  return 'unknown';
}

export function recommendQualityTier(input: {
  classification: RendererClassification;
  maxTextureSize: number;
  floatColorBufferSupported: boolean;
  deviceMemoryGb: number | null;
  renderer: string;
}): { tier: QualityTier; reason: string } {
  if (input.classification === 'software') {
    return {
      tier: 'LOW',
      reason: 'Software WebGL renderer detected; selected LOW for responsiveness.',
    };
  }

  if (input.maxTextureSize < 4096 || !input.floatColorBufferSupported) {
    return {
      tier: 'LOW',
      reason: 'Limited texture size or missing float render-target support; selected LOW.',
    };
  }

  if (input.deviceMemoryGb !== null && input.deviceMemoryGb <= 4) {
    return {
      tier: 'MEDIUM',
      reason: 'Reported device memory is 4 GB or lower; selected MEDIUM.',
    };
  }

  if (input.classification === 'discrete') {
    // Reference target (RTX 3050 Laptop 6GB) and other discrete GPUs start on HIGH,
    // leaving ULTRA opt-in so startup stays comfortably smooth.
    if (/rtx\s*(30|40|50)\d0/i.test(input.renderer) || /rx\s*(6|7|8|9)\d{2}/i.test(input.renderer)) {
      return {
        tier: 'HIGH',
        reason: 'Capable discrete GPU detected; defaulting to HIGH (ULTRA available manually).',
      };
    }
    return {
      tier: 'HIGH',
      reason: 'Discrete GPU detected; defaulting to HIGH.',
    };
  }

  if (input.classification === 'integrated') {
    return {
      tier: 'MEDIUM',
      reason: 'Integrated GPU detected; defaulting to MEDIUM for stable frame pacing.',
    };
  }

  return {
    tier: 'MEDIUM',
    reason: 'GPU identity not exposed by browser; defaulting conservatively to MEDIUM.',
  };
}

/**
 * Probes WebGL2 hardware/browser capabilities honestly without inventing
 * values when browser privacy settings hide renderer metadata.
 */
export function detectGraphicsCapabilities(
  existingContext?: WebGL2RenderingContext | null,
): GraphicsCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithHints) : null;
  const webgpuApiPresent = Boolean(nav && 'gpu' in nav && nav.gpu !== undefined);
  const devicePixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const deviceMemoryGb =
    nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const hardwareConcurrency =
    nav && typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;

  let gl: WebGL2RenderingContext | null = existingContext ?? null;
  let createdTempCanvas = false;

  if (!gl && typeof document !== 'undefined') {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    gl = probeCanvas.getContext('webgl2', {
      powerPreference: 'high-performance',
      antialias: false,
      depth: true,
      stencil: false,
    });
    createdTempCanvas = gl !== null;
  }

  if (!gl) {
    return {
      backend: 'webgl2',
      webgl2Supported: false,
      webgpuApiPresent,
      glVersion: 'Unavailable',
      shadingLanguageVersion: 'Unavailable',
      vendor: 'Unavailable',
      renderer: 'Unavailable',
      debugRendererInfoExposed: false,
      classification: 'unknown',
      maxTextureSize: 0,
      maxRenderbufferSize: 0,
      maxTextureImageUnits: 0,
      maxCubeMapTextureSize: 0,
      maxVertexUniformVectors: 0,
      maxSamples: 0,
      maxAnisotropy: 1,
      floatColorBufferSupported: false,
      floatTextureLinearSupported: false,
      compressedFormats: [],
      deviceMemoryGb,
      hardwareConcurrency,
      devicePixelRatio,
      recommendedTier: 'LOW',
      recommendationReason: 'WebGL2 context could not be created.',
    };
  }

  try {
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const debugRendererInfoExposed = debugExt !== null;
    const vendor = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL) ?? 'Not exposed by browser')
      : 'Not exposed by browser';
    const renderer = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? 'Not exposed by browser')
      : 'Not exposed by browser';

    const glVersion = String(gl.getParameter(gl.VERSION) ?? 'Unknown');
    const shadingLanguageVersion = String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) ?? 'Unknown');
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0);
    const maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) ?? 0);
    const maxTextureImageUnits = Number(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) ?? 0);
    const maxCubeMapTextureSize = Number(gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE) ?? 0);
    const maxVertexUniformVectors = Number(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) ?? 0);
    const maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES) ?? 0);

    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ??
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ??
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAnisotropy = anisoExt
      ? Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) ?? 1)
      : 1;

    const floatColorBufferSupported =
      gl.getExtension('EXT_color_buffer_float') !== null ||
      gl.getExtension('EXT_color_buffer_half_float') !== null;
    const floatTextureLinearSupported = gl.getExtension('OES_texture_float_linear') !== null;

    const compressedFormats: string[] = [];
    if (gl.getExtension('WEBGL_compressed_texture_astc')) compressedFormats.push('ASTC');
    if (gl.getExtension('EXT_texture_compression_bptc')) compressedFormats.push('BC7/BPTC');
    if (gl.getExtension('WEBGL_compressed_texture_s3tc')) compressedFormats.push('S3TC/DXT');
    if (gl.getExtension('WEBGL_compressed_texture_etc')) compressedFormats.push('ETC2');

    const classification = classifyRendererString(renderer, debugRendererInfoExposed);
    const recommendation = recommendQualityTier({
      classification,
      maxTextureSize,
      floatColorBufferSupported,
      deviceMemoryGb,
      renderer,
    });

    return {
      backend: 'webgl2',
      webgl2Supported: true,
      webgpuApiPresent,
      glVersion,
      shadingLanguageVersion,
      vendor,
      renderer,
      debugRendererInfoExposed,
      classification,
      maxTextureSize,
      maxRenderbufferSize,
      maxTextureImageUnits,
      maxCubeMapTextureSize,
      maxVertexUniformVectors,
      maxSamples,
      maxAnisotropy,
      floatColorBufferSupported,
      floatTextureLinearSupported,
      compressedFormats,
      deviceMemoryGb,
      hardwareConcurrency,
      devicePixelRatio,
      recommendedTier: recommendation.tier,
      recommendationReason: recommendation.reason,
    };
  } finally {
    if (createdTempCanvas) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
}
