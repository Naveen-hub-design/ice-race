import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import type { Logger } from '@/core/Logger';
import type { GraphicsCapabilities, RenderPipelineStatus } from '@/rendering/types';

/**
 * Screen-space radial light-scattering (god rays) pass driven by the projected
 * sun screen UV. Operates in linear HDR prior to tone mapping and gates off
 * cleanly when the sun is behind the camera or disabled by profile (`LOW`).
 *
 * Technical honesty: Screen-space radial luminance march approximation — NOT
 * 3D shadow-map volumetric ray marching.
 */
const GodRaysShader = {
  name: 'IceboundGodRaysHalfResShader',
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenUv: { value: new THREE.Vector2(0.5, 0.6) },
    uSunVisibility: { value: 0.0 },
    uRayColor: { value: new THREE.Color('#ffd4a1') },
    uStrength: { value: 0.34 },
    uSamples: { value: 12 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenUv;
    uniform float uSunVisibility;
    uniform vec3 uRayColor;
    uniform float uStrength;
    uniform int uSamples;
    varying vec2 vUv;

    void main() {
      if (uSunVisibility <= 0.005 || uSamples <= 0 || uStrength <= 0.001) {
        gl_FragColor = vec4(0.0);
        return;
      }

      float radialFade = 1.0 - smoothstep(0.12, 1.05, length(vUv - uSunScreenUv));
      if (radialFade <= 0.002) {
        gl_FragColor = vec4(0.0);
        return;
      }

      vec2 delta = (vUv - uSunScreenUv) * (0.72 / float(max(uSamples, 1)));
      vec2 sampleUv = vUv;
      float illumDecay = 1.0;
      float accum = 0.0;

      for (int i = 0; i < 16; i++) {
        if (i >= uSamples) break;
        sampleUv -= delta;
        vec2 clampedUv = clamp(sampleUv, vec2(0.001), vec2(0.999));
        vec3 s = texture2D(tDiffuse, clampedUv).rgb;
        float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
        // Only true HDR solar disc / bright emissive beacons cast shafts (avoid blooming sunlit snow/gantry).
        float gate = smoothstep(1.35, 2.85, luma);
        accum += gate * illumDecay;
        illumDecay *= 0.91;
      }

      float rays = (accum / float(max(uSamples, 1))) * uStrength * uSunVisibility * (0.45 + 0.55 * radialFade);
      gl_FragColor = vec4(uRayColor * rays * 0.52, 1.0);
    }
  `,
};

const ColorGradingShader = {
  name: 'IceboundColorGradingShaderV5',
  uniforms: {
    tDiffuse: { value: null },
    tGodRays: { value: null },
    uGodRaysActive: { value: 0.0 },
    uContrast: { value: 1.03 },
    uSaturation: { value: 1.05 },
    uVignetteStrength: { value: 0.16 },
    uCoolShadowTint: { value: new THREE.Color('#112a4a') },
    uWarmHighlightTint: { value: new THREE.Color('#ffe1be') },
    uSplitToneAmount: { value: 0.14 },
    uHighlightKnee: { value: 1.65 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tGodRays;
    uniform float uGodRaysActive;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignetteStrength;
    uniform vec3 uCoolShadowTint;
    uniform vec3 uWarmHighlightTint;
    uniform float uSplitToneAmount;
    uniform float uHighlightKnee;
    varying vec2 vUv;

    float iceboundLuma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = max(texel.rgb, vec3(0.0));
      if (uGodRaysActive > 0.5) {
        color += max(texture2D(tGodRays, vUv).rgb, vec3(0.0));
      }

      // Gentle soft-shoulder highlight preservation before OutputPass ACES Filmic curve
      // so sunset sun disc, glowing beacons, and future vehicle headlights/nitro retain hue.
      float preLuma = iceboundLuma(color);
      if (preLuma > uHighlightKnee) {
        float compressed = uHighlightKnee + (preLuma - uHighlightKnee) / (1.0 + (preLuma - uHighlightKnee) * 0.55);
        color *= compressed / max(preLuma, 0.0001);
      }

      // Split toning (cool arctic shadows, warm sunlit highlights) in linear HDR space.
      float luma = iceboundLuma(color);
      float shadowMask = 1.0 - smoothstep(0.0, 0.36, luma);
      float highlightMask = smoothstep(0.36, 1.2, luma);
      color = mix(color, color * (0.86 + uCoolShadowTint * 0.72), shadowMask * uSplitToneAmount);
      color = mix(color, color * (0.93 + uWarmHighlightTint * 0.16), highlightMask * uSplitToneAmount * 0.75);

      // Gentle contrast curve anchored in linear space.
      color = pow(max(color, vec3(0.0)), vec3(uContrast));

      // Saturation adjustment.
      float gradedLuma = iceboundLuma(color);
      color = mix(vec3(gradedLuma), color, uSaturation);

      // Subtle optical vignette.
      vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
      float dist = length(centered);
      float vignette = 1.0 - smoothstep(0.46, 0.96, dist) * uVignetteStrength;
      color *= clamp(vignette, 0.0, 1.0);

      gl_FragColor = vec4(max(color, vec3(0.0)), texel.a);
    }
  `,
};

export interface PostProcessingPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  capabilities: GraphicsCapabilities;
  logger: Logger;
  profile: GraphicsProfile;
  width: number;
  height: number;
  pixelRatio: number;
}

/**
 * Configurable HDR EffectComposer pipeline (emissive bloom, screen-space radial
 * god rays, alpine split-tone color grading with highlight preservation, vignette,
 * and OutputPass filmic tone mapping / sRGB conversion).
 */
export class PostProcessingPipeline implements Disposable {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly logger: Logger;

  private composer: EffectComposer;
  private renderTarget: THREE.WebGLRenderTarget;
  private godRaysTarget: THREE.WebGLRenderTarget;
  private readonly godRaysMaterial: THREE.ShaderMaterial;
  private readonly godRaysQuad: FullScreenQuad;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly colorGradingPass: ShaderPass;
  private readonly outputPass: OutputPass;
  private readonly sunProjScratch = new THREE.Vector3();
  private readonly camForwardScratch = new THREE.Vector3();
  private godRaysEnabled = true;
  private sunVisibility = 0.0;

  private status: RenderPipelineStatus;
  private readonly targetType: 'half-float' | 'unsigned-byte';
  private readonly fallbackReason: string | null;

  constructor(options: PostProcessingPipelineOptions) {
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;
    this.logger = options.logger;

    if (options.capabilities.floatColorBufferSupported) {
      this.targetType = 'half-float';
      this.fallbackReason = null;
    } else {
      this.targetType = 'unsigned-byte';
      this.fallbackReason =
        'EXT_color_buffer_float unavailable; EffectComposer uses UnsignedByteType target.';
      this.logger.warn('PostProcessing', this.fallbackReason);
    }

    const rtWidth = Math.max(1, Math.round(options.width * options.pixelRatio));
    const rtHeight = Math.max(1, Math.round(options.height * options.pixelRatio));

    this.renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: this.targetType === 'half-float' ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0,
      depthBuffer: true,
      stencilBuffer: false,
    });
    // Half-resolution god-rays buffer slashes HDR texture-tap bandwidth by 4×.
    this.godRaysTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(rtWidth * 0.5)),
      Math.max(1, Math.round(rtHeight * 0.5)),
      {
        type: this.targetType === 'half-float' ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: 0,
        depthBuffer: false,
        stencilBuffer: false,
      },
    );
    this.godRaysMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(GodRaysShader.uniforms),
      vertexShader: GodRaysShader.vertexShader,
      fragmentShader: GodRaysShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.godRaysQuad = new FullScreenQuad(this.godRaysMaterial);

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(options.pixelRatio);
    this.composer.setSize(options.width, options.height);

    this.renderPass = new RenderPass(this.scene, this.camera);
    // Half-resolution bloom mip chain reduces Gaussian bandwidth ~75% with indistinguishable glow.
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.round(options.width * 0.5)),
        Math.max(1, Math.round(options.height * 0.5)),
      ),
      options.profile.postProcessing.bloomStrength,
      options.profile.postProcessing.bloomRadius,
      options.profile.postProcessing.bloomThreshold,
    );
    this.colorGradingPass = new ShaderPass(ColorGradingShader);
    const cgU = this.colorGradingPass.uniforms as Record<string, { value: unknown }>;
    if (cgU['tGodRays']) cgU['tGodRays'].value = this.godRaysTarget.texture;
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.colorGradingPass);
    this.composer.addPass(this.outputPass);

    this.status = {
      postProcessingActive: false,
      renderTargetType: 'direct',
      bloomActive: false,
      colorGradingActive: false,
      fallbackReason: this.fallbackReason,
    };

    this.applyProfile(options.profile);
  }

  public getStatus(): RenderPipelineStatus {
    return this.status;
  }

  private baseGodRayStrength = 0.34;
  private godRayWeatherScale = 1.0;

  public applyAtmosphere(preset: AtmospherePreset): void {
    this.baseGodRayStrength = preset.godRayStrength;
    const grU = this.godRaysMaterial.uniforms;
    if (grU['uRayColor']?.value instanceof THREE.Color) {
      grU['uRayColor'].value.set(preset.sunScatterColor);
    }
    if (grU['uStrength']) grU['uStrength'].value = preset.godRayStrength * this.godRayWeatherScale;

    const cgU = this.colorGradingPass.uniforms as Record<string, { value: unknown }>;
    if (cgU['uCoolShadowTint']?.value instanceof THREE.Color) {
      cgU['uCoolShadowTint'].value.set(preset.shadowSplitTint);
    }
    if (cgU['uWarmHighlightTint']?.value instanceof THREE.Color) {
      cgU['uWarmHighlightTint'].value.set(preset.highlightSplitTint);
    }
  }

  public setGodRayWeatherScale(scale: number): void {
    this.godRayWeatherScale = Math.max(0, Math.min(1.4, Number.isFinite(scale) ? scale : 1.0));
    const grU = this.godRaysMaterial.uniforms;
    if (grU['uStrength']) grU['uStrength'].value = this.baseGodRayStrength * this.godRayWeatherScale;
  }

  public updateSunScreenProjection(sunDirection: THREE.Vector3): void {
    if (!this.godRaysEnabled) {
      this.sunVisibility = 0.0;
      return;
    }

    this.camera.getWorldDirection(this.camForwardScratch);
    const forwardDot = this.camForwardScratch.dot(sunDirection);
    const grU = this.godRaysMaterial.uniforms;

    if (forwardDot <= 0.05) {
      this.sunVisibility = 0.0;
      if (grU['uSunVisibility']) grU['uSunVisibility'].value = 0.0;
      return;
    }

    this.sunProjScratch.copy(sunDirection).multiplyScalar(1500).add(this.camera.position);
    this.sunProjScratch.project(this.camera);

    const sx = this.sunProjScratch.x * 0.5 + 0.5;
    const sy = this.sunProjScratch.y * 0.5 + 0.5;
    if (grU['uSunScreenUv']?.value instanceof THREE.Vector2) {
      grU['uSunScreenUv'].value.set(sx, sy);
    }

    const edgeDist = Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5));
    const onScreenFade = 1.0 - THREE.MathUtils.smoothstep(edgeDist, 0.42, 0.92);
    const vis = THREE.MathUtils.clamp(forwardDot * 1.45, 0, 1) * onScreenFade;
    this.sunVisibility = vis;
    if (grU['uSunVisibility']) grU['uSunVisibility'].value = vis;
  }

  public applyProfile(profile: GraphicsProfile): void {
    const pp = profile.postProcessing;
    const atmo = profile.atmosphere;

    this.godRaysEnabled = pp.enabled && atmo.godRaysEnabled && atmo.godRaySamples > 0;
    const grU = this.godRaysMaterial.uniforms;
    if (grU['uSamples']) grU['uSamples'].value = atmo.godRaySamples;

    this.bloomPass.enabled = pp.enabled && pp.bloomEnabled;
    this.bloomPass.strength = pp.bloomStrength;
    this.bloomPass.radius = pp.bloomRadius;
    this.bloomPass.threshold = pp.bloomThreshold;

    this.colorGradingPass.enabled = pp.enabled && (pp.colorGradingEnabled || this.godRaysEnabled);
    const uniforms = this.colorGradingPass.uniforms as Record<string, { value: number }>;
    if (uniforms['uContrast']) uniforms['uContrast'].value = pp.contrast;
    if (uniforms['uSaturation']) uniforms['uSaturation'].value = pp.saturation;
    if (uniforms['uVignetteStrength']) uniforms['uVignetteStrength'].value = pp.vignetteStrength;

    this.status = {
      postProcessingActive: pp.enabled,
      renderTargetType: pp.enabled ? this.targetType : 'direct',
      bloomActive: pp.enabled && pp.bloomEnabled,
      colorGradingActive: pp.enabled && pp.colorGradingEnabled,
      fallbackReason: this.fallbackReason,
    };
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    const halfW = Math.max(1, Math.round(safeWidth * pixelRatio * 0.5));
    const halfH = Math.max(1, Math.round(safeHeight * pixelRatio * 0.5));
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(safeWidth, safeHeight);
    this.bloomPass.resolution.set(Math.max(1, Math.round(safeWidth * 0.5)), Math.max(1, Math.round(safeHeight * 0.5)));
    this.godRaysTarget.setSize(halfW, halfH);
  }

  public setRenderSize(renderWidth: number, renderHeight: number): void {
    const safeW = Math.max(1, Math.round(renderWidth));
    const safeH = Math.max(1, Math.round(renderHeight));
    const halfW = Math.max(1, Math.round(safeW * 0.5));
    const halfH = Math.max(1, Math.round(safeH * 0.5));
    this.composer.setPixelRatio(1);
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(halfW, halfH);
    this.godRaysTarget.setSize(halfW, halfH);
  }

  public render(): void {
    if (!this.status.postProcessingActive) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const cgU = this.colorGradingPass.uniforms as Record<string, { value: unknown }>;
    const grStrength = (this.godRaysMaterial.uniforms['uStrength']?.value as number | undefined) ?? 0;
    const runGodRays = this.godRaysEnabled && this.sunVisibility > 0.005 && grStrength > 0.001;

    if (runGodRays) {
      // Pre-render the HDR scene into readBuffer? RenderPass populates readBuffer via composer,
      // so render scene once via renderer into readBuffer? Even simpler: let EffectComposer render!
      // For exact readBuffer contents before bloom/grading, execute RenderPass + half-res GodRays first.
      this.renderPass.render(this.renderer, this.composer.writeBuffer, this.composer.readBuffer, 0, false);
      if (this.godRaysMaterial.uniforms['tDiffuse']) {
        this.godRaysMaterial.uniforms['tDiffuse'].value = this.composer.readBuffer.texture;
      }
      const prevTarget = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.godRaysTarget);
      this.godRaysQuad.render(this.renderer);
      this.renderer.setRenderTarget(prevTarget);
      if (cgU['uGodRaysActive']) cgU['uGodRaysActive'].value = 1.0;

      // Run remaining passes without double-rendering RenderPass.
      this.renderPass.enabled = false;
      this.composer.render();
      this.renderPass.enabled = true;
    } else {
      if (cgU['uGodRaysActive']) cgU['uGodRaysActive'].value = 0.0;
      this.composer.render();
    }
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.godRaysQuad.dispose();
    this.godRaysMaterial.dispose();
    this.godRaysTarget.dispose();
    this.composer.dispose();
    this.renderTarget.dispose();
  }
}
