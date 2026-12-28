export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Converts solar elevation and azimuth (degrees) to a normalized unit direction
 * vector pointing from origin toward the sun in Three.js Y-up right-handed space.
 */
export function sunDirectionFromAngles(
  elevationDeg: number,
  azimuthDeg: number,
): [number, number, number] {
  const el = degToRad(elevationDeg);
  const az = degToRad(azimuthDeg);
  const cosEl = Math.cos(el);
  return [
    Math.sin(az) * cosEl,
    Math.sin(el),
    Math.cos(az) * cosEl,
  ];
}
