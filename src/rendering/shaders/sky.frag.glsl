precision highp float;

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uZenithColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uHorizonGlowColor;
uniform vec3 uGroundBounceColor;
uniform vec3 uCloudTint;
uniform float uCloudOpacity;
uniform float uTime;
uniform float uDirectOutput;
uniform float uExposure;

varying vec3 vWorldDirection;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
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

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    value += amp * noise2D(p);
    p = rot * p * 2.05 + vec2(11.3, 4.7);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec3 dir = normalize(vWorldDirection);
  vec3 sunDir = normalize(uSunDirection);
  float elev = clamp(dir.y, -1.0, 1.0);

  // Upper sky gradient with alpine scattering curve.
  float hMid = smoothstep(-0.02, 0.24, elev);
  float hZenith = smoothstep(0.16, 0.82, elev);
  vec3 sky = mix(uHorizonColor, uMidColor, hMid);
  sky = mix(sky, uZenithColor, hZenith);

  // Warm Mie scatter band hugging the horizon toward the sun azimuth.
  float sunDot = max(dot(dir, sunDir), 0.0);
  float horizonBand = exp(-abs(elev) * 8.0);
  float azimuthGlow = pow(sunDot, 3.0);
  sky += uHorizonGlowColor * horizonBand * (0.28 + 0.55 * azimuthGlow);

  // Wide atmospheric solar aureole.
  float mieHalo = pow(sunDot, 16.0) * 0.45 + pow(sunDot, 96.0) * 0.85;
  sky += uSunColor * mieHalo * smoothstep(-0.08, 0.04, elev);

  // Crisp HDR sun disc (values > 1.0 drive subtle bloom).
  float sunDisc = smoothstep(0.9986, 0.9994, sunDot) * smoothstep(-0.03, 0.02, elev);
  sky += uSunColor * sunDisc * 4.2;

  // High-altitude wispy cirrus streaks.
  if (elev > 0.025 && uCloudOpacity > 0.001) {
    vec2 cloudUv = dir.xz / (elev + 0.14);
    cloudUv = cloudUv * vec2(0.85, 1.55) + vec2(uTime * 0.0035, -uTime * 0.0012);
    float c1 = fbm(cloudUv * 1.15);
    float c2 = fbm(cloudUv * 2.4 - vec2(2.3, 1.7));
    float cirrus = smoothstep(0.47, 0.82, c1 * 0.72 + c2 * 0.36);
    float cloudMask = cirrus * smoothstep(0.025, 0.18, elev) * (1.0 - smoothstep(0.65, 0.98, elev));
    vec3 litCloud = mix(uCloudTint * 0.78, uSunColor * 1.35, pow(sunDot, 4.0) * 0.75 + 0.15);
    sky = mix(sky, litCloud, cloudMask * uCloudOpacity);
  }

  // Lower hemisphere ground bounce for accurate PMREM environment baking.
  if (elev < 0.0) {
    float groundBlend = smoothstep(0.0, -0.35, elev);
    sky = mix(uHorizonColor * 0.75, uGroundBounceColor, groundBlend);
  }

  vec3 outColor = max(sky, vec3(0.0));
  if (uDirectOutput > 0.5) {
    outColor *= uExposure;
    outColor = (outColor * (2.51 * outColor + 0.03)) / (outColor * (2.43 * outColor + 0.59) + 0.14);
    outColor = pow(clamp(outColor, 0.0, 1.0), vec3(1.0 / 2.2));
  }
  gl_FragColor = vec4(outColor, 1.0);
}
