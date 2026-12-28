import * as THREE from 'three';
import type { AtmospherePreset } from '@/config/environmentConfig';
import {
  DEFAULT_VFX_TOGGLES,
  SURFACE_SPRAY_PROFILES,
  VFX_QUALITY_BUDGETS,
  type VfxQualityBudget,
  type VfxToggles,
} from '@/config/vfxConfig';
import type { QualityTier } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import type { VehicleTelemetry } from '@/physics/VehiclePhysics';
import type { RallyTruckModel } from '@/vehicles/RallyTruckModel';
import { clamp } from '@/utils/math';

export interface VfxTelemetry {
  activeParticles: number;
  pooledParticles: number;
  emissionRatePerSec: number;
  nitroActive: boolean;
  driftIntensity: number;
  toggles: VfxToggles;
}

interface ParticlePool {
  capacity: number;
  writeCursor: number;
  activeCount: number;
  positions: Float32Array;
  velocities: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  lifes: Float32Array;
  maxLifes: Float32Array;
  sparkles: Float32Array;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  attribute float aSparkle;
  uniform float uPixelRatio;
  uniform float uCullDist;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vSparkle;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPos.z);
    float distFade = 1.0 - smoothstep(uCullDist * 0.65, uCullDist, dist);
    vAlpha = aAlpha * distFade;
    vColor = aColor;
    vSparkle = aSparkle;
    gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / dist), 1.0, 96.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  varying float vSparkle;

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;

    // Soft snow cloud puff vs crisp diamond ice sparkle
    float puff = smoothstep(0.5, 0.02, d);
    float diamond = max(0.0, 1.0 - (abs(p.x) + abs(p.y)) * 2.5);
    float shape = mix(puff * puff * puff, max(diamond * diamond, puff * 0.35), vSparkle);
    vec3 col = mix(vColor, vColor * 1.25 + vec3(0.18, 0.28, 0.38), vSparkle * diamond);
    gl_FragColor = vec4(col, vAlpha * shape);
  }
`;

const NITRO_FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  void main() {
    vUv = uv;
    vec3 p = position;
    float tip = uv.y;
    // Slight lively plasma flutter along flame cone tip (uv.y = 1)
    float flutter = sin(uTime * 48.0 + tip * 12.0) * 0.025 * tip * uIntensity;
    p.x += flutter;
    p.z += cos(uTime * 41.0 + tip * 10.0) * 0.022 * tip * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const NITRO_FLAME_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uCoreColor;
  uniform vec3 uOuterColor;
  void main() {
    // Base inside exhaust tip = uv.y 0 -> along = 1; flame tip = uv.y 1 -> along = 0
    float along = 1.0 - clamp(vUv.y, 0.0, 1.0);
    float noise = 0.72 + 0.28 * sin(uTime * 55.0 + along * 20.0);
    float fade = smoothstep(0.0, 0.22, along) * (0.45 + 0.55 * along);
    vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.45, 0.94, along));
    float alpha = fade * noise * uIntensity * 0.92;
    if (alpha <= 0.01) discard;
    gl_FragColor = vec4(col * (0.95 + uIntensity * 0.42), alpha);
  }
`;

const HEAT_SHIMMER_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  void main() {
    float along = clamp(vUv.y, 0.0, 1.0);
    float wave = sin(along * 18.0 - uTime * 36.0) * sin(vUv.x * 25.13 + uTime * 14.0);
    float rim = smoothstep(0.0, 0.3, along) * (1.0 - smoothstep(0.65, 1.0, along));
    float alpha = abs(wave) * rim * 0.16 * uIntensity;
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(vec3(0.45, 0.85, 1.0), alpha);
  }
`;

const HEADLIGHT_CONE_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    // Soft Fresnel edge fade + longitudinal decay so cones never look like hard geometry
    float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
    float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(0.0, 0.88, vUv.y);
    float alpha = edge * along * uOpacity;
    if (alpha <= 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const HEADLIGHT_CONE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * Unified, pooled, zero-per-frame-allocation M6 VFX Manager:
 * - Wheel-contact-gated snow spray, ice shards, and drift trails
 * - Dual GLSL nitro exhaust flames, ignition ring burst, heat shimmer approximation,
 *   dynamic exhaust PointLight, and boost streak trail particles
 * - Soft volumetric headlight cones tied to headlight state & atmosphere preset
 * - Strictly budgeted per quality tier (LOW / MEDIUM / HIGH / ULTRA)
 */
export class VehicleVfxManager implements Disposable {
  public readonly worldGroup = new THREE.Group();
  private truckModel: RallyTruckModel;

  private sprayPool: ParticlePool;
  private nitroPool: ParticlePool;
  private budget: VfxQualityBudget;
  private toggles: VfxToggles = { ...DEFAULT_VFX_TOGGLES };

  // Vehicle-attached rig (inherits body pitch/roll natively!)
  private readonly exhaustRig = new THREE.Group();
  private readonly flameCones: Array<{ mesh: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>; baseLen: number }> = [];
  private readonly heatShells: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>[] = [];
  private readonly ignitionRings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly exhaustLight: THREE.PointLight;
  private readonly headlightCones: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>[] = [];
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  // Smooth VFX state
  private nitroVisual = 0;
  private ignitionBurst = 0;
  private smoothDriftVisual = 0;
  private emitAccum: [number, number, number, number] = [0, 0, 0, 0];
  private nitroEmitAccum = 0;
  private recentEmittedCount = 0;
  private emissionWindowTime = 0;
  private measuredEmissionRate = 0;
  private atmoConeOpacity = 0.08;
  private pixelRatio = 1;
  private seed = 987654321;

  // Scratch vectors (zero GC allocations per frame)
  private readonly scratchFwd = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchWorldExhaust = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();
  private readonly scratchQuat = new THREE.Quaternion();

  constructor(
    truckModel: RallyTruckModel,
    tier: QualityTier,
    preset: AtmospherePreset,
    pixelRatio = 1,
  ) {
    this.truckModel = truckModel;
    this.budget = VFX_QUALITY_BUDGETS[tier];
    this.pixelRatio = pixelRatio;
    this.worldGroup.name = 'VehicleVfxWorldGroup';

    this.sprayPool = this.createPool('WheelSnowSprayPool', this.budget.sprayPoolSize, THREE.NormalBlending);
    this.nitroPool = this.createPool('NitroTrailParticlePool', this.budget.nitroPoolSize, THREE.AdditiveBlending);
    this.worldGroup.add(this.sprayPool.points, this.nitroPool.points);

    // Attach nitro exhaust rig directly to truck bodyGroup at dual exhaust tip coordinates.
    this.exhaustRig.name = 'NitroExhaustRig';
    const exhaustCoords: ReadonlyArray<[number, number, number]> = [
      [-0.56, -0.34, -2.56],
      [0.56, -0.34, -2.56],
    ];

    for (const [ex, ey, ez] of exhaustCoords) {
      // Outer cyan-blue plasma cone (wide base at exhaust pipe, tapering backward along -Z)
      const outerGeo = new THREE.ConeGeometry(0.145, 1.35, 12, 4, true);
      outerGeo.translate(0, 0.675, 0);
      outerGeo.rotateX(-Math.PI / 2);
      const outerMat = new THREE.ShaderMaterial({
        name: 'NitroOuterFlameMat',
        vertexShader: NITRO_FLAME_VERTEX,
        fragmentShader: NITRO_FLAME_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uCoreColor: { value: new THREE.Color('#7ee8ff') },
          uOuterColor: { value: new THREE.Color('#0c6dff') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      outer.position.set(ex, ey, ez);
      outer.visible = false;
      this.exhaustRig.add(outer);
      this.flameCones.push({ mesh: outer, baseLen: 1.0 });
      this.disposableGeos.push(outerGeo);
      this.disposableMats.push(outerMat);

      // Inner white-cyan incandescent core cone
      const coreGeo = new THREE.ConeGeometry(0.082, 0.82, 10, 3, true);
      coreGeo.translate(0, 0.41, 0);
      coreGeo.rotateX(-Math.PI / 2);
      const coreMat = new THREE.ShaderMaterial({
        name: 'NitroCoreFlameMat',
        vertexShader: NITRO_FLAME_VERTEX,
        fragmentShader: NITRO_FLAME_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uCoreColor: { value: new THREE.Color('#ffffff') },
          uOuterColor: { value: new THREE.Color('#3ad8ff') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(ex, ey, ez + 0.02);
      core.visible = false;
      this.exhaustRig.add(core);
      this.flameCones.push({ mesh: core, baseLen: 0.92 });
      this.disposableGeos.push(coreGeo);
      this.disposableMats.push(coreMat);

      // Lightweight heat-distortion shimmer sleeve (wavy additive shell approximation)
      const heatGeo = new THREE.CylinderGeometry(0.24, 0.14, 1.55, 12, 1, true);
      heatGeo.translate(0, 0.775, 0);
      heatGeo.rotateX(-Math.PI / 2);
      const heatMat = new THREE.ShaderMaterial({
        name: 'NitroHeatShimmerMat',
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: HEAT_SHIMMER_FRAGMENT,
        uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const heat = new THREE.Mesh(heatGeo, heatMat);
      heat.position.set(ex, ey, ez - 0.1);
      heat.visible = false;
      this.exhaustRig.add(heat);
      this.heatShells.push(heat);
      this.disposableGeos.push(heatGeo);
      this.disposableMats.push(heatMat);

      // Short ignition burst ring
      const ringGeo = new THREE.TorusGeometry(0.18, 0.032, 6, 16);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#a8f0ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(ex, ey, ez - 0.08);
      ring.visible = false;
      this.exhaustRig.add(ring);
      this.ignitionRings.push(ring);
      this.disposableGeos.push(ringGeo);
      this.disposableMats.push(ringMat);
    }

    // Dynamic cyan nitro exhaust illumination on rear snow & ice (balanced to avoid washing tailgate)
    this.exhaustLight = new THREE.PointLight('#22beff', 0, 9.5, 1.9);
    this.exhaustLight.position.set(0, -0.26, -3.2);
    this.exhaustRig.add(this.exhaustLight);

    this.truckModel.bodyGroup.add(this.exhaustRig);

    // Volumetric headlight cone approximation (additive Fresnel-faded cones pointing +Z)
    const coneCoords: ReadonlyArray<[number, number, number]> = [
      [-0.68, 0.04, 2.34],
      [0.68, 0.04, 2.34],
    ];
    for (const [hx, hy, hz] of coneCoords) {
      const coneGeo = new THREE.ConeGeometry(2.85, 16.5, 16, 1, true);
      coneGeo.translate(0, -8.25, 0);
      coneGeo.rotateX(-Math.PI / 2);
      const coneMat = new THREE.ShaderMaterial({
        name: 'VolumetricHeadlightConeMat',
        vertexShader: HEADLIGHT_CONE_VERTEX,
        fragmentShader: HEADLIGHT_CONE_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color('#d8eeff') },
          uOpacity: { value: this.atmoConeOpacity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(hx, hy, hz);
      cone.rotation.x = 0.085;
      cone.renderOrder = 3;
      this.truckModel.bodyGroup.add(cone);
      this.headlightCones.push(cone);
      this.disposableGeos.push(coneGeo);
      this.disposableMats.push(coneMat);
    }

    this.applyAtmosphere(preset);
    this.applyQualityProfile(tier, pixelRatio);
  }

  public reattachToTruck(nextModel: RallyTruckModel): void {
    this.truckModel = nextModel;
    this.exhaustRig.removeFromParent();
    this.truckModel.bodyGroup.add(this.exhaustRig);
    for (const cone of this.headlightCones) {
      cone.removeFromParent();
      this.truckModel.bodyGroup.add(cone);
    }
    this.reset();
  }

  public setToggles(partial: Partial<VfxToggles>): void {
    this.toggles = { ...this.toggles, ...partial };
    if (!this.toggles.snowSpray && !this.toggles.driftEffects) {
      this.clearPool(this.sprayPool);
    }
    if (!this.toggles.nitroEffects) {
      this.clearPool(this.nitroPool);
      this.hideNitroRig();
    }
  }

  public getToggles(): VfxToggles {
    return { ...this.toggles };
  }

  public applyAtmosphere(preset: AtmospherePreset): void {
    this.atmoConeOpacity =
      preset.id === 'polar-twilight'
        ? 0.14
        : preset.id === 'golden-sunset'
          ? 0.085
          : 0.05;
    for (const cone of this.headlightCones) {
      const uOp = cone.material.uniforms['uOpacity'];
      if (uOp) uOp.value = this.atmoConeOpacity;
    }
  }

  public applyQualityProfile(tier: QualityTier, pixelRatio = this.pixelRatio): void {
    this.budget = VFX_QUALITY_BUDGETS[tier];
    this.pixelRatio = pixelRatio;

    if (this.sprayPool.capacity !== this.budget.sprayPoolSize) {
      this.worldGroup.remove(this.sprayPool.points);
      this.disposePool(this.sprayPool);
      this.sprayPool = this.createPool('WheelSnowSprayPool', this.budget.sprayPoolSize, THREE.NormalBlending);
      this.worldGroup.add(this.sprayPool.points);
    }
    if (this.nitroPool.capacity !== this.budget.nitroPoolSize) {
      this.worldGroup.remove(this.nitroPool.points);
      this.disposePool(this.nitroPool);
      this.nitroPool = this.createPool('NitroTrailParticlePool', this.budget.nitroPoolSize, THREE.AdditiveBlending);
      this.worldGroup.add(this.nitroPool.points);
    }

    for (const pool of [this.sprayPool, this.nitroPool]) {
      const uPr = pool.material.uniforms['uPixelRatio'];
      const uCd = pool.material.uniforms['uCullDist'];
      if (uPr) uPr.value = this.pixelRatio;
      if (uCd) uCd.value = this.budget.cullDistanceMeters;
    }
  }

  public setPixelRatio(pixelRatio: number): void {
    this.pixelRatio = pixelRatio;
    for (const pool of [this.sprayPool, this.nitroPool]) {
      const uPr = pool.material.uniforms['uPixelRatio'];
      if (uPr) uPr.value = pixelRatio;
    }
  }

  public update(
    dtSeconds: number,
    elapsedSeconds: number,
    telemetry: VehicleTelemetry,
    headlightsOn: boolean,
  ): void {
    const dt = Math.min(Math.max(dtSeconds, 0.001), 0.05);
    const nitroOn = telemetry.nitro.active && this.toggles.nitroEffects;

    if (telemetry.nitro.ignited && this.toggles.nitroEffects) {
      this.ignitionBurst = 1.0;
    } else {
      this.ignitionBurst = Math.max(0, this.ignitionBurst - dt * 4.8);
    }

    const targetNitroVis = nitroOn ? 1.0 : 0.0;
    this.nitroVisual += (targetNitroVis - this.nitroVisual) * Math.min(1, dt * (nitroOn ? 14 : 7.5));
    this.smoothDriftVisual += (telemetry.driftIntensity - this.smoothDriftVisual) * Math.min(1, dt * 6.5);

    // 1. Update truck-attached volumetric headlight cones
    const showCones = headlightsOn && this.budget.volumetricHeadlights;
    for (const cone of this.headlightCones) {
      cone.visible = showCones;
    }

    // 2. Update nitro flames, heat shimmer, ignition ring & snow-bounce PointLight
    const activeFlame = this.nitroVisual > 0.02 && this.toggles.nitroEffects;
    for (const fc of this.flameCones) {
      fc.mesh.visible = activeFlame;
      if (activeFlame) {
        const uTime = fc.mesh.material.uniforms['uTime'];
        const uInt = fc.mesh.material.uniforms['uIntensity'];
        if (uTime) uTime.value = elapsedSeconds;
        if (uInt) uInt.value = clamp(this.nitroVisual + this.ignitionBurst * 0.55, 0, 1.45);
        const lenScale = (0.55 + 0.65 * this.nitroVisual + this.ignitionBurst * 0.45) * fc.baseLen;
        fc.mesh.scale.set(0.85 + 0.25 * this.nitroVisual, 0.85 + 0.25 * this.nitroVisual, lenScale);
      }
    }

    const showHeat = activeFlame && this.budget.nitroHeatDistortion;
    for (const heat of this.heatShells) {
      heat.visible = showHeat;
      if (showHeat) {
        const uTime = heat.material.uniforms['uTime'];
        const uInt = heat.material.uniforms['uIntensity'];
        if (uTime) uTime.value = elapsedSeconds;
        if (uInt) uInt.value = this.nitroVisual;
      }
    }

    for (const ring of this.ignitionRings) {
      ring.visible = this.ignitionBurst > 0.02 && this.toggles.nitroEffects;
      if (ring.visible) {
        const expand = 1.0 + (1.0 - this.ignitionBurst) * 2.8;
        ring.scale.setScalar(expand);
        ring.position.z = -2.62 - (1.0 - this.ignitionBurst) * 0.7;
        ring.material.opacity = this.ignitionBurst * 0.85;
      }
    }

    this.exhaustLight.intensity =
      activeFlame && this.budget.nitroExhaustLight
        ? (7.5 + this.ignitionBurst * 8.0) * this.nitroVisual
        : 0;

    // 3. Emit wheel snow spray & ice drifting particles strictly from grounded contact points
    this.truckModel.root.getWorldQuaternion(this.scratchQuat);
    this.scratchFwd.set(0, 0, 1).applyQuaternion(this.scratchQuat);
    this.scratchRight.set(1, 0, 0).applyQuaternion(this.scratchQuat);

    const speed = telemetry.speedMps;
    for (let w = 0; w < 4; w++) {
      const inContact = telemetry.wheelContacts[w] ?? false;
      const cp = telemetry.wheelContactPoints[w];
      if (!inContact || !cp || speed < 1.8) {
        this.emitAccum[w] = 0;
        continue;
      }

      const isRear = w >= 2;
      const surf = telemetry.wheelSurfaces[w] ?? 'compacted-snow';
      const spec = SURFACE_SPRAY_PROFILES[surf];
      const wheelAngSpeed = Math.abs(telemetry.wheelAngularVel[w] ?? 0);
      const speedFactor = clamp(speed / 12, 0.15, 2.2) + clamp(wheelAngSpeed / 40, 0, 0.6);
      const suspCompress = clamp((telemetry.suspensionTravel[w] ?? 0) * 1.4, 0, 0.45);
      const steerFactor = w < 2 ? Math.abs(telemetry.steeringAngleRad) * 0.9 : 0;

      // Drift boost strictly on rear wheels scaled smoothly by physics drift intensity!
      const driftAllowed = this.toggles.driftEffects && isRear && this.smoothDriftVisual > 0.05;
      const driftBoost = driftAllowed ? this.smoothDriftVisual * 2.4 : 0;
      const brakeBoost = telemetry.braking && speed > 4.0 ? 0.55 : 0;

      const baseEmit = this.toggles.snowSpray ? spec.baseRate * (isRear ? 1.0 : 0.48) : 0;
      const driftEmit = driftAllowed ? spec.baseRate * 0.72 * this.smoothDriftVisual : 0;
      const rate = (baseEmit * (speedFactor + suspCompress + steerFactor + brakeBoost) + driftEmit) * this.budget.emissionScale;

      if (rate <= 0) continue;
      const accum = this.emitAccum[w]! + rate * dt;
      const count = Math.min(18, Math.floor(accum));
      this.emitAccum[w] = accum - count;

      for (let i = 0; i < count; i++) {
        const isSparkle = this.rand() < spec.sparkleChance + driftBoost * 0.08;
        const driftSign = telemetry.lateralSpeedMps >= 0 ? -1 : 1;
        const sideVel = (this.rand() - 0.5) * spec.spreadSpeed + driftSign * this.smoothDriftVisual * (isRear ? 3.8 : 1.0);
        const backVel = -(1.4 + speed * 0.24 + this.rand() * 2.6);
        const upVel = spec.liftSpeed * (0.55 + this.rand() * 0.85) + driftBoost * 0.8;

        const vx = this.scratchFwd.x * backVel + this.scratchRight.x * sideVel;
        const vy = upVel;
        const vz = this.scratchFwd.z * backVel + this.scratchRight.z * sideVel;

        // Subtle rear tire smoke puff on high-intensity ice/snow drifts
        const useSmoke = driftAllowed && this.rand() < 0.14 * this.smoothDriftVisual;
        const sizeScale = useSmoke ? 1.35 : 1.0 + driftBoost * 0.22;
        const life = (spec.minLife + this.rand() * (spec.maxLife - spec.minLife)) * (useSmoke ? 1.25 : 1.0);
        const size = (spec.minSize + this.rand() * (spec.maxSize - spec.minSize)) * sizeScale;

        this.scratchColor.set(useSmoke ? '#c8d6e8' : isSparkle ? '#e8faff' : spec.color);
        this.spawnParticle(
          this.sprayPool,
          cp.x + (this.rand() - 0.5) * 0.32,
          cp.y + 0.14 + this.rand() * 0.12,
          cp.z + (this.rand() - 0.5) * 0.32,
          vx,
          vy,
          vz,
          size,
          life,
          spec.opacity * (useSmoke ? 0.55 : 1.0),
          isSparkle ? 1.0 : 0.0,
        );
        this.recentEmittedCount++;
      }
    }

    // 4. Emit nitro exhaust boost sparks & luminous blue trails
    if (nitroOn) {
      const nRate = (92 + this.ignitionBurst * 95) * this.budget.emissionScale;
      this.nitroEmitAccum += nRate * dt;
      const nCount = Math.min(20, Math.floor(this.nitroEmitAccum));
      this.nitroEmitAccum -= nCount;

      for (let i = 0; i < nCount; i++) {
        const pipe = this.flameCones[(i % 2) * 2]?.mesh;
        if (!pipe) continue;
        pipe.getWorldPosition(this.scratchWorldExhaust);
        const backSpeed = -(12 + this.rand() * 11 + speed * 0.35);
        const vx = this.scratchFwd.x * backSpeed + (this.rand() - 0.5) * 1.6;
        const vy = (this.rand() - 0.35) * 1.1;
        const vz = this.scratchFwd.z * backSpeed + (this.rand() - 0.5) * 1.6;

        const isCore = this.rand() < 0.38;
        this.scratchColor.set(isCore ? '#d9f8ff' : '#24b4ff');
        this.spawnParticle(
          this.nitroPool,
          this.scratchWorldExhaust.x + (this.rand() - 0.5) * 0.12,
          this.scratchWorldExhaust.y + (this.rand() - 0.5) * 0.08,
          this.scratchWorldExhaust.z + (this.rand() - 0.5) * 0.12,
          vx,
          vy,
          vz,
          isCore ? 0.28 + this.rand() * 0.22 : 0.52 + this.rand() * 0.45,
          0.18 + this.rand() * 0.24,
          isCore ? 0.9 : 0.62,
          isCore ? 1.0 : 0.0,
        );
        this.recentEmittedCount++;
      }
    } else {
      this.nitroEmitAccum = 0;
    }

    // 5. Simulate active pooled particles in-place (zero allocation!)
    this.stepPool(this.sprayPool, dt, -7.2, 2.2);
    this.stepPool(this.nitroPool, dt, 0.8, 3.6);

    // Compute smooth measured emission rate over 0.25s window
    this.emissionWindowTime += dt;
    if (this.emissionWindowTime >= 0.25) {
      this.measuredEmissionRate = Math.round(this.recentEmittedCount / this.emissionWindowTime);
      this.recentEmittedCount = 0;
      this.emissionWindowTime = 0;
    }
  }

  public reset(): void {
    this.clearPool(this.sprayPool);
    this.clearPool(this.nitroPool);
    this.hideNitroRig();
    this.nitroVisual = 0;
    this.ignitionBurst = 0;
    this.smoothDriftVisual = 0;
    this.emitAccum = [0, 0, 0, 0];
    this.nitroEmitAccum = 0;
    this.recentEmittedCount = 0;
    this.measuredEmissionRate = 0;
  }

  public getTelemetry(): VfxTelemetry {
    return {
      activeParticles: this.sprayPool.activeCount + this.nitroPool.activeCount,
      pooledParticles: this.sprayPool.capacity + this.nitroPool.capacity,
      emissionRatePerSec: this.measuredEmissionRate,
      nitroActive: this.nitroVisual > 0.1,
      driftIntensity: Math.round(this.smoothDriftVisual * 100) / 100,
      toggles: { ...this.toggles },
    };
  }

  public dispose(): void {
    this.disposePool(this.sprayPool);
    this.disposePool(this.nitroPool);
    this.truckModel.bodyGroup.remove(this.exhaustRig);
    for (const cone of this.headlightCones) {
      this.truckModel.bodyGroup.remove(cone);
    }
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
  }

  private hideNitroRig(): void {
    for (const fc of this.flameCones) fc.mesh.visible = false;
    for (const h of this.heatShells) h.visible = false;
    for (const r of this.ignitionRings) r.visible = false;
    this.exhaustLight.intensity = 0;
  }

  private createPool(name: string, capacity: number, blending: THREE.Blending): ParticlePool {
    const safeCap = Math.max(16, capacity);
    const positions = new Float32Array(safeCap * 3);
    const velocities = new Float32Array(safeCap * 3);
    const colors = new Float32Array(safeCap * 3);
    const sizes = new Float32Array(safeCap);
    const alphas = new Float32Array(safeCap);
    const lifes = new Float32Array(safeCap);
    const maxLifes = new Float32Array(safeCap);
    const sparkles = new Float32Array(safeCap);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    const material = new THREE.ShaderMaterial({
      name: `${name}Material`,
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uCullDist: { value: this.budget.cullDistanceMeters },
      },
      transparent: true,
      depthWrite: false,
      blending,
    });

    const points = new THREE.Points(geometry, material);
    points.name = name;
    points.frustumCulled = false;
    points.renderOrder = blending === THREE.AdditiveBlending ? 4 : 3;

    return {
      capacity: safeCap,
      writeCursor: 0,
      activeCount: 0,
      positions,
      velocities,
      colors,
      sizes,
      alphas,
      lifes,
      maxLifes,
      sparkles,
      geometry,
      material,
      points,
    };
  }

  private spawnParticle(
    pool: ParticlePool,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    alpha: number,
    sparkle: number,
  ): void {
    const i = pool.writeCursor;
    pool.writeCursor = (i + 1) % pool.capacity;

    pool.positions[i * 3] = x;
    pool.positions[i * 3 + 1] = y;
    pool.positions[i * 3 + 2] = z;
    pool.velocities[i * 3] = vx;
    pool.velocities[i * 3 + 1] = vy;
    pool.velocities[i * 3 + 2] = vz;
    pool.colors[i * 3] = this.scratchColor.r;
    pool.colors[i * 3 + 1] = this.scratchColor.g;
    pool.colors[i * 3 + 2] = this.scratchColor.b;
    pool.sizes[i] = size;
    pool.lifes[i] = maxLife;
    pool.maxLifes[i] = maxLife;
    pool.alphas[i] = alpha;
    pool.sparkles[i] = sparkle;
  }

  private stepPool(pool: ParticlePool, dt: number, gravityY: number, drag: number): void {
    const damp = Math.exp(-drag * dt);
    let active = 0;

    for (let i = 0; i < pool.capacity; i++) {
      const life = pool.lifes[i]!;
      if (life <= 0) {
        if (pool.alphas[i] !== 0) pool.alphas[i] = 0;
        continue;
      }

      const nextLife = life - dt;
      if (nextLife <= 0) {
        pool.lifes[i] = 0;
        pool.alphas[i] = 0;
        continue;
      }

      active++;
      pool.lifes[i] = nextLife;
      const vx = pool.velocities[i * 3]! * damp;
      const vy = pool.velocities[i * 3 + 1]! * damp + gravityY * dt;
      const vz = pool.velocities[i * 3 + 2]! * damp;
      pool.velocities[i * 3] = vx;
      pool.velocities[i * 3 + 1] = vy;
      pool.velocities[i * 3 + 2] = vz;

      pool.positions[i * 3] = pool.positions[i * 3]! + vx * dt;
      pool.positions[i * 3 + 1] = pool.positions[i * 3 + 1]! + vy * dt;
      pool.positions[i * 3 + 2] = pool.positions[i * 3 + 2]! + vz * dt;

      const t = nextLife / Math.max(0.001, pool.maxLifes[i]!);
      pool.alphas[i] = Math.min(pool.alphas[i]!, t * 0.85 + 0.08) * (t < 0.35 ? 0.94 : 1.0);
      if (t < 0.98) {
        pool.sizes[i] = pool.sizes[i]! * (1.0 + dt * 0.65);
      }
    }

    pool.activeCount = active;
    (pool.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
    (pool.geometry.attributes['aColor'] as THREE.BufferAttribute).needsUpdate = true;
    (pool.geometry.attributes['aSize'] as THREE.BufferAttribute).needsUpdate = true;
    (pool.geometry.attributes['aAlpha'] as THREE.BufferAttribute).needsUpdate = true;
    (pool.geometry.attributes['aSparkle'] as THREE.BufferAttribute).needsUpdate = true;
  }

  private clearPool(pool: ParticlePool): void {
    pool.lifes.fill(0);
    pool.alphas.fill(0);
    pool.activeCount = 0;
    pool.writeCursor = 0;
    (pool.geometry.attributes['aAlpha'] as THREE.BufferAttribute).needsUpdate = true;
  }

  private disposePool(pool: ParticlePool): void {
    pool.geometry.dispose();
    pool.material.dispose();
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967295;
  }
}
