/**
 * Deterministic seeded 2D value noise and FBM utilities used identically across
 * terrain generation and automated tests.
 */

export function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

export interface FbmOptions {
  octaves: number;
  lacunarity?: number;
  gain?: number;
  seed: number;
}

export function fbm2D(x: number, z: number, options: FbmOptions): number {
  const lacunarity = options.lacunarity ?? 2.02;
  const gain = options.gain ?? 0.5;

  let amplitude = 0.5;
  let frequency = 1.0;
  let sum = 0.0;
  let normalization = 0.0;

  for (let i = 0; i < options.octaves; i++) {
    sum += valueNoise2D(x * frequency, z * frequency, options.seed + i * 97) * amplitude;
    normalization += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }

  return normalization > 0 ? sum / normalization : 0;
}

export function ridgedFbm2D(x: number, z: number, options: FbmOptions): number {
  const lacunarity = options.lacunarity ?? 2.08;
  const gain = options.gain ?? 0.52;

  let amplitude = 0.5;
  let frequency = 1.0;
  let sum = 0.0;
  let normalization = 0.0;

  for (let i = 0; i < options.octaves; i++) {
    const n = valueNoise2D(x * frequency, z * frequency, options.seed + i * 131);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amplitude;
    normalization += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }

  return normalization > 0 ? sum / normalization : 0;
}
