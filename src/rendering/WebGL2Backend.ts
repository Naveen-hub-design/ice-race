import * as THREE from 'three';
import {
  computeEffectivePixelRatio,
  type GraphicsProfile,
  type ShadowMapTypeSetting,
  type ToneMappingSetting,
} from '@/config/graphicsProfiles';
import { EngineError } from '@/core/errors';
import type { Logger } from '@/core/Logger';
import type { IRenderBackend } from '@/rendering/RenderBackend';
import type { RendererStats } from '@/rendering/types';

const SHADOW_MAP_TYPE: Readonly<Record<ShadowMapTypeSetting, THREE.ShadowMapType>> = {
  basic: THREE.BasicShadowMap,
  pcf: THREE.PCFShadowMap,
  'pcf-soft': THREE.PCFSoftShadowMap,
};

const TONE_MAPPING_TYPE: Readonly<Record<ToneMappingSetting, THREE.ToneMapping>> = {
  'aces-filmic': THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
  reinhard: THREE.ReinhardToneMapping,
};

export interface WebGL2BackendOptions {
  container: HTMLElement;
  profile: GraphicsProfile;
  logger: Logger;
}

/**
 * Primary WebGL2 rendering backend using Three.js WebGLRenderer.
 */
export class WebGL2Backend implements IRenderBackend {
  public readonly kind = 'webgl2' as const;
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly gl: WebGL2RenderingContext;

  private readonly logger: Logger;
  private widthValue = 1;
  private heightValue = 1;
  private pixelRatioValue = 1;
  private onContextLost: (() => void) | null = null;
  private onContextRestored: (() => void) | null = null;
  private disposed = false;

  constructor(options: WebGL2BackendOptions) {
    this.logger = options.logger;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'ICEBOUND 3D rendering canvas');

    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: options.profile.antialias,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      throw new EngineError(
        'WEBGL2_UNSUPPORTED',
        'WebGL2 is required to run ICEBOUND, but your browser or GPU did not provide a WebGL2 context.',
        { recoverable: false },
      );
    }

    this.gl = gl;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        context: gl,
        antialias: options.profile.antialias,
        powerPreference: 'high-performance',
        stencil: false,
      });
    } catch (error) {
      throw new EngineError(
        'RENDERER_INIT_FAILED',
        'Failed to initialize Three.js WebGL2 renderer.',
        { cause: error, detail: error instanceof Error ? error.message : String(error) },
      );
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    options.container.appendChild(this.canvas);

    const rect = options.container.getBoundingClientRect();
    this.applyProfile(options.profile, 1.0);
    this.resize(Math.max(1, rect.width), Math.max(1, rect.height), options.profile, 1.0);

    this.logger.info('WebGL2Backend', 'WebGL2 renderer initialized.', {
      width: this.widthValue,
      height: this.heightValue,
      pixelRatio: this.pixelRatioValue,
      antialias: options.profile.antialias,
    });
  }

  public get width(): number {
    return this.widthValue;
  }

  public get height(): number {
    return this.heightValue;
  }

  public get pixelRatio(): number {
    return this.pixelRatioValue;
  }

  public setContextLostHandlers(onLost: () => void, onRestored: () => void): void {
    this.onContextLost = onLost;
    this.onContextRestored = onRestored;
  }

  public setDisplayAndRenderSize(
    displayWidth: number,
    displayHeight: number,
    renderWidth: number,
    renderHeight: number,
  ): void {
    const safeDispW = Math.max(1, Math.round(displayWidth));
    const safeDispH = Math.max(1, Math.round(displayHeight));
    const safeRenderW = Math.max(1, Math.round(renderWidth));
    const safeRenderH = Math.max(1, Math.round(renderHeight));

    this.widthValue = safeRenderW;
    this.heightValue = safeRenderH;
    this.pixelRatioValue = Math.round((safeRenderW / safeDispW) * 100) / 100;

    // Exact internal buffer control (pixelRatio = 1 avoids hidden double-scaling).
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(safeRenderW, safeRenderH, false);

    // Explicit CSS display box preserves aspect ratio independently from internal buffer.
    this.canvas.style.width = `${safeDispW}px`;
    this.canvas.style.height = `${safeDispH}px`;
  }

  public resize(width: number, height: number, profile: GraphicsProfile, dynamicScale: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const effRatio = computeEffectivePixelRatio(profile, dpr, dynamicScale);
    this.setDisplayAndRenderSize(safeW, safeH, Math.round(safeW * effRatio), Math.round(safeH * effRatio));
  }

  public applyProfile(profile: GraphicsProfile, _dynamicScale: number): void {
    this.renderer.shadowMap.enabled = profile.shadows.enabled;
    this.renderer.shadowMap.type = SHADOW_MAP_TYPE[profile.shadows.type];
    this.renderer.toneMapping = TONE_MAPPING_TYPE[profile.postProcessing.toneMapping];
    this.renderer.toneMappingExposure = profile.postProcessing.exposure;
    // Display/render sizing is owned by GameEngine.applyDisplaySettings() in CSS px to avoid physical-px double-scaling.
  }

  public setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.disposed) return;
    this.renderer.render(scene, camera);
  }

  public resetStats(): void {
    this.renderer.info.reset();
  }

  public getStats(): RendererStats {
    const info = this.renderer.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs ? info.programs.length : 0,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.renderer.dispose();
    this.canvas.remove();
    this.logger.info('WebGL2Backend', 'WebGL2 renderer disposed.');
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.logger.error('WebGL2Backend', 'WebGL2 context lost.');
    this.onContextLost?.();
  };

  private readonly handleContextRestored = (): void => {
    this.logger.info('WebGL2Backend', 'WebGL2 context restored.');
    this.onContextRestored?.();
  };
}
