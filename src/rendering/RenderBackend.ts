import type * as THREE from 'three';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import type { RenderBackendKind, RendererStats } from '@/rendering/types';

/**
 * Backend-agnostic rendering contract.
 * WebGL2 is the primary baseline implementation; an optional WebGPU backend can
 * implement this interface without rewriting scene, environment, or UI code.
 */
export interface IRenderBackend extends Disposable {
  readonly kind: RenderBackendKind;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;

  resize(width: number, height: number, profile: GraphicsProfile, dynamicScale: number): void;
  setDisplayAndRenderSize(
    displayWidth: number,
    displayHeight: number,
    renderWidth: number,
    renderHeight: number,
  ): void;
  applyProfile(profile: GraphicsProfile, dynamicScale: number): void;
  setExposure(exposure: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  resetStats(): void;
  getStats(): RendererStats;
  setContextLostHandlers(onLost: () => void, onRestored: () => void): void;
}
