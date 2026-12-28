import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import {
  MATERIAL_ROUGHNESS,
  resolveMaterialShaderVariant,
} from '@/materials/materialQuality';
import { GLSL_HEIGHT_FOG } from '@/rendering/shaders/heightFog.glsl';
import { GLSL_NOISE_CORE } from '@/rendering/shaders/iceboundNoise.glsl';

export interface AlpineTerrainUniforms {
  uSunDirection: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uIceTint: THREE.IUniform<THREE.Color>;
  uSssColor: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogScatterColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uFogBaseY: THREE.IUniform<number>;
  uFogFalloff: THREE.IUniform<number>;
  uHeightFogEnabled: THREE.IUniform<number>;
  uAoStrength: THREE.IUniform<number>;
  uDetailOctaves: THREE.IUniform<number>;
  uNormalLayers: THREE.IUniform<number>;
  uDetailFadeStart: THREE.IUniform<number>;
  uDetailFadeEnd: THREE.IUniform<number>;
  uEnableSparkle: THREE.IUniform<number>;
  uEnableSSS: THREE.IUniform<number>;
  uIceF0: THREE.IUniform<number>;
}

/**
 * M3-upgraded alpine terrain material built on MeshStandardMaterial and chained
 * cleanly onto Three.js CSM's `onBeforeCompile` hook for full cascaded shadows,
 * PMREM IBL, and exponential atmospheric fog.
 *
 * Improvements over M2:
 * - Domain-warped multi-scale procedural snow eliminating visible repetition
 * - 3-frequency directional normal mapping (large wind ridges + medium deformation + fine grain)
 * - Physically calibrated roughness anchors (matte powder snow vs compacted snow vs rough shore ice vs granite)
 * - Organic noise-broken snow-to-granite strata transitions and crevice snow shelves
 * - Dielectric Schlick Fresnel attenuation (no plastic/metallic snow glare)
 * - Distance-faded micro-detail & profile-scaled shader variants (LOW/MEDIUM/HIGH/ULTRA)
 */
export class AlpineTerrainMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  public readonly customUniforms: AlpineTerrainUniforms;

  constructor(
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    registerCsmMaterial?: (mat: THREE.MeshStandardMaterial) => void,
    cacheKeySuffix = 'inner',
  ) {
    const variant = resolveMaterialShaderVariant(profile);

    this.material = new THREE.MeshStandardMaterial({
      name: `IceboundAlpineTerrain_${cacheKeySuffix}`,
      color: '#ffffff',
      roughness: 0.85,
      metalness: 0.0,
      vertexColors: true,
    });

    this.customUniforms = {
      uSunDirection: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new THREE.Color(preset.sunColor) },
      uIceTint: { value: new THREE.Color(preset.iceTint) },
      uSssColor: { value: new THREE.Color(preset.sssColor) },
      uFogColor: { value: new THREE.Color(preset.fogColor) },
      uFogScatterColor: { value: new THREE.Color(preset.sunScatterColor) },
      uFogDensity: { value: preset.fogDensity * profile.fogDensityScale },
      uFogBaseY: { value: preset.heightFogBaseY },
      uFogFalloff: { value: preset.heightFogFalloff },
      uHeightFogEnabled: { value: profile.atmosphere.heightFogEnabled ? 1.0 : 0.0 },
      uAoStrength: { value: profile.atmosphere.aoStrength },
      uDetailOctaves: { value: variant.noiseOctaves },
      uNormalLayers: { value: variant.normalFrequencyLayers },
      uDetailFadeStart: { value: variant.detailFadeStart },
      uDetailFadeEnd: { value: variant.detailFadeEnd },
      uEnableSparkle: { value: variant.enableSparkle ? 1 : 0 },
      uEnableSSS: { value: variant.enableGlacierSss ? 1 : 0 },
      uIceF0: { value: MATERIAL_ROUGHNESS.iceDielectricF0 },
    };

    if (registerCsmMaterial) {
      registerCsmMaterial(this.material);
    }

    this.injectProceduralSnowShader(`${cacheKeySuffix}-${variant.tier}`);
  }

  public applyAtmosphere(
    preset: AtmospherePreset,
    sunDirection: THREE.Vector3,
    profile?: GraphicsProfile,
  ): void {
    this.customUniforms.uSunDirection.value.copy(sunDirection).normalize();
    this.customUniforms.uSunColor.value.set(preset.sunColor);
    this.customUniforms.uIceTint.value.set(preset.iceTint);
    this.customUniforms.uSssColor.value.set(preset.sssColor);
    this.customUniforms.uFogColor.value.set(preset.fogColor);
    this.customUniforms.uFogScatterColor.value.set(preset.sunScatterColor);
    this.customUniforms.uFogBaseY.value = preset.heightFogBaseY;
    this.customUniforms.uFogFalloff.value = preset.heightFogFalloff;
    if (profile) {
      this.customUniforms.uFogDensity.value = preset.fogDensity * profile.fogDensityScale;
    }
  }

  public applyProfile(profile: GraphicsProfile, preset?: AtmospherePreset): void {
    const variant = resolveMaterialShaderVariant(profile);
    this.customUniforms.uDetailOctaves.value = variant.noiseOctaves;
    this.customUniforms.uNormalLayers.value = variant.normalFrequencyLayers;
    this.customUniforms.uDetailFadeStart.value = variant.detailFadeStart;
    this.customUniforms.uDetailFadeEnd.value = variant.detailFadeEnd;
    this.customUniforms.uEnableSparkle.value = variant.enableSparkle ? 1 : 0;
    this.customUniforms.uEnableSSS.value = variant.enableGlacierSss ? 1 : 0;
    this.customUniforms.uHeightFogEnabled.value = profile.atmosphere.heightFogEnabled ? 1.0 : 0.0;
    this.customUniforms.uAoStrength.value = profile.atmosphere.aoStrength;
    if (preset) {
      this.customUniforms.uFogDensity.value = preset.fogDensity * profile.fogDensityScale;
    }
  }

  public dispose(): void {
    this.material.dispose();
  }

  private injectProceduralSnowShader(cacheKeySuffix: string): void {
    const prevCompile = this.material.onBeforeCompile;
    const uniforms = this.customUniforms;

    this.material.customProgramCacheKey = () => `icebound-alpine-terrain-v4-${cacheKeySuffix}`;
    this.material.onBeforeCompile = (shader, renderer) => {
      prevCompile?.call(this.material, shader, renderer);

      shader.uniforms['uSunDirection'] = uniforms.uSunDirection;
      shader.uniforms['uSunColor'] = uniforms.uSunColor;
      shader.uniforms['uIceTint'] = uniforms.uIceTint;
      shader.uniforms['uSssColor'] = uniforms.uSssColor;
      shader.uniforms['uFogColor'] = uniforms.uFogColor;
      shader.uniforms['uFogScatterColor'] = uniforms.uFogScatterColor;
      shader.uniforms['uFogDensity'] = uniforms.uFogDensity;
      shader.uniforms['uFogBaseY'] = uniforms.uFogBaseY;
      shader.uniforms['uFogFalloff'] = uniforms.uFogFalloff;
      shader.uniforms['uHeightFogEnabled'] = uniforms.uHeightFogEnabled;
      shader.uniforms['uAoStrength'] = uniforms.uAoStrength;
      shader.uniforms['uDetailOctaves'] = uniforms.uDetailOctaves;
      shader.uniforms['uNormalLayers'] = uniforms.uNormalLayers;
      shader.uniforms['uDetailFadeStart'] = uniforms.uDetailFadeStart;
      shader.uniforms['uDetailFadeEnd'] = uniforms.uDetailFadeEnd;
      shader.uniforms['uEnableSparkle'] = uniforms.uEnableSparkle;
      shader.uniforms['uEnableSSS'] = uniforms.uEnableSSS;
      shader.uniforms['uIceF0'] = uniforms.uIceF0;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vAlpWorldPos;
          varying vec3 vAlpWorldNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vAlpWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vAlpWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDirection;
          uniform vec3 uSunColor;
          uniform vec3 uIceTint;
          uniform vec3 uSssColor;
          uniform vec3 uFogColor;
          uniform vec3 uFogScatterColor;
          uniform float uFogDensity;
          uniform float uFogBaseY;
          uniform float uFogFalloff;
          uniform float uHeightFogEnabled;
          uniform float uAoStrength;
          uniform int uDetailOctaves;
          uniform int uNormalLayers;
          uniform float uDetailFadeStart;
          uniform float uDetailFadeEnd;
          uniform float uEnableSparkle;
          uniform float uEnableSSS;
          uniform float uIceF0;
          varying vec3 vAlpWorldPos;
          varying vec3 vAlpWorldNormal;
          ${GLSL_NOISE_CORE}
          ${GLSL_HEIGHT_FOG}

          // Frequency 1: Large-scale wind-carved directional sastrugi ridges (2-octave fbm, zero redundant warp).
          float ib_sastrugiMacro(vec2 xz) {
            vec2 windUv = vec2(xz.x * 0.048 + xz.y * 0.022, xz.y * 0.135 - xz.x * 0.042);
            float ridge = sin(windUv.y * 1.85 + ib_fbm(windUv * 0.45, 2) * 3.6) * 0.5 + 0.5;
            // Asymmetric sharp windward / gentle leeward snow drift crest.
            return pow(clamp(ridge, 0.0, 1.0), 1.35);
          }

          // Frequency 2: Lightweight medium-scale snow deformation (domain-matched with alpMedium for unbiased normal diffs).
          float ib_snowDeformMed(vec2 medUv) {
            return ib_fbm(medUv, 2);
          }

          // Frequency 3: Fine micro-grain crystalline snow surface height.
          float ib_snowGrainFine(vec2 xz) {
            return ib_noise2(xz * 1.45) * 0.65 + ib_noise2(xz * 3.3 + vec2(4.2, -1.9)) * 0.35;
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `// M3 multi-scale alpine material separation (powder snow, compacted drifts, granite cliffs, shore ice)
          vec3 alpN = normalize(vAlpWorldNormal);
          float alpSlope = 1.0 - clamp(alpN.y, 0.0, 1.0);
          float alpElev = vAlpWorldPos.y;
          float alpLakeMask = vColor.r;
          float alpTrackMask = vColor.g;

          vec2 alpWarpMacro = ib_domainWarp(vAlpWorldPos.xz * 0.011, 0.85);
          float alpMacro = ib_fbm(alpWarpMacro, 3);
          vec2 alpMedUv = vAlpWorldPos.xz * 0.052 + vec2(alpMacro * 0.7, -alpMacro * 0.5);
          float alpMedium = ib_snowDeformMed(alpMedUv);
          float alpGrain = ib_noise2(vAlpWorldPos.xz * 1.6);

          // Wind-direction snow drift modulation across terrain.
          float alpSastrugiVal = ib_sastrugiMacro(vAlpWorldPos.xz);

          // Steep cliff rock exposure broken up by domain-warped slope noise and strata bands.
          float rockStrata = ib_ridged(vec2(vAlpWorldPos.x * 0.032 + vAlpWorldPos.z * 0.019, alpElev * 0.11), 3);
          float rockEdgeNoise = (alpMacro - 0.5) * 0.19 + (alpMedium - 0.5) * 0.08;
          float rockMaskInput = alpSlope + rockEdgeNoise;
          float rockWeight = smoothstep(0.23, 0.43, rockMaskInput) * (1.0 - alpTrackMask * 0.9);

          // Frozen shoreline & wind-scoured glacial patches (never on steep granite faces).
          float shoreIcePatch = smoothstep(0.17, 0.29, alpSlope) * smoothstep(0.60, 0.80, alpMacro) * 0.34;
          float iceWeight = clamp(alpLakeMask * 0.92 + shoreIcePatch, 0.0, 1.0) * (1.0 - rockWeight * 0.78);
          float snowWeight = clamp(1.0 - rockWeight - iceWeight * 0.82, 0.0, 1.0);

          // Subtle natural snow tint variation: cool blue-grey troughs, warm crisp sunlit powder crests.
          vec3 powderLow = vec3(0.74, 0.82, 0.92);
          vec3 powderHigh = vec3(0.95, 0.965, 0.99);
          vec3 powderSnow = mix(powderLow, powderHigh, clamp(alpMedium * 0.6 + alpSastrugiVal * 0.32 + alpGrain * 0.08, 0.0, 1.0));

          // Compacted snow along racing corridor shoulders & wind-scoured crests.
          float compactedMask = clamp(alpTrackMask * 0.72 + smoothstep(0.55, 0.85, alpSastrugiVal) * 0.28 + (1.0 - alpMacro) * 0.16, 0.0, 1.0);
          vec3 compactedSnow = vec3(0.63, 0.72, 0.83);
          vec3 snowColor = mix(powderSnow, compactedSnow, compactedMask);

          // Stratified alpine granite cliffs with frost & snow resting on flatter crevices.
          vec3 graniteDark = vec3(0.115, 0.14, 0.18);
          vec3 graniteLight = vec3(0.28, 0.315, 0.37);
          vec3 rockColor = mix(graniteDark, graniteLight, clamp(rockStrata * 0.82 + alpGrain * 0.18, 0.0, 1.0));
          float ledgeSnow = smoothstep(0.64, 0.82, alpN.y + (alpMedium - 0.5) * 0.24) * smoothstep(14.0, 82.0, alpElev);
          rockColor = mix(rockColor, powderHigh * 0.90, ledgeSnow * 0.62);

          // Shore ice transitions organically from deep blue-slate into frosted snow.
          vec3 shoreIceColor = mix(uIceTint * 0.44, vec3(0.73, 0.86, 0.95), clamp(alpMedium * 0.65 + (1.0 - alpLakeMask) * 0.3, 0.0, 1.0));

          float wSum = max(snowWeight + rockWeight + iceWeight, 0.0001);
          diffuseColor.rgb = (snowColor * snowWeight + rockColor * rockWeight + shoreIceColor * iceWeight) / wSum;

          // Subtle analytical crevice/trough AO darkening snowbank pockets & steep rock gullies.
          if (uAoStrength > 0.001) {
            float troughAo = clamp(0.68 + alpSastrugiVal * 0.24 + alpMedium * 0.16 - alpSlope * 0.28, 0.42, 1.0);
            float aoMix = mix(1.0, troughAo, uAoStrength);
            // Bias slightly toward cool alpine blue inside occluded hollows.
            diffuseColor.rgb *= mix(vec3(0.84, 0.90, 1.0), vec3(1.0), aoMix);
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Physically anchored perceptual roughness: matte powder, satin compacted snow, glossy rough ice, matte granite.
          float rPowder = mix(${MATERIAL_ROUGHNESS.powderSnowMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.powderSnowMax.toFixed(2)}, alpGrain * 0.4 + alpMedium * 0.6);
          float rCompacted = mix(${MATERIAL_ROUGHNESS.compactedSnowMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.compactedSnowMax.toFixed(2)}, alpMedium);
          float rSnow = mix(rPowder, rCompacted, compactedMask);
          float rRock = mix(${MATERIAL_ROUGHNESS.graniteMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.graniteMax.toFixed(2)}, 1.0 - rockStrata * 0.6 + alpGrain * 0.15);
          float rIce = mix(${MATERIAL_ROUGHNESS.roughIceMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.roughIceMax.toFixed(2)}, alpMedium);
          roughnessFactor = clamp((rSnow * snowWeight + rRock * rockWeight + rIce * iceWeight) / wSum, 0.08, 0.96);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float alpCamDist = length(cameraPosition - vAlpWorldPos);
          float alpFadeMacro = 1.0 - smoothstep(uDetailFadeStart, uDetailFadeEnd, alpCamDist);
          if (alpFadeMacro > 0.01) {
            vec3 pertWorld = vec3(0.0);
            // Layer 1: Large-scale wind-carved sastrugi ridges (reuses alpSastrugiVal center tap!).
            if (snowWeight > 0.02) {
              float e1 = 0.55;
              float mC = alpSastrugiVal;
              float mX = ib_sastrugiMacro(vAlpWorldPos.xz + vec2(e1, 0.0));
              float mZ = ib_sastrugiMacro(vAlpWorldPos.xz + vec2(0.0, e1));
              pertWorld += vec3((mC - mX) * 0.52, 0.0, (mC - mZ) * 0.52) * snowWeight * alpFadeMacro;
            }

            // Layer 2: Medium snow deformation & granite strata relief (branch-gated by material weight!).
            if (uNormalLayers >= 2) {
              float alpFadeMed = 1.0 - smoothstep(uDetailFadeStart * 0.65, uDetailFadeEnd * 0.62, alpCamDist);
              if (alpFadeMed > 0.01) {
                float e2 = 0.28;
                if (snowWeight > 0.02) {
                  float dC = alpMedium;
                  float dX = ib_snowDeformMed(alpMedUv + vec2(e2 * 0.052, 0.0));
                  float dZ = ib_snowDeformMed(alpMedUv + vec2(0.0, e2 * 0.052));
                  pertWorld += vec3((dC - dX) * 0.34, 0.0, (dC - dZ) * 0.34) * snowWeight * alpFadeMed;
                }
                if (rockWeight > 0.02) {
                  float rC = ib_ridged(vAlpWorldPos.xz * 0.085, 2);
                  float rX = ib_ridged(vAlpWorldPos.xz * 0.085 + vec2(e2, 0.0), 2);
                  float rZ = ib_ridged(vAlpWorldPos.xz * 0.085 + vec2(0.0, e2), 2);
                  pertWorld += vec3((rC - rX) * 0.88, 0.0, (rC - rZ) * 0.88) * rockWeight * alpFadeMed;
                }
              }
            }

            // Layer 3: Fine snow grain micro-normal (HIGH / ULTRA close-up, snow-only!).
            if (uNormalLayers >= 3 && snowWeight > 0.02) {
              float alpFadeFine = 1.0 - smoothstep(18.0, 95.0, alpCamDist);
              if (alpFadeFine > 0.01) {
                float e3 = 0.09;
                float gC = ib_snowGrainFine(vAlpWorldPos.xz);
                float gX = ib_snowGrainFine(vAlpWorldPos.xz + vec2(e3, 0.0));
                float gZ = ib_snowGrainFine(vAlpWorldPos.xz + vec2(0.0, e3));
                pertWorld += vec3((gC - gX) * 0.14, 0.0, (gC - gZ) * 0.14) * snowWeight * alpFadeFine;
              }
            }

            vec3 pertView = (viewMatrix * vec4(pertWorld, 0.0)).xyz;
            normal = normalize(normal + pertView);
          }`,
        )
        .replace(
          '#include <dithering_fragment>',
          `// Approximate ridge SSS glow, roughness-attenuated dielectric sheen & jittered snow micro-sparkle.
          vec3 alpViewVec = cameraPosition - vAlpWorldPos;
          float alpDistOut = length(alpViewVec);
          vec3 alpViewDir = alpViewVec / max(alpDistOut, 0.0001);
          vec3 alpSunDir = normalize(uSunDirection);
          vec3 alpNormOut = normalize(vAlpWorldNormal);
          float alpSlopeOut = 1.0 - clamp(alpNormOut.y, 0.0, 1.0);

          if (uEnableSSS > 0.5) {
            // Subtle thickness-proxy backlit cyan scatter on snow drift crests and thin alpine ridges.
            float backLit = pow(clamp(dot(alpViewDir, -alpSunDir + alpNormOut * 0.45), 0.0, 1.0), 3.6);
            float ridgeThin = smoothstep(0.12, 0.40, alpSlopeOut) * (1.0 - smoothstep(0.38, 0.62, alpSlopeOut));
            float fresnelEdge = ib_fresnelSchlickRoughness(max(dot(alpNormOut, alpViewDir), 0.0), uIceF0, 0.62);
            gl_FragColor.rgb += uSssColor * backLit * ridgeThin * (0.08 + fresnelEdge * 0.18);
          }

          if (uEnableSparkle > 0.5 && alpDistOut < 190.0 && alpSlopeOut < 0.38) {
            float fadeSp = 1.0 - smoothstep(35.0, 190.0, alpDistOut);
            vec2 spWarp = vAlpWorldPos.xz * 7.2 + vec2(ib_noise2(vAlpWorldPos.xz * 0.85) * 3.4, ib_noise2(vAlpWorldPos.xz * 1.1 + 7.1) * 3.4);
            vec2 spCell = floor(spWarp);
            vec2 spLocal = fract(spWarp) - 0.5;
            float spRand = ib_hash21(spCell);
            vec2 spJitter = vec2(ib_hash21(spCell + 13.7), ib_hash21(spCell + 29.3)) - 0.5;
            float spPin = 1.0 - smoothstep(0.05, 0.25, length(spLocal - spJitter * 0.62));
            vec3 spHalf = normalize(alpSunDir + alpViewDir);
            vec3 spDir = normalize(vec3(spRand - 0.5, 0.88, fract(spRand * 41.3) - 0.5));
            float spAlign = pow(max(dot(spDir, spHalf), 0.0), 28.0);
            float spFlatMask = 1.0 - smoothstep(0.20, 0.38, alpSlopeOut);
            float spMask = smoothstep(0.958, 0.996, spRand) * spPin * fadeSp * spFlatMask;
            gl_FragColor.rgb += uSunColor * spAlign * spMask * 2.1;
          }

          // Height-dependent atmospheric scattering overlay (deep valleys hold luminous haze while tall peaks stay crisp).
          if (uHeightFogEnabled > 0.5) {
            float hFog = ib_heightFogAmount(cameraPosition, vAlpWorldPos, uFogDensity * 0.85, uFogFalloff, uFogBaseY);
            vec3 viewToPix = vAlpWorldPos - cameraPosition;
            vec3 hFogCol = ib_heightFogColor(viewToPix, alpSunDir, uFogColor, uFogScatterColor, 0.65);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, hFogCol, hFog * 0.68);
          }
          #include <dithering_fragment>`,
        );
    };
  }
}
