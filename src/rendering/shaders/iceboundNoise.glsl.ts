/**
 * Shared GLSL noise, domain-warp, multi-scale sastrugi, branching Voronoi crack,
 * and physically based Fresnel helper snippets used across M3 materials.
 *
 * All helper names use the `ib_` prefix to avoid collisions with Three.js
 * built-in ShaderChunk identifiers (e.g. `luminance` in Three.js r188).
 */

export const GLSL_NOISE_CORE = /* glsl */ `
float ib_hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 ib_hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float ib_noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(ib_hash21(i), ib_hash21(i + vec2(1.0, 0.0)), u.x),
    mix(ib_hash21(i + vec2(0.0, 1.0)), ib_hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float ib_fbm(vec2 p, int octs) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    if (i >= octs) break;
    value += amp * ib_noise2(p);
    p = rot * p * 2.05 + vec2(7.3, 4.1);
    amp *= 0.5;
  }
  return value;
}

float ib_ridged(vec2 p, int octs) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.78, 0.62, -0.62, 0.78);
  for (int i = 0; i < 4; i++) {
    if (i >= octs) break;
    float r = 1.0 - abs(ib_noise2(p) * 2.0 - 1.0);
    value += amp * r * r;
    p = rot * p * 2.16 + vec2(11.7, -5.2);
    amp *= 0.5;
  }
  return value;
}

vec2 ib_domainWarp(vec2 p, float strength) {
  float wx = ib_noise2(p + vec2(2.3, 1.7)) - 0.5;
  float wz = ib_noise2(p + vec2(-4.1, 6.2)) - 0.5;
  return p + vec2(wx, wz) * strength;
}

/**
 * Dielectric Schlick Fresnel with roughness attenuation so frosted ice never
 * exhibits metallic grazing blowout.
 */
float ib_fresnelSchlickRoughness(float cosTheta, float f0, float roughness) {
  float t = clamp(1.0 - cosTheta, 0.0, 1.0);
  float f = pow(t, 5.0);
  float fMax = max(f0, 1.0 - roughness);
  return f0 + (fMax - f0) * f;
}
`;

export const GLSL_VORONOI_CRACKS = /* glsl */ `
/**
 * Evaluates cellular Voronoi edge distance for sharp angular ice fractures.
 * Returns vec2(edgeDistance, cellHash).
 */
vec2 ib_voronoiEdge(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = ib_hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = o.x;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  float edge = max(0.0, sqrt(max(d2, 0.0)) - sqrt(max(d1, 0.0)));
  return vec2(edge, id);
}
`;
