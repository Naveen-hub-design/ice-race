import * as THREE from 'three';
import { SURFACE_SPRAY_PROFILES } from '@/config/vfxConfig';
import type { Disposable } from '@/core/Disposable';
import type { DrivingSurfaceType } from '@/physics/SurfaceClassifier';

export interface TireTrackWheelInput {
  inContact: boolean;
  contactPoint: { x: number; y: number; z: number } | null;
  contactNormal: { x: number; y: number; z: number };
  surface: DrivingSurfaceType;
  slipIntensity: number; // 0..1 (combined long slip, brake, drift)
  speedMps: number;
}

export interface TireTrackTelemetry {
  activeSegments: number;
  maxSegments: number;
  memoryBytes: number;
  enabled: boolean;
}

const TRACK_VERTEX_SHADER = /* glsl */ `
  attribute float aBirthTime;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uFadeDuration;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vUv = uv;
    vColor = aColor;
    float age = max(0.0, uTime - aBirthTime);
    float ageFade = 1.0 - smoothstep(uFadeDuration * 0.55, uFadeDuration, age);
    vFade = aAlpha * ageFade;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TRACK_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    if (vFade <= 0.004) discard;
    // Dual subtle tire lug grooves across width (vUv.x in 0..1)
    float edgeMask = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
    float groove = 0.72 + 0.28 * cos((vUv.x - 0.5) * 18.85);
    float treadBreak = 0.88 + 0.12 * sin(vUv.y * 16.0);
    float alpha = vFade * edgeMask * treadBreak;
    gl_FragColor = vec4(vColor * groove, alpha);
  }
`;

/**
 * Bounded GPU ring-buffer tire-track ribbon mesh (4 independent wheel lanes in 1 draw call).
 * Avoids allocating thousands of individual decal objects and enforces a strict VRAM cap.
 */
export class TireTrackSystem implements Disposable {
  public readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly maxSegsPerWheel: number;
  private readonly totalMaxSegs: number;
  private readonly tireWidth: number;
  private minStepMeters: number;
  private fadeDuration: number;

  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly birthTimes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly indices: Uint32Array;

  private readonly writeHead: [number, number, number, number] = [0, 0, 0, 0];
  private readonly activeCount: [number, number, number, number] = [0, 0, 0, 0];
  private readonly prevPos: Array<THREE.Vector3 | null> = [null, null, null, null];
  private readonly prevSide: THREE.Vector3[] = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(1, 0, 0),
  ];
  private readonly uvDist: [number, number, number, number] = [0, 0, 0, 0];
  private readonly memoryBytes: number;
  private enabled = true;

  private readonly scratchCurr = new THREE.Vector3();
  private readonly scratchDir = new THREE.Vector3();
  private readonly scratchNorm = new THREE.Vector3();
  private readonly scratchSide = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();

  constructor(
    maxSegsPerWheel: number,
    fadeDuration: number,
    minStepMeters: number,
    tireWidth = 0.42,
  ) {
    this.maxSegsPerWheel = Math.max(64, maxSegsPerWheel);
    this.totalMaxSegs = this.maxSegsPerWheel * 4;
    this.fadeDuration = fadeDuration;
    this.minStepMeters = minStepMeters;
    this.tireWidth = tireWidth;

    const totalVerts = this.totalMaxSegs * 4;
    this.positions = new Float32Array(totalVerts * 3);
    this.uvs = new Float32Array(totalVerts * 2);
    this.colors = new Float32Array(totalVerts * 3);
    this.birthTimes = new Float32Array(totalVerts);
    this.alphas = new Float32Array(totalVerts);
    this.indices = new Uint32Array(this.totalMaxSegs * 6);

    for (let s = 0; s < this.totalMaxSegs; s++) {
      const v = s * 4;
      const o = s * 6;
      this.indices[o] = v;
      this.indices[o + 1] = v + 1;
      this.indices[o + 2] = v + 2;
      this.indices[o + 3] = v + 1;
      this.indices[o + 4] = v + 3;
      this.indices[o + 5] = v + 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aBirthTime', new THREE.BufferAttribute(this.birthTimes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setIndex(new THREE.BufferAttribute(this.indices, 1));

    const material = new THREE.ShaderMaterial({
      name: 'IceboundTireTrackShader',
      vertexShader: TRACK_VERTEX_SHADER,
      fragmentShader: TRACK_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uFadeDuration: { value: this.fadeDuration },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'VehicleTireTracksMesh';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;

    this.memoryBytes =
      this.positions.byteLength +
      this.uvs.byteLength +
      this.colors.byteLength +
      this.birthTimes.byteLength +
      this.alphas.byteLength +
      this.indices.byteLength;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mesh.visible = enabled;
  }

  public applyBudget(fadeDuration: number, minStepMeters: number): void {
    this.fadeDuration = fadeDuration;
    this.minStepMeters = minStepMeters;
    const uFade = this.mesh.material.uniforms['uFadeDuration'];
    if (uFade) uFade.value = fadeDuration;
  }

  public update(
    elapsedSeconds: number,
    wheels: readonly [TireTrackWheelInput, TireTrackWheelInput, TireTrackWheelInput, TireTrackWheelInput],
  ): void {
    const uTime = this.mesh.material.uniforms['uTime'];
    if (uTime) uTime.value = elapsedSeconds;
    if (!this.enabled) return;

    let dirty = false;
    const halfW = this.tireWidth * 0.5;
    const lift = 0.04;

    for (let w = 0; w < 4; w++) {
      const inp = wheels[w]!;
      if (!inp.inContact || !inp.contactPoint || inp.speedMps < 0.7) {
        this.prevPos[w] = null;
        continue;
      }

      this.scratchCurr.set(inp.contactPoint.x, inp.contactPoint.y + lift, inp.contactPoint.z);
      const prev = this.prevPos[w];

      if (!prev) {
        this.prevPos[w] = this.scratchCurr.clone();
        continue;
      }

      const dist = prev.distanceTo(this.scratchCurr);
      // Break ribbon cleanly on teleports or resets rather than stretching across the world.
      if (dist > 4.2) {
        prev.copy(this.scratchCurr);
        continue;
      }
      if (dist < this.minStepMeters) continue;

      this.scratchDir.subVectors(this.scratchCurr, prev).normalize();
      this.scratchNorm.set(inp.contactNormal.x, inp.contactNormal.y, inp.contactNormal.z).normalize();
      if (this.scratchNorm.lengthSq() < 0.1) this.scratchNorm.set(0, 1, 0);
      this.scratchSide.crossVectors(this.scratchNorm, this.scratchDir).normalize();
      if (this.scratchSide.lengthSq() < 0.01) this.scratchSide.copy(this.prevSide[w]!);

      // Rear wheels leave slightly bolder tracks; front tracks appear more subtly unless slipping.
      const isRear = w >= 2;
      const surfaceProfile = SURFACE_SPRAY_PROFILES[inp.surface];
      const baseIntensity = isRear ? 1.0 : 0.62;
      const slipBoost = 1.0 + Math.min(1.0, inp.slipIntensity) * 0.85;
      const alpha = Math.min(0.82, surfaceProfile.trackOpacity * baseIntensity * slipBoost);

      this.scratchColor.set(surfaceProfile.trackColor);
      const slot = w * this.maxSegsPerWheel + this.writeHead[w]!;
      const v0 = slot * 4;
      const pSide = this.prevSide[w]!;
      const curUvDist = this.uvDist[w]!;

      // Quad corners: prevL, prevR, currL, currR
      this.writeVertex(v0, prev.x - pSide.x * halfW, prev.y - pSide.y * halfW, prev.z - pSide.z * halfW, 0, curUvDist, alpha, elapsedSeconds);
      this.writeVertex(v0 + 1, prev.x + pSide.x * halfW, prev.y + pSide.y * halfW, prev.z + pSide.z * halfW, 1, curUvDist, alpha, elapsedSeconds);
      const nextUv = curUvDist + dist;
      this.writeVertex(v0 + 2, this.scratchCurr.x - this.scratchSide.x * halfW, this.scratchCurr.y - this.scratchSide.y * halfW, this.scratchCurr.z - this.scratchSide.z * halfW, 0, nextUv, alpha, elapsedSeconds);
      this.writeVertex(v0 + 3, this.scratchCurr.x + this.scratchSide.x * halfW, this.scratchCurr.y + this.scratchSide.y * halfW, this.scratchCurr.z + this.scratchSide.z * halfW, 1, nextUv, alpha, elapsedSeconds);

      this.uvDist[w] = nextUv;
      pSide.copy(this.scratchSide);
      prev.copy(this.scratchCurr);
      this.writeHead[w] = (this.writeHead[w]! + 1) % this.maxSegsPerWheel;
      if (this.activeCount[w]! < this.maxSegsPerWheel) this.activeCount[w] = this.activeCount[w]! + 1;
      dirty = true;
    }

    if (dirty) {
      const g = this.mesh.geometry;
      (g.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes['uv'] as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes['aColor'] as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes['aBirthTime'] as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes['aAlpha'] as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public clear(): void {
    this.alphas.fill(0);
    this.birthTimes.fill(-1000);
    this.writeHead.fill(0);
    this.activeCount.fill(0);
    this.uvDist.fill(0);
    for (let i = 0; i < 4; i++) this.prevPos[i] = null;
    (this.mesh.geometry.attributes['aAlpha'] as THREE.BufferAttribute).needsUpdate = true;
    (this.mesh.geometry.attributes['aBirthTime'] as THREE.BufferAttribute).needsUpdate = true;
  }

  public getTelemetry(): TireTrackTelemetry {
    const active =
      this.activeCount[0] + this.activeCount[1] + this.activeCount[2] + this.activeCount[3];
    return {
      activeSegments: active,
      maxSegments: this.totalMaxSegs,
      memoryBytes: this.memoryBytes,
      enabled: this.enabled,
    };
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private writeVertex(
    idx: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    alpha: number,
    birthTime: number,
  ): void {
    this.positions[idx * 3] = x;
    this.positions[idx * 3 + 1] = y;
    this.positions[idx * 3 + 2] = z;
    this.uvs[idx * 2] = u;
    this.uvs[idx * 2 + 1] = v;
    this.colors[idx * 3] = this.scratchColor.r;
    this.colors[idx * 3 + 1] = this.scratchColor.g;
    this.colors[idx * 3 + 2] = this.scratchColor.b;
    this.birthTimes[idx] = birthTime;
    this.alphas[idx] = alpha;
  }
}
