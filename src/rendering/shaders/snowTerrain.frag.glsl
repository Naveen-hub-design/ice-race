precision highp float;

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundBounceColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uIceTint;
uniform vec3 uSssColor;
uniform float uLakeLevel;
uniform vec2 uLakeCenter;
uniform vec2 uLakeRadii;
uniform float uTime;

// Quality-profile driven uniforms.
uniform int uDetailOctaves;
uniform int uParallaxSteps;
uniform float uEnableSparkle;
uniform float uEnableSSS;
uniform float uEnableIceCracks;
uniform float uDirectOutput;
uniform float uExposure;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p, int octaves) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    if (i >= octaves) break;
    value += amp * noise2D(p);
    p = rot * p * 2.04 + vec2(7.1, 3.3);
    amp *= 0.5;
  }
  return value;
}

float ridged(vec2 p, int octaves) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.76, 0.65, -0.65, 0.76);
  for (int i = 0; i < 4; i++) {
    if (i >= octaves) break;
    float n = noise2D(p);
    float r = 1.0 - abs(n * 2.0 - 1.0);
    value += amp * r * r;
    p = rot * p * 2.1 + vec2(13.7, 5.2);
    amp *= 0.5;
  }
  return value;
}

// Analytical sky reflection matching the atmospheric sky dome.
vec3 sampleSkyReflection(vec3 reflDir, vec3 sunDir) {
  float elev = clamp(reflDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizonColor, uSkyColor, smoothstep(0.0, 0.55, elev));
  float sunDot = max(dot(reflDir, sunDir), 0.0);
  col += uSunColor * (pow(sunDot, 10.0) * 0.35 + pow(sunDot, 90.0) * 1.1);
  return col;
}

// Wind-carved snow sastrugi height used for finite-difference normal perturbation.
float snowRippleHeight(vec2 xz) {
  vec2 windUv = vec2(xz.x * 0.14 + xz.y * 0.05, xz.y * 0.34 - xz.x * 0.08);
  float dunes = sin(windUv.y * 2.4 + fbm(windUv * 0.45, 2) * 3.1) * 0.5 + 0.5;
  float micro = fbm(xz * 0.38, uDetailOctaves);
  return dunes * 0.65 + micro * 0.55;
}

// Parallax-mapped ice fracture pattern for exposed frozen basin zones.
float iceCrackPattern(vec2 p) {
  float c1 = abs(noise2D(p * 1.1) * 2.0 - 1.0);
  float c2 = abs(noise2D(p * 2.4 + vec2(5.1, -3.7)) * 2.0 - 1.0);
  float crackA = 1.0 - smoothstep(0.015, 0.06, c1);
  float crackB = 1.0 - smoothstep(0.012, 0.05, c2);
  return clamp(crackA * 0.85 + crackB * 0.55, 0.0, 1.0);
}

vec3 normalizeWeight(vec3 weightedSum, float totalWeight) {
  return weightedSum / max(totalWeight, 0.0001);
}

void main() {
  vec3 sunDir = normalize(uSunDirection);
  vec3 viewVec = cameraPosition - vWorldPos;
  float camDist = length(viewVec);
  vec3 viewDir = viewVec / max(camDist, 0.0001);
  vec3 baseNormal = normalize(vWorldNormal);

  // Fade fine procedural detail with distance to prevent aliasing shimmer.
  float detailFade = 1.0 - smoothstep(55.0, 210.0, camDist);

  // Finite-difference wind-ripple normal perturbation.
  float eps = 0.22;
  float hC = snowRippleHeight(vWorldPos.xz);
  float hX = snowRippleHeight(vWorldPos.xz + vec2(eps, 0.0));
  float hZ = snowRippleHeight(vWorldPos.xz + vec2(0.0, eps));
  vec3 rippleOffset = vec3((hC - hX) * 0.34, 0.0, (hC - hZ) * 0.34) * detailFade;
  vec3 snowNormal = normalize(baseNormal + rippleOffset);

  // Determine surface material weights (snow powder vs exposed glacier ice vs alpine rock).
  float slope = 1.0 - clamp(baseNormal.y, 0.0, 1.0);
  float macroNoise = fbm(vWorldPos.xz * 0.032, 3);
  float rockWeight = smoothstep(0.24, 0.42, slope + (macroNoise - 0.5) * 0.14);

  vec2 lakeDelta = (vWorldPos.xz - uLakeCenter) / uLakeRadii;
  float lakeDist = length(lakeDelta);
  float lakeMask = (1.0 - smoothstep(0.76, 1.08, lakeDist)) * (1.0 - smoothstep(uLakeLevel, uLakeLevel + 1.2, vWorldPos.y));
  float iceWeight = clamp(
    lakeMask + smoothstep(0.14, 0.26, slope) * smoothstep(0.55, 0.78, macroNoise) * 0.55,
    0.0,
    1.0
  ) * (1.0 - rockWeight * 0.65);

  float snowWeight = clamp(1.0 - rockWeight - iceWeight * 0.78, 0.0, 1.0);

  // Parallax-mapped ice cracks under clear surface ice.
  float deepCrack = 0.0;
  float surfaceCrack = 0.0;
  if (uEnableIceCracks > 0.5 && iceWeight > 0.02) {
    vec2 crackUv = vWorldPos.xz * 0.18;
    vec2 parallaxDir = viewDir.xz / max(viewDir.y + 0.35, 0.35);
    float steps = float(max(1, uParallaxSteps));
    float accum = 0.0;
    for (int i = 0; i < 12; i++) {
      if (i >= uParallaxSteps) break;
      float t = float(i) / steps;
      float layerCrack = iceCrackPattern(crackUv - parallaxDir * t * 0.45);
      accum += layerCrack * (1.0 - t * 0.65);
    }
    deepCrack = clamp(accum / (steps * 0.45), 0.0, 1.0);
    surfaceCrack = iceCrackPattern(crackUv * 1.65);
  }

  // Blend material normals & roughness.
  vec3 rockBump = vec3(
    (ridged(vWorldPos.xz * 0.25 + vec2(eps, 0.0), 3) - ridged(vWorldPos.xz * 0.25, 3)) * -0.5,
    0.0,
    (ridged(vWorldPos.xz * 0.25 + vec2(0.0, eps), 3) - ridged(vWorldPos.xz * 0.25, 3)) * -0.5
  ) * detailFade;
  vec3 rockNormal = normalize(baseNormal + rockBump);
  vec3 iceNormal = normalize(mix(baseNormal, snowNormal, 0.18));

  vec3 N = normalize(snowNormal * snowWeight + iceNormal * iceWeight + rockNormal * rockWeight);

  // Base albedos in linear color space.
  float snowToneVar = fbm(vWorldPos.xz * 0.08, 2);
  vec3 snowAlbedo = mix(vec3(0.76, 0.82, 0.90), vec3(0.92, 0.94, 0.97), snowToneVar);

  vec3 iceAlbedo = mix(uIceTint * 0.38, uIceTint * 0.88, clamp(0.4 + deepCrack * 0.5, 0.0, 1.0));
  iceAlbedo = mix(iceAlbedo, vec3(0.84, 0.93, 0.98), surfaceCrack * 0.62);

  float rockVar = ridged(vWorldPos.xz * 0.18, 3);
  vec3 rockAlbedo = mix(vec3(0.075, 0.088, 0.11), vec3(0.19, 0.21, 0.25), rockVar);

  vec3 albedo = normalizeWeight(snowAlbedo * snowWeight + iceAlbedo * iceWeight + rockAlbedo * rockWeight,
    snowWeight + iceWeight + rockWeight);

  float roughness = clamp(
    0.68 * snowWeight + 0.14 * iceWeight + 0.82 * rockWeight + (snowToneVar - 0.5) * 0.12,
    0.08,
    0.95
  );

  // Direct sunlight with soft wrap diffuse so snow crests read softly sculpted.
  float nDotL = dot(N, sunDir);
  float wrapDiffuse = clamp((nDotL + 0.28) / 1.28, 0.0, 1.0);
  float directDiffuse = max(nDotL, 0.0);
  float diffuseTerm = mix(directDiffuse, wrapDiffuse, snowWeight * 0.55);

  // Ambient occlusion approximation from slope, ripple troughs, and concavity.
  float ao = clamp(0.68 + hC * 0.24 + baseNormal.y * 0.16 - rockWeight * 0.18, 0.35, 1.0);

  vec3 hemiAmbient = mix(uGroundBounceColor, uSkyColor, N.y * 0.5 + 0.5) * 0.52 * ao;
  vec3 directLight = uSunColor * (uSunIntensity * 0.42) * diffuseTerm;

  vec3 color = albedo * (hemiAmbient + directLight);

  // Blinn-Phong / GGX-inspired specular highlight.
  vec3 halfVec = normalize(sunDir + viewDir);
  float nDotH = max(dot(N, halfVec), 0.0);
  float shininess = mix(190.0, 10.0, roughness * roughness);
  float specNorm = mix(0.95, 0.04, roughness);
  float spec = pow(nDotH, shininess) * specNorm * max(nDotL, 0.0);
  color += uSunColor * spec * (uSunIntensity * 0.42);

  // Schlick Fresnel sky reflections (strongest on glossy exposed ice).
  float fresnelBase = mix(0.035, 0.06, iceWeight);
  float fresnel = fresnelBase + (1.0 - fresnelBase) * pow(1.0 - max(dot(N, viewDir), 0.0), 4.5);
  float reflStrength = mix(0.18, 0.85, iceWeight) * (1.0 - rockWeight * 0.85);
  vec3 reflDir = reflect(-viewDir, N);
  vec3 skyRefl = sampleSkyReflection(reflDir, sunDir);
  color = mix(color, skyRefl, clamp(fresnel * reflStrength, 0.0, 0.78));

  // Glacier subsurface scattering approximation (back-lit cyan glow through ridges/snow).
  if (uEnableSSS > 0.5) {
    float backLight = pow(clamp(dot(viewDir, -sunDir + N * 0.45), 0.0, 1.0), 3.0);
    float thinRidge = smoothstep(0.05, 0.32, slope) + iceWeight * 0.65;
    float sss = backLight * clamp(thinRidge, 0.0, 1.0) * (1.0 - rockWeight);
    color += uSssColor * sss * (0.34 + uSunIntensity * 0.07);
  }

  // Micro-crystal snow sparkle glints (jittered to avoid regular grid patterns).
  if (uEnableSparkle > 0.5 && snowWeight > 0.25 && detailFade > 0.05) {
    vec2 warped = vWorldPos.xz * 7.2 + vec2(noise2D(vWorldPos.xz * 0.9) * 3.7, noise2D(vWorldPos.xz * 1.1 + 9.2) * 3.7);
    vec2 cell = floor(warped);
    vec2 local = fract(warped) - 0.5;
    float rand = hash21(cell);
    vec2 jitter = vec2(hash21(cell + 17.3), hash21(cell + 41.9)) - 0.5;
    float distToGlint = length(local - jitter * 0.65);
    float pinpoint = 1.0 - smoothstep(0.06, 0.28, distToGlint);
    vec3 glintDir = normalize(vec3(rand - 0.5, 0.85, fract(rand * 37.1) - 0.5));
    float glintAlign = pow(max(dot(glintDir, halfVec), 0.0), 26.0);
    float glintMask = smoothstep(0.955, 0.996, rand) * pinpoint * max(nDotL, 0.0) * snowWeight * detailFade;
    color += uSunColor * glintAlign * glintMask * 3.2;
  }

  // Exponential squared atmospheric distance fog matching sky horizon.
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
  color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

  vec3 outColor = max(color, vec3(0.0));
  if (uDirectOutput > 0.5) {
    outColor *= uExposure;
    outColor = (outColor * (2.51 * outColor + 0.03)) / (outColor * (2.43 * outColor + 0.59) + 0.14);
    outColor = pow(clamp(outColor, 0.0, 1.0), vec3(1.0 / 2.2));
  }
  gl_FragColor = vec4(outColor, 1.0);
}
