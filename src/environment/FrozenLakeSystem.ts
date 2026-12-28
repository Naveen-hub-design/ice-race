import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { ALPINE_WORLD_CONFIG, type AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import {
  MATERIAL_ROUGHNESS,
  resolveMaterialShaderVariant,
} from '@/materials/materialQuality';
import {
  GLSL_NOISE_CORE,
  GLSL_VORONOI_CRACKS,
} from '@/rendering/shaders/iceboundNoise.glsl';
import type { AlpineTerrain } from '@/terrain/AlpineTerrain';

export interface FrozenLakeStatus {
  planarActive: boolean;
  textureWidth: number;
  textureHeight: number;
  updateIntervalFrames: number;
  maxDistance: number;
  reflectionRenders: number;
  parallaxSteps: number;
  secondaryCracks: boolean;
  fallbackReason: string | null;
}

const FrozenLakeReflectorShader = {
  name: 'IceboundFrozenLakeShaderV3',
  uniforms: {
    color: { value: new THREE.Color('#6fa6cc') },
    tDiffuse: { value: null },
    textureMatrix: { value: new THREE.Matrix4() },
    uSunDirection: { value: new THREE.Vector3(-0.5, 0.2, -0.8) },
    uSunColor: { value: new THREE.Color('#ffbe82') },
    uSkyColor: { value: new THREE.Color('#3a557c') },
    uHorizonColor: { value: new THREE.Color('#e2a37a') },
    uDeepIceColor: { value: new THREE.Color('#16344e') },
    uSssColor: { value: new THREE.Color('#58b4e6') },
    uFogColor: { value: new THREE.Color('#cfa793') },
    uFogDensity: { value: 0.00105 },
    uParallaxSteps: { value: 6 },
    uSecondaryCracks: { value: 1.0 },
    uEnablePlanar: { value: 1.0 },
    uEnableCracks: { value: 1.0 },
    uEnableBlur: { value: 1.0 },
    uIceF0: { value: MATERIAL_ROUGHNESS.iceDielectricF0 },
    uDirectOutput: { value: 0.0 },
    uExposure: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflUv;
    varying vec3 vWorldPos;
    varying float vEdgeDist;
    attribute float aEdgeDist;

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      vReflUv = textureMatrix * vec4(position, 1.0);
      vEdgeDist = aEdgeDist;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform vec3 uSunDirection;
    uniform vec3 uSunColor;
    uniform vec3 uSkyColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uDeepIceColor;
    uniform vec3 uSssColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform int uParallaxSteps;
    uniform float uSecondaryCracks;
    uniform float uEnablePlanar;
    uniform float uEnableCracks;
    uniform float uEnableBlur;
    uniform float uIceF0;
    uniform float uDirectOutput;
    uniform float uExposure;

    varying vec4 vReflUv;
    varying vec3 vWorldPos;
    varying float vEdgeDist;

    ${GLSL_NOISE_CORE}
    ${GLSL_VORONOI_CRACKS}

    /**
     * Multi-scale branching ice fracture field returning:
     * x = sharp white surface/edge crack, y = dark deep cavity core, z = cyan subsurface rim.
     */
    vec3 ib_iceFractureField(vec2 p, float widthScale, bool includeBranch) {
      vec2 warped = ib_domainWarp(p * 0.72, 0.24) / 0.72;
      vec2 v1 = ib_voronoiEdge(warped);
      float wMod = 0.75 + 0.55 * ib_noise2(p * 0.58 + vec2(3.1, -2.7));
      float macroGate = smoothstep(0.28, 0.68, ib_noise2(p * 0.42 + vec2(-1.4, 5.2)));

      float wSharp = 0.020 * widthScale * wMod;
      float sharp = (1.0 - smoothstep(0.004, wSharp, v1.x)) * macroGate;
      float cavity = (1.0 - smoothstep(0.0, wSharp * 0.45, v1.x)) * macroGate;
      float sssEdge = (1.0 - smoothstep(wSharp * 0.4, wSharp * 1.75, v1.x)) * macroGate;

      if (includeBranch) {
        // Secondary finer branching fractures sprouting near primary stress cells.
        vec2 v2 = ib_voronoiEdge(warped * 2.35 + vec2(7.1, -4.3));
        float branchGate = smoothstep(0.36, 0.76, sssEdge + ib_noise2(p * 1.15) * 0.42);
        float wSub = 0.026 * widthScale;
        float subCrack = (1.0 - smoothstep(0.005, wSub, v2.x)) * branchGate * 0.55;
        sharp = clamp(sharp + subCrack, 0.0, 1.0);
        sssEdge = clamp(sssEdge + subCrack * 0.65, 0.0, 1.0);
      }

      return vec3(sharp, cavity, sssEdge);
    }

    vec3 fallbackSkyRefl(vec3 reflDir, vec3 sunDir) {
      float elev = clamp(reflDir.y, 0.0, 1.0);
      vec3 c = mix(uHorizonColor, uSkyColor, smoothstep(0.0, 0.55, elev));
      float sd = max(dot(reflDir, sunDir), 0.0);
      c += uSunColor * (pow(sd, 14.0) * 0.35 + pow(sd, 96.0) * 1.1);
      return c;
    }

    void main() {
      vec3 viewVec = cameraPosition - vWorldPos;
      float camDist = length(viewVec);
      vec3 viewDir = viewVec / max(camDist, 0.0001);
      vec3 sunDir = normalize(uSunDirection);

      // Roughness / frosted-snow patch variation: clear polished ice vs rough frozen ice.
      vec2 frostUv = ib_domainWarp(vWorldPos.xz * 0.022, 0.45);
      float frostMacro = ib_fbm(frostUv, 3);
      float frostFine = ib_fbm(vWorldPos.xz * 0.14, 3);
      float frostMask = smoothstep(0.48, 0.78, frostMacro * 0.76 + frostFine * 0.34);

      // Smooth organic shoreline frost-to-snow rim.
      float shoreFrost = smoothstep(0.76, 1.06, vEdgeDist + (frostFine - 0.5) * 0.12);

      // Physical ice roughness mapping (polished vs rough frozen vs frosted shore).
      float iceRoughness = mix(${MATERIAL_ROUGHNESS.polishedIceMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.roughIceMax.toFixed(2)}, frostMask);
      iceRoughness = mix(iceRoughness, ${MATERIAL_ROUGHNESS.powderSnowMin.toFixed(2)}, shoreFrost * 0.85);

      // Subtle multi-frequency ice surface normal ripples (distance-faded).
      float detailFade = 1.0 - smoothstep(110.0, 440.0, camDist);
      float eps = 0.42;
      float hC = ib_fbm(vWorldPos.xz * 0.075, 2);
      float hX = ib_fbm(vWorldPos.xz * 0.075 + vec2(eps, 0.0), 2);
      float hZ = ib_fbm(vWorldPos.xz * 0.075 + vec2(0.0, eps), 2);
      vec3 N = normalize(vec3((hC - hX) * (0.10 + frostMask * 0.14) * detailFade, 1.0, (hC - hZ) * (0.10 + frostMask * 0.14) * detailFade));

      // Bounded multi-scale parallax cracks (dark internal cavity + blue subsurface edges + bright surface lines).
      float deepSharp = 0.0;
      float deepCavity = 0.0;
      float deepSss = 0.0;
      float surfSharp = 0.0;
      float surfCavity = 0.0;
      float crackFade = 1.0 - smoothstep(120.0, 420.0, camDist);

      if (uEnableCracks > 0.5 && crackFade > 0.01) {
        vec2 cUv = vWorldPos.xz * 0.068;
        vec2 pDir = viewDir.xz / max(viewDir.y + 0.42, 0.42);
        int distCap = camDist > 260.0 ? 1 : (camDist > 150.0 ? 2 : 4);
        int clampedSteps = uParallaxSteps > distCap ? distCap : (uParallaxSteps < 1 ? 1 : uParallaxSteps);
        float steps = float(clampedSteps);
        bool useBranch = uSecondaryCracks > 0.5 && camDist < 190.0;

        for (int i = 0; i < 4; i++) {
          if (i >= clampedSteps) break;
          float t = (float(i) + 0.5) / steps;
          float depthAtten = (1.0 - t) * (1.0 - t * 0.35);
          // Bounded step offset (0.20) avoids discrete slicing stripes at grazing lake angles.
          vec3 fSample = ib_iceFractureField(cUv - pDir * t * 0.20, 1.0 + t * 0.22, useBranch && i == 0);
          deepSharp += fSample.x * depthAtten;
          deepCavity += fSample.y * depthAtten;
          deepSss += fSample.z * depthAtten;
        }
        float norm = max(steps * 0.48, 0.0001);
        deepSharp = clamp(deepSharp / norm, 0.0, 1.0) * crackFade;
        deepCavity = clamp(deepCavity / norm, 0.0, 1.0) * crackFade;
        deepSss = clamp(deepSss / norm, 0.0, 1.0) * crackFade;

        vec3 surfSample = ib_iceFractureField(cUv * 1.45, 0.82, useBranch);
        surfSharp = surfSample.x * crackFade;
        surfCavity = surfSample.y * crackFade;
      }

      // Deep glacial cobalt body with dark internal cavities & blue/cyan subsurface fracture scattering.
      vec3 iceBody = mix(uDeepIceColor * 0.46, uDeepIceColor * 1.05, frostMacro * 0.65);
      // Darken deep internal crack interiors for authentic physical depth.
      iceBody = mix(iceBody, uDeepIceColor * 0.14, clamp(deepCavity * 0.88 + surfCavity * 0.35, 0.0, 0.88));
      // Add subtle blue/cyan subsurface glow along crack sidewalls.
      iceBody += uSssColor * (deepSss * 0.20 + deepSharp * 0.14) * (1.0 - shoreFrost * 0.7);
      // Hairline frosty surface fissures.
      iceBody = mix(iceBody, vec3(0.84, 0.93, 0.99), surfSharp * 0.46 * (1.0 - shoreFrost * 0.65));

      // Real planar reflection sampling with roughness-aware frosted blur.
      vec3 reflColor;
      if (uEnablePlanar > 0.5) {
        vec4 projUv = vReflUv;
        float wSafe = max(abs(projUv.w), 0.0001);
        vec2 ndcUv = projUv.xy / wSafe;
        vec2 rippleOff = N.xz * (0.009 + frostMask * 0.022);
        vec2 uv0 = clamp(ndcUv + rippleOff, vec2(0.002), vec2(0.998));

        vec3 rC = texture2D(tDiffuse, uv0).rgb;
        if (uEnableBlur > 0.5 && frostMask > 0.14) {
          float blurR = 0.0052 * frostMask;
          vec3 r1 = texture2D(tDiffuse, clamp(uv0 + vec2(blurR, 0.0), 0.002, 0.998)).rgb;
          vec3 r2 = texture2D(tDiffuse, clamp(uv0 - vec2(blurR, 0.0), 0.002, 0.998)).rgb;
          vec3 r3 = texture2D(tDiffuse, clamp(uv0 + vec2(0.0, blurR), 0.002, 0.998)).rgb;
          vec3 r4 = texture2D(tDiffuse, clamp(uv0 - vec2(0.0, blurR), 0.002, 0.998)).rgb;
          reflColor = (rC * 2.0 + r1 + r2 + r3 + r4) / 6.0;
        } else {
          reflColor = rC;
        }
        reflColor = mix(reflColor, reflColor * mix(vec3(0.90, 0.97, 1.04), color, 0.22), 0.24);
      } else {
        vec3 reflDir = reflect(-viewDir, N);
        reflColor = fallbackSkyRefl(reflDir, sunDir);
      }

      // Dielectric Schlick Fresnel (IOR 1.31 => F0 ~ 0.018) attenuated by local ice roughness.
      // Reveals dark cracked depth steeply overhead while reflecting sky & peaks crisply at grazing angles.
      float ndotv = max(dot(N, viewDir), 0.0);
      float fresnel = ib_fresnelSchlickRoughness(ndotv, uIceF0, iceRoughness);
      float reflBlend = clamp((0.10 + fresnel * 0.96) * (1.0 - frostMask * 0.42) * (1.0 - shoreFrost * 0.85), 0.06, 0.90);

      vec3 finalColor = mix(iceBody, reflColor, reflBlend);

      // Blend frosted rough snow patches & smooth snowy shoreline border.
      vec3 frostSnow = mix(vec3(0.68, 0.77, 0.88), vec3(0.89, 0.94, 0.98), frostFine);
      vec3 frostLit = frostSnow * (0.48 + 0.52 * max(dot(N, sunDir), 0.0) * 1.08);
      finalColor = mix(finalColor, frostLit, clamp(frostMask * 0.32 + shoreFrost * 0.88, 0.0, 0.94));

      // Roughness-controlled dielectric sun specular (sharp mirror glint vs soft satin sheen).
      vec3 halfVec = normalize(sunDir + viewDir);
      float shininess = mix(260.0, 26.0, iceRoughness);
      float specGain = mix(1.15, 0.14, iceRoughness) * (1.0 - shoreFrost);
      float spec = pow(max(dot(N, halfVec), 0.0), shininess) * specGain;
      finalColor += uSunColor * spec;

      // Exponential distance fog matching atmosphere.
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
      finalColor = mix(finalColor, uFogColor, clamp(fogFactor, 0.0, 1.0));

      vec3 outColor = max(finalColor, vec3(0.0));
      if (uDirectOutput > 0.5) {
        outColor *= uExposure;
        outColor = (outColor * (2.51 * outColor + 0.03)) / (outColor * (2.43 * outColor + 0.59) + 0.14);
        outColor = pow(clamp(outColor, 0.0, 1.0), vec3(1.0 / 2.2));
      }

      gl_FragColor = vec4(outColor, 1.0);
    }
  `,
};

/**
 * Real planar-reflected frozen lake system using Three.js Reflector with an
 * oblique clip plane, multi-scale branching Voronoi parallax cracks, roughness-aware
 * Schlick Fresnel blending, and performance-aware update throttling + distance culling.
 */
export class FrozenLakeSystem implements Disposable {
  public readonly group = new THREE.Group();
  private reflector: Reflector | null = null;
  private lakeGeometry: THREE.BufferGeometry;
  private currentTexWidth = 0;
  private currentTexHeight = 0;
  private updateIntervalFrames = 2;
  private maxDistance = 560;
  private frameCounter = 0;
  private reflectionRenders = 0;
  private planarEnabled = false;
  private activePreset: AtmospherePreset;
  private activeProfile: GraphicsProfile;
  private activeSunDir = new THREE.Vector3(-0.5, 0.2, -0.8);
  private forceNextUpdate = true;
  private framesSinceRender = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMat = new THREE.Matrix4();
  private readonly lakeSphere: THREE.Sphere;
  private readonly lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly lastCamDir = new THREE.Vector3(0, 0, 1);
  private readonly currCamDir = new THREE.Vector3();
  private readonly onBeforeReflect?: () => void;
  private readonly onAfterReflect?: () => void;

  constructor(
    terrain: AlpineTerrain,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    hooks?: { onBeforeReflect?: () => void; onAfterReflect?: () => void },
  ) {
    this.group.name = 'FrozenLakeSystem';
    this.activePreset = preset;
    this.activeProfile = profile;
    this.activeSunDir.copy(sunDirection).normalize();
    this.onBeforeReflect = hooks?.onBeforeReflect;
    this.onAfterReflect = hooks?.onAfterReflect;

    this.lakeGeometry = this.buildLakeGeometry(terrain);
    this.lakeSphere = new THREE.Sphere(
      new THREE.Vector3(
        ALPINE_WORLD_CONFIG.lakeCenterX,
        ALPINE_WORLD_CONFIG.lakeLevel + 0.04,
        ALPINE_WORLD_CONFIG.lakeCenterZ,
      ),
      Math.max(ALPINE_WORLD_CONFIG.lakeRadiusX, ALPINE_WORLD_CONFIG.lakeRadiusZ) * 1.32,
    );
    this.rebuildReflector(profile);
  }

  public getStatus(): FrozenLakeStatus {
    const variant = resolveMaterialShaderVariant(this.activeProfile);
    return {
      planarActive: this.planarEnabled,
      textureWidth: this.planarEnabled ? this.currentTexWidth : 0,
      textureHeight: this.planarEnabled ? this.currentTexHeight : 0,
      updateIntervalFrames: this.updateIntervalFrames,
      maxDistance: this.maxDistance,
      reflectionRenders: this.reflectionRenders,
      parallaxSteps: variant.crackParallaxSteps,
      secondaryCracks: variant.enableSecondaryBranchCracks,
      fallbackReason: this.planarEnabled
        ? null
        : 'Planar lake reflections disabled by LOW quality profile; using analytical Fresnel ice shader.',
    };
  }

  public applyAtmosphere(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    this.activePreset = preset;
    this.activeSunDir.copy(sunDirection).normalize();
    this.forceNextUpdate = true;
    this.syncUniforms();
  }

  public applyProfile(profile: GraphicsProfile): void {
    const prevPlanar = this.planarEnabled;
    const prevWidth = this.currentTexWidth;
    const nextSize = this.computeReflectionResolution(profile);
    this.activeProfile = profile;
    this.forceNextUpdate = true;

    if (
      prevPlanar !== profile.reflections.planarEnabled ||
      (profile.reflections.planarEnabled && nextSize !== prevWidth)
    ) {
      this.rebuildReflector(profile);
    } else {
      this.updateIntervalFrames = Math.max(1, profile.reflections.updateIntervalFrames);
      this.maxDistance = profile.reflections.maxDistance;
      this.syncUniforms();
    }
  }

  public setOutputMode(directOutput: boolean, exposure: number): void {
    if (!this.reflector) return;
    const uniforms = (this.reflector.material as THREE.ShaderMaterial).uniforms;
    if (uniforms['uDirectOutput']) uniforms['uDirectOutput'].value = directOutput ? 1.0 : 0.0;
    if (uniforms['uExposure']) uniforms['uExposure'].value = exposure;
  }

  public dispose(): void {
    this.destroyReflector();
    this.lakeGeometry.dispose();
  }

  private computeReflectionResolution(profile: GraphicsProfile): number {
    if (!profile.reflections.planarEnabled) return 64;
    const raw = Math.round(1024 * profile.reflections.resolutionScale);
    return Math.max(256, Math.min(1024, raw));
  }

  private rebuildReflector(profile: GraphicsProfile): void {
    this.destroyReflector();

    this.planarEnabled = profile.reflections.planarEnabled;
    this.updateIntervalFrames = Math.max(1, profile.reflections.updateIntervalFrames);
    this.maxDistance = profile.reflections.maxDistance;
    const res = this.computeReflectionResolution(profile);
    this.currentTexWidth = res;
    this.currentTexHeight = res;
    this.frameCounter = 0;

    const reflector = new Reflector(this.lakeGeometry, {
      clipBias: 0.004,
      textureWidth: res,
      textureHeight: res,
      color: 0x7eb8de,
      multisample: 0,
      shader: FrozenLakeReflectorShader,
    });
    reflector.name = 'FrozenLakePlanarReflector';
    reflector.position.set(
      ALPINE_WORLD_CONFIG.lakeCenterX,
      ALPINE_WORLD_CONFIG.lakeLevel + 0.04,
      ALPINE_WORLD_CONFIG.lakeCenterZ,
    );
    reflector.rotation.x = -Math.PI / 2;

    const origOnBeforeRender = reflector.onBeforeRender;
    const lakeCenter = reflector.position;

    reflector.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
      if (!this.planarEnabled) return;

      // Skip when the lake mirror is completely outside the camera frustum.
      if (this.reflectionRenders > 0) {
        this.projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.projScreenMat);
        if (!this.frustum.intersectsSphere(this.lakeSphere)) return;
      }

      const dist = camera.position.distanceTo(lakeCenter);
      if (dist > this.maxDistance && this.reflectionRenders > 0) return;

      // Distance-adaptive cadence: crisp near shoreline, lower overhead across the valley.
      const effectiveInterval =
        dist > 280 ? this.updateIntervalFrames * 3 : dist > 140 ? this.updateIntervalFrames * 2 : this.updateIntervalFrames;
      this.frameCounter++;
      this.framesSinceRender++;

      if (!this.forceNextUpdate && this.reflectionRenders > 0) {
        if (this.frameCounter % effectiveInterval !== 0) return;

        // Skip redundant re-renders when camera is nearly stationary (refresh every 12 frames for live sky/weather).
        camera.getWorldDirection(this.currCamDir);
        const movedSq = camera.position.distanceToSquared(this.lastCamPos);
        const dirDot = this.currCamDir.dot(this.lastCamDir);
        if (movedSq < 0.025 && dirDot > 0.99985 && this.framesSinceRender < 12) return;
      }

      const prevAutoUpdate = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      this.onBeforeReflect?.();
      try {
        origOnBeforeRender.call(reflector, renderer, scene, camera, geometry, material, group);
        this.reflectionRenders++;
        this.framesSinceRender = 0;
        this.forceNextUpdate = false;
        this.lastCamPos.copy(camera.position);
        camera.getWorldDirection(this.lastCamDir);
      } finally {
        this.onAfterReflect?.();
        renderer.shadowMap.autoUpdate = prevAutoUpdate;
      }
    };

    this.reflector = reflector;
    this.group.add(reflector);
    this.syncUniforms();
  }

  private destroyReflector(): void {
    if (!this.reflector) return;
    this.group.remove(this.reflector);
    this.reflector.dispose();
    this.reflector = null;
  }

  private syncUniforms(): void {
    if (!this.reflector) return;
    const mat = this.reflector.material as THREE.ShaderMaterial;
    const u = mat.uniforms;
    const p = this.activePreset;
    const prof = this.activeProfile;
    const variant = resolveMaterialShaderVariant(prof);

    (u['uSunDirection']?.value as THREE.Vector3 | undefined)?.copy(this.activeSunDir);
    (u['uSunColor']?.value as THREE.Color | undefined)?.set(p.sunColor);
    (u['uSkyColor']?.value as THREE.Color | undefined)?.set(p.skyMidColor);
    (u['uHorizonColor']?.value as THREE.Color | undefined)?.set(p.skyHorizonColor);
    (u['uSssColor']?.value as THREE.Color | undefined)?.set(p.sssColor);
    (u['uDeepIceColor']?.value as THREE.Color | undefined)?.set(p.iceTint).multiplyScalar(0.42);
    (u['uFogColor']?.value as THREE.Color | undefined)?.set(p.fogColor);
    if (u['uFogDensity']) u['uFogDensity'].value = p.fogDensity * prof.fogDensityScale;
    if (u['uParallaxSteps']) u['uParallaxSteps'].value = variant.crackParallaxSteps;
    if (u['uSecondaryCracks']) u['uSecondaryCracks'].value = variant.enableSecondaryBranchCracks ? 1.0 : 0.0;
    if (u['uEnablePlanar']) u['uEnablePlanar'].value = prof.reflections.planarEnabled ? 1.0 : 0.0;
    if (u['uEnableCracks']) u['uEnableCracks'].value = variant.crackParallaxSteps > 0 ? 1.0 : 0.0;
    if (u['uEnableBlur']) u['uEnableBlur'].value = variant.enableRoughnessBlur ? 1.0 : 0.0;
  }

  private buildLakeGeometry(terrain: AlpineTerrain): THREE.BufferGeometry {
    const cfg = ALPINE_WORLD_CONFIG;
    const geo = new THREE.PlaneGeometry(cfg.lakeRadiusX * 2.5, cfg.lakeRadiusZ * 2.5, 48, 36);
    const pos = geo.attributes['position'];
    if (!pos) throw new Error('Lake geometry missing position attribute.');

    const edgeDists = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = cfg.lakeCenterX + pos.getX(i);
      const wz = cfg.lakeCenterZ - pos.getY(i);
      edgeDists[i] = terrain.sampleLakeNormalizedDistance(wx, wz);
    }
    geo.setAttribute('aEdgeDist', new THREE.BufferAttribute(edgeDists, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}
