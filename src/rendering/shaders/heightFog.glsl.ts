/**
 * Analytical closed-form height-dependent exponential fog with Mie directional
 * sunlight scattering (used inside terrain & frozen lake shaders).
 *
 * Technical honesty: This is an exact vertical optical-depth integral under
 * exponential height density decay + Henyey-Greenstein-inspired forward sun
 * scattering. It is NOT voxel ray-marched participating media.
 */
export const GLSL_HEIGHT_FOG = /* glsl */ `
float ib_heightFogAmount(
  vec3 camPos,
  vec3 worldPos,
  float baseDensity,
  float falloff,
  float baseHeight
) {
  vec3 ray = worldPos - camPos;
  float dist = length(ray);
  float safeFalloff = max(falloff, 0.0005);
  float dy = ray.y;
  float camH = camPos.y - baseHeight;
  float optical;
  if (abs(dy) < 0.01) {
    optical = baseDensity * exp(-clamp(camH, -40.0, 240.0) * safeFalloff) * dist;
  } else {
    float expCam = exp(-clamp(camH, -40.0, 240.0) * safeFalloff);
    float expEnd = exp(-clamp(camH + dy, -40.0, 240.0) * safeFalloff);
    optical = baseDensity * (dist / (safeFalloff * dy)) * (expCam - expEnd);
  }
  return clamp(1.0 - exp(-max(optical, 0.0)), 0.0, 1.0);
}

vec3 ib_heightFogColor(
  vec3 viewDirToPixel,
  vec3 sunDir,
  vec3 baseFogColor,
  vec3 sunScatterColor,
  float scatterStrength
) {
  float cosAngle = clamp(dot(normalize(viewDirToPixel), normalize(sunDir)), 0.0, 1.0);
  float mie = pow(cosAngle, 6.0) * 0.65 + pow(cosAngle, 24.0) * 0.55;
  return mix(baseFogColor, sunScatterColor, clamp(mie * scatterStrength, 0.0, 0.72));
}
`;
