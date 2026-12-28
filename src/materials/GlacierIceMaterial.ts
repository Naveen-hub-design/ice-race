import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import type { GraphicsProfile } from '@/config/graphicsProfiles';
import {
  MATERIAL_ROUGHNESS,
  resolveMaterialShaderVariant,
} from '@/materials/materialQuality';
import { GLSL_NOISE_CORE } from '@/rendering/shaders/iceboundNoise.glsl';

export interface GlacierIceUniforms {
  uSunDirection: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uCoreIceColor: THREE.IUniform<THREE.Color>;
  uSssColor: THREE.IUniform<THREE.Color>;
  uEnableSss: THREE.IUniform<number>;
  uIceF0: THREE.IUniform<number>;
}

/**
 * Custom PBR glacier ice material built on MeshPhysicalMaterial + onBeforeCompile.
 *
 * Implements:
 * - Beer-Lambert-inspired thickness approximation (height/taper + edge Fresnel proxy)
 *   for deep cobalt cores and bright cyan translucent tips/edges.
 *   Note: This is a real-time shader approximation, NOT ray-traced physical SSS.
 * - Variable glacial roughness (glossy blue wind-polished facets vs frosted snow pockets)
 * - Subtle top-facing frost/snow accumulation breaking up flat geometry silhouettes
 * - View-dependent dielectric Fresnel rim (IOR 1.31) without metallic blowout
 */
export class GlacierIceMaterial {
  public readonly material: THREE.MeshPhysicalMaterial;
  public readonly uniforms: GlacierIceUniforms;

  constructor(
    preset: AtmospherePreset,
    profile: GraphicsProfile,
    sunDirection: THREE.Vector3,
    name = 'IceboundGlacierIceMaterial',
  ) {
    const variant = resolveMaterialShaderVariant(profile);

    this.uniforms = {
      uSunDirection: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new THREE.Color(preset.sunColor) },
      uCoreIceColor: { value: new THREE.Color(preset.iceTint).multiplyScalar(0.58) },
      uSssColor: { value: new THREE.Color(preset.sssColor) },
      uEnableSss: { value: variant.enableGlacierSss ? 1.0 : 0.0 },
      uIceF0: { value: MATERIAL_ROUGHNESS.iceDielectricF0 },
    };

    this.material = new THREE.MeshPhysicalMaterial({
      name,
      color: new THREE.Color(preset.iceTint).lerp(new THREE.Color('#cceeff'), 0.48),
      roughness: 0.2,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
      ior: 1.31,
      reflectivity: 0.72,
      clearcoat: 0.78,
      clearcoatRoughness: 0.12,
      flatShading: true,
    });

    this.injectGlacierShader(variant.tier);
  }

  public applyAtmosphere(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    this.uniforms.uSunDirection.value.copy(sunDirection).normalize();
    this.uniforms.uSunColor.value.set(preset.sunColor);
    this.uniforms.uCoreIceColor.value.set(preset.iceTint).multiplyScalar(0.58);
    this.uniforms.uSssColor.value.set(preset.sssColor);
    this.material.color.set(preset.iceTint).lerp(new THREE.Color('#cceeff'), 0.48);
  }

  public applyProfile(profile: GraphicsProfile): void {
    const variant = resolveMaterialShaderVariant(profile);
    this.uniforms.uEnableSss.value = variant.enableGlacierSss ? 1.0 : 0.0;
  }

  public dispose(): void {
    this.material.dispose();
  }

  private injectGlacierShader(tierKey: string): void {
    const uniforms = this.uniforms;
    const prevCompile = this.material.onBeforeCompile;

    this.material.customProgramCacheKey = () => `icebound-glacier-sss-v3-${tierKey}`;
    this.material.onBeforeCompile = (shader, renderer) => {
      prevCompile?.call(this.material, shader, renderer);

      shader.uniforms['uSunDirection'] = uniforms.uSunDirection;
      shader.uniforms['uSunColor'] = uniforms.uSunColor;
      shader.uniforms['uCoreIceColor'] = uniforms.uCoreIceColor;
      shader.uniforms['uSssColor'] = uniforms.uSssColor;
      shader.uniforms['uEnableSss'] = uniforms.uEnableSss;
      shader.uniforms['uIceF0'] = uniforms.uIceF0;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vGlWorldPos;
          varying vec3 vGlWorldNormal;
          varying float vGlLocalY;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vGlLocalY = position.y;
          vec3 glObjN = objectNormal;
          vec4 glLocalPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            glLocalPos = instanceMatrix * glLocalPos;
            glObjN = mat3(instanceMatrix) * glObjN;
          #endif
          vGlWorldPos = (modelMatrix * glLocalPos).xyz;
          vGlWorldNormal = normalize(mat3(modelMatrix) * glObjN);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDirection;
          uniform vec3 uSunColor;
          uniform vec3 uCoreIceColor;
          uniform vec3 uSssColor;
          uniform float uEnableSss;
          uniform float uIceF0;
          varying vec3 vGlWorldPos;
          varying vec3 vGlWorldNormal;
          varying float vGlLocalY;
          ${GLSL_NOISE_CORE}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 glN = normalize(vGlWorldNormal);
          float glNoise = ib_fbm(vGlWorldPos.xz * 0.18 + vGlWorldPos.y * 0.14, 3);
          float glFrostBand = smoothstep(0.54, 0.82, glNoise + glN.y * 0.25);
          // Thicker darker cobalt base transitioning toward brighter icy translucent upper facets.
          float glHeightGrad = clamp(vGlLocalY * 0.85 + 0.55, 0.0, 1.0);
          vec3 glBase = mix(uCoreIceColor, diffuseColor.rgb, 0.35 + glHeightGrad * 0.55);
          // Subtle powder frost/snow resting on flat upper shelves.
          float glSnowShelf = smoothstep(0.58, 0.86, glN.y + (glNoise - 0.5) * 0.18);
          diffuseColor.rgb = mix(glBase, vec3(0.86, 0.93, 0.98), clamp(glFrostBand * 0.35 + glSnowShelf * 0.72, 0.0, 0.88));`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(${MATERIAL_ROUGHNESS.glacierMin.toFixed(2)}, ${MATERIAL_ROUGHNESS.glacierMax.toFixed(2)}, glFrostBand);
          roughnessFactor = mix(roughnessFactor, 0.78, glSnowShelf);`,
        )
        .replace(
          '#include <dithering_fragment>',
          `if (uEnableSss > 0.5) {
            vec3 glViewVec = cameraPosition - vGlWorldPos;
            float glDist = length(glViewVec);
            vec3 glV = glViewVec / max(glDist, 0.0001);
            vec3 glL = normalize(uSunDirection);
            vec3 glNf = normalize(vGlWorldNormal);
            float glDistFade = 1.0 - smoothstep(140.0, 520.0, glDist);

            // Thickness proxy: thinner near upper tapered tips and grazing edges, thicker near dark core base.
            float glThickness = mix(1.0, 0.22, clamp(vGlLocalY + 0.5, 0.0, 1.0));
            float glTransmission = exp(-glThickness * 1.45);
            vec3 glScatterDir = normalize(glL + glNf * 0.42);
            float glBackDot = pow(clamp(dot(-glV, glScatterDir), 0.0, 1.0), 2.6);
            float glFresnel = ib_fresnelSchlickRoughness(max(dot(glNf, glV), 0.0), uIceF0, 0.22);

            // Internal cyan/blue scattering glow stronger through backlit thin facets & rims.
            vec3 glSss = uSssColor * glTransmission * (0.28 + glBackDot * 0.95) * (0.45 + glFresnel * 1.15);
            glSss += mix(uSssColor, uSunColor, 0.22) * glBackDot * glFresnel * 0.55;
            gl_FragColor.rgb += glSss * glDistFade * 0.62;
          }
          #include <dithering_fragment>`,
        );
    };
  }
}
