import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleLivery } from '@/config/raceConfig';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import {
  resolveCustomizationToLivery,
  type VehicleCustomization,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import type { Disposable } from '@/core/Disposable';
import type { HeadlightRigSpec } from '@/environment/AlpineWorldScene';

export interface WheelVisualRig {
  pivot: THREE.Group;
  spinMesh: THREE.Group;
  suspensionArm: THREE.Mesh;
  strutShaft: THREE.Mesh;
  caliper: THREE.Mesh;
  baseLocalX: number;
  baseLocalY: number;
  baseLocalZ: number;
}

export interface VehicleVisualState {
  chassisPosition: THREE.Vector3;
  chassisQuaternion: THREE.Quaternion;
  wheelSuspensionLengths: readonly [number, number, number, number];
  wheelSpinRadians: readonly [number, number, number, number];
  steerAngleRad: number;
  bodyPitchRad: number;
  bodyRollRad: number;
  braking: boolean;
  reversing: boolean;
  headlightsOn: boolean;
}

export interface RallyTruckModelOptions {
  isAI?: boolean;
  variantId?: VehicleVariantId;
  customization?: VehicleCustomization;
}

type BodyBucketKey =
  | 'paint'
  | 'trim'
  | 'well'
  | 'steel'
  | 'primary'
  | 'secondary'
  | 'glass'
  | 'headlights'
  | 'fogLights'
  | 'brakeLights'
  | 'reverseLights';

interface SharedVariantGeometries {
  body: Partial<Record<BodyBucketKey, THREE.BufferGeometry>>;
  tireMerged: THREE.BufferGeometry;
  rimMerged: THREE.BufferGeometry;
  hubGeo: THREE.BufferGeometry;
  caliperGeo: THREE.BufferGeometry;
  armGeo: THREE.BufferGeometry;
  strutGeo: THREE.BufferGeometry;
  swRimGeo: THREE.BufferGeometry;
  swSpokeGeo: THREE.BufferGeometry;
  aoGeo: THREE.BufferGeometry;
  aoTex: THREE.Texture;
}

// Shared immutable geometry cache keyed by vehicle variant (slashes GPU memory & draw calls).
const VARIANT_GEO_CACHE = new Map<VehicleVariantId, SharedVariantGeometries>();

function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes['normal']) g.computeVertexNormals();
  // Ensure consistent attribute set across every primitive before merging.
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function buildVariantGeometries(variantId: VehicleVariantId): SharedVariantGeometries {
  const existing = VARIANT_GEO_CACHE.get(variantId);
  if (existing) return existing;

  const buckets: Record<BodyBucketKey, THREE.BufferGeometry[]> = {
    paint: [],
    trim: [],
    well: [],
    steel: [],
    primary: [],
    secondary: [],
    glass: [],
    headlights: [],
    fogLights: [],
    brakeLights: [],
    reverseLights: [],
  };

  const matScratch = new THREE.Matrix4();
  const quatScratch = new THREE.Quaternion();
  const eulerScratch = new THREE.Euler();
  const posScratch = new THREE.Vector3();
  const scaleOne = new THREE.Vector3(1, 1, 1);

  const push = (
    bucket: BodyBucketKey,
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    eulerScratch.set(rx, ry, rz);
    quatScratch.setFromEuler(eulerScratch);
    posScratch.set(x, y, z);
    matScratch.compose(posScratch, quatScratch, scaleOne);
    const norm = normalizeForMerge(geo);
    norm.applyMatrix4(matScratch);
    buckets[bucket].push(norm);
    geo.dispose();
  };

  const isBlade = variantId === 'frost-blade';
  const isTitan = variantId === 'glacier-titan';
  const yBase = isBlade ? -0.49 : isTitan ? -0.40 : -0.44;
  const roofPeak = isBlade ? 1.06 : isTitan ? 1.38 : 1.26;
  const hullDepth = isTitan ? 1.80 : 1.72;
  const wc = VEHICLE_CONFIG.wheels;
  const tireWidth = isTitan ? 0.48 : 0.42;

  // 1. Armored belly, skid plate & rear diffuser
  push('well', new THREE.BoxGeometry(1.48, 0.24, 4.18), 0, yBase + 0.06, 0.02);
  push('steel', new THREE.BoxGeometry(1.26, 0.07, 0.96), 0, yBase - 0.01, 2.02, -0.34);
  push('trim', new THREE.BoxGeometry(1.88, 0.20, 0.34), 0, yBase + 0.06, -2.14, 0.14);
  for (const dx of [-0.48, -0.16, 0.16, 0.48]) {
    push('steel', new THREE.BoxGeometry(0.05, 0.16, 0.26), dx, yBase + 0.02, -2.26, 0.1);
  }

  // 2. Sculpted beveled ExtrudeGeometry widebody hull unique per variant
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.22, yBase + 0.16);
  hullShape.lineTo(-2.26, yBase + (isBlade ? 0.56 : isTitan ? 0.72 : 0.62));
  hullShape.lineTo(-1.82, yBase + (isBlade ? 0.64 : isTitan ? 0.84 : 0.72));
  hullShape.lineTo(-1.12, yBase + (isBlade ? 0.72 : isTitan ? 0.92 : 0.80));
  hullShape.lineTo(isBlade ? -0.96 : -0.78, yBase + roofPeak - 0.02);
  hullShape.lineTo(isTitan ? 0.62 : 0.46, yBase + roofPeak);
  hullShape.lineTo(1.06, yBase + (isBlade ? 0.68 : 0.74));
  hullShape.lineTo(2.14, yBase + (isBlade ? 0.50 : 0.56));
  hullShape.lineTo(2.26, yBase + 0.36);
  hullShape.lineTo(2.16, yBase + 0.12);
  hullShape.lineTo(1.94, yBase + 0.10);
  hullShape.lineTo(1.88, yBase + 0.42);
  hullShape.lineTo(1.06, yBase + 0.42);
  hullShape.lineTo(0.98, yBase + 0.04);
  hullShape.lineTo(-0.92, yBase + 0.04);
  hullShape.lineTo(-1.00, yBase + 0.42);
  hullShape.lineTo(-1.84, yBase + 0.42);
  hullShape.lineTo(-1.92, yBase + 0.12);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: hullDepth,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.translate(0, 0, -hullDepth * 0.5);
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.computeVertexNormals();
  push('paint', hullGeo, 0, 0, 0);

  // Roof cap & variant-specific roof hardware
  push('trim', new THREE.BoxGeometry(1.52, 0.09, isTitan ? 1.56 : 1.38), 0, yBase + roofPeak + 0.08, isTitan ? -0.08 : -0.16);
  if (isTitan) {
    // Expedition steel roof rack rails
    for (const sx of [-0.66, 0.66]) {
      push('steel', new THREE.BoxGeometry(0.06, 0.08, 1.52), sx, yBase + roofPeak + 0.18, -0.16);
    }
    for (const rz of [-0.72, -0.22, 0.28]) {
      push('steel', new THREE.BoxGeometry(1.36, 0.05, 0.06), 0, yBase + roofPeak + 0.18, rz);
    }
  } else {
    push('trim', new THREE.BoxGeometry(0.46, 0.11, 0.62), 0, yBase + roofPeak + 0.14, -0.02, -0.08);
  }

  // Hood scoop + racing stripes
  const hoodY = yBase + (isBlade ? 0.64 : 0.72);
  push('trim', new THREE.BoxGeometry(isBlade ? 0.96 : 0.84, 0.08, 0.94), 0, hoodY, 1.48, 0.16);
  push('secondary', new THREE.BoxGeometry(0.32, 0.025, 1.24), 0, hoodY + 0.03, 1.56, 0.16);
  push('primary', new THREE.BoxGeometry(0.11, 0.025, 1.24), 0.24, hoodY + 0.03, 1.56, 0.16);

  // Wheel-well liners, fender flares, livery stripes, rock sliders, mirrors & mudflaps
  const halfFlank = hullDepth * 0.5 + 0.095;
  for (const sx of [-1, 1] as const) {
    for (const sz of [wc.frontAxleZ, wc.rearAxleZ] as const) {
      const linerGeo = new THREE.CylinderGeometry(wc.radius + 0.04, wc.radius + 0.04, 0.44, 14, 1, false, 0, Math.PI);
      linerGeo.rotateZ(Math.PI / 2);
      push('well', linerGeo, sx * 0.86, yBase - 0.10, sz);

      push('trim', new THREE.BoxGeometry(isTitan ? 0.34 : 0.28, 0.10, 1.12), sx * (isTitan ? 1.04 : 1.00), yBase + 0.46, sz);
      push('trim', new THREE.BoxGeometry(0.24, 0.28, 0.14), sx * 0.98, yBase + 0.28, sz + 0.56, -0.22);
      push('trim', new THREE.BoxGeometry(0.24, 0.28, 0.14), sx * 0.98, yBase + 0.28, sz - 0.56, 0.22);
    }

    push('primary', new THREE.BoxGeometry(0.035, isBlade ? 0.10 : 0.13, 4.10), sx * halfFlank, yBase + 0.49, -0.02);
    push('secondary', new THREE.BoxGeometry(0.035, 0.075, 3.82), sx * halfFlank, yBase + 0.36, 0.04);
    push('trim', new THREE.BoxGeometry(0.20, 0.09, 1.80), sx * 0.97, yBase + 0.04, 0.02);
    push('steel', new THREE.BoxGeometry(0.10, 0.05, 1.72), sx * 1.02, yBase + 0.04, 0.02);
    push('trim', new THREE.BoxGeometry(0.22, 0.12, 0.16), sx * 0.96, yBase + roofPeak - 0.38, 0.72, 0, sx * -0.18, 0);
    push('primary', new THREE.BoxGeometry(0.36, 0.28, 0.035), sx * 0.98, yBase - 0.08, -2.02, 0.14);

    if (isBlade) {
      push('trim', new THREE.BoxGeometry(0.14, 0.24, 0.68), sx * (halfFlank + 0.02), yBase + 0.62, -0.42);
    }
  }

  // Windshield, flush side windows & rear glass
  const wsDx = 1.06 - 0.46;
  const wsDy = roofPeak - (isBlade ? 0.68 : 0.74);
  const wsAngle = -Math.atan2(wsDx, wsDy);
  push('glass', new THREE.BoxGeometry(1.56, Math.hypot(wsDx, wsDy) * 0.94, 0.06), 0, yBase + (roofPeak + (isBlade ? 0.68 : 0.74)) * 0.5, 0.81, wsAngle);
  push('glass', new THREE.BoxGeometry(0.03, isBlade ? 0.28 : 0.36, 1.12), halfFlank + 0.004, yBase + roofPeak - 0.27, -0.14);
  push('glass', new THREE.BoxGeometry(0.03, isBlade ? 0.28 : 0.36, 1.12), -(halfFlank + 0.004), yBase + roofPeak - 0.27, -0.14);
  push('glass', new THREE.BoxGeometry(1.44, isBlade ? 0.38 : 0.46, 0.06), 0, yBase + roofPeak - 0.23, -1.04, 0.62);

  // Rear spare rally tire + orange roll-cage braces (omitted on sleek Frostblade GT-R)
  if (!isBlade) {
    push('well', new THREE.CylinderGeometry(wc.radius * 0.82, wc.radius * 0.82, 0.28, 14), 0, yBase + 0.78, -1.62, 0.45);
    push('steel', new THREE.CylinderGeometry(wc.radius * 0.48, wc.radius * 0.48, 0.30, 12), 0, yBase + 0.78, -1.62, 0.45);
    for (const sx of [-0.56, 0.56]) {
      push('primary', new THREE.CylinderGeometry(0.04, 0.04, 0.98, 8), sx, yBase + 0.96, -1.48, 0.68);
    }
  }

  // Roof LED light bar
  push('trim', new THREE.BoxGeometry(1.28, 0.10, 0.16), 0, yBase + roofPeak + 0.12, 0.46);
  push('headlights', new THREE.BoxGeometry(1.18, 0.055, 0.04), 0, yBase + roofPeak + 0.12, 0.55);

  // Rear wing spoiler (low wide aero on Frostblade, classic rally on APEX-X/Titan)
  const wingH = isBlade ? 0.98 : isTitan ? 1.32 : 1.24;
  push('trim', new THREE.BoxGeometry(0.075, isBlade ? 0.36 : 0.52, 0.24), -0.60, yBase + wingH - 0.24, -2.14, -0.14);
  push('trim', new THREE.BoxGeometry(0.075, isBlade ? 0.36 : 0.52, 0.24), 0.60, yBase + wingH - 0.24, -2.14, -0.14);
  push('primary', new THREE.BoxGeometry(isBlade ? 2.08 : 1.94, 0.07, 0.36), 0, yBase + wingH, -2.18, -0.14);
  push('trim', new THREE.BoxGeometry(0.06, 0.22, 0.44), isBlade ? -1.03 : -0.96, yBase + wingH, -2.18);
  push('trim', new THREE.BoxGeometry(0.06, 0.22, 0.44), isBlade ? 1.03 : 0.96, yBase + wingH, -2.18);

  // Front bull-bar, slatted grille, twin LED blades & amber fog pods
  push('trim', new THREE.BoxGeometry(1.92, 0.20, 0.24), 0, yBase + 0.20, 2.28);
  push('steel', new THREE.BoxGeometry(isTitan ? 1.48 : 1.14, 0.08, 0.08), 0, yBase + (isTitan ? 0.58 : 0.48), 2.38);
  push('steel', new THREE.BoxGeometry(0.075, isTitan ? 0.38 : 0.28, 0.075), -0.50, yBase + 0.38, 2.36);
  push('steel', new THREE.BoxGeometry(0.075, isTitan ? 0.38 : 0.28, 0.075), 0.50, yBase + 0.38, 2.36);
  push('well', new THREE.BoxGeometry(1.06, 0.24, 0.08), 0, yBase + 0.42, 2.25);
  for (const gx of [-0.32, 0, 0.32]) {
    push('steel', new THREE.BoxGeometry(0.04, 0.22, 0.09), gx, yBase + 0.42, 2.26);
  }
  for (const sx of [-1, 1] as const) {
    push('headlights', new THREE.BoxGeometry(0.36, 0.11, 0.06), sx * 0.68, yBase + 0.46, 2.25, 0, 0, sx * -0.06);
    const podGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12);
    podGeo.rotateX(Math.PI / 2);
    push('fogLights', podGeo, sx * 0.30, yBase + 0.46, 2.38);
  }

  // Rear bumper, brake/reverse signatures & dual exhaust pipes
  push('trim', new THREE.BoxGeometry(1.94, 0.18, 0.20), 0, yBase + 0.20, -2.28);
  push('brakeLights', new THREE.BoxGeometry(0.46, 0.12, 0.06), -0.66, yBase + 0.56, -2.31);
  push('brakeLights', new THREE.BoxGeometry(0.46, 0.12, 0.06), 0.66, yBase + 0.56, -2.31);
  push('brakeLights', new THREE.BoxGeometry(0.84, 0.055, 0.05), 0, yBase + 0.56, -2.31);
  push('reverseLights', new THREE.BoxGeometry(0.24, 0.065, 0.05), -0.60, yBase + 0.44, -2.31);
  push('reverseLights', new THREE.BoxGeometry(0.24, 0.065, 0.05), 0.60, yBase + 0.44, -2.31);
  for (const sx of [-0.56, 0.56] as const) {
    const pipeGeo = new THREE.CylinderGeometry(0.065, 0.078, 0.36, 10);
    pipeGeo.rotateX(Math.PI / 2);
    push('steel', pipeGeo, sx, yBase + 0.10, -2.38);
  }

  // Merge each material bucket into a single BufferGeometry!
  const bodyMerged: Partial<Record<BodyBucketKey, THREE.BufferGeometry>> = {};
  for (const key of Object.keys(buckets) as BodyBucketKey[]) {
    const list = buckets[key];
    if (list.length > 0) {
      const m = mergeGeometries(list, false);
      if (m) {
        m.computeBoundingSphere();
        bodyMerged[key] = m;
      }
      for (const g of list) g.dispose();
    }
  }

  // Shared merged tire + rounded shoulder sidewalls
  const tireCyl = new THREE.CylinderGeometry(wc.radius, wc.radius, tireWidth, 20);
  tireCyl.rotateZ(Math.PI / 2);
  const shOut = new THREE.TorusGeometry(wc.radius * 0.86, 0.085, 7, 18);
  shOut.rotateY(Math.PI / 2);
  shOut.translate(tireWidth * 0.34, 0, 0);
  const shIn = new THREE.TorusGeometry(wc.radius * 0.86, 0.085, 7, 18);
  shIn.rotateY(Math.PI / 2);
  shIn.translate(-tireWidth * 0.34, 0, 0);
  const tireMerged = mergeGeometries(
    [normalizeForMerge(tireCyl), normalizeForMerge(shOut), normalizeForMerge(shIn)],
    false,
  )!;
  tireCyl.dispose();
  shOut.dispose();
  shIn.dispose();

  // Shared merged alloy rim barrel + recessed beadlock lip + 6 proud forged spokes
  const rimBarrel = new THREE.CylinderGeometry(wc.radius * 0.54, wc.radius * 0.54, tireWidth * 0.90, 14, 1, true);
  rimBarrel.rotateZ(Math.PI / 2);
  const rimBack = new THREE.CylinderGeometry(wc.radius * 0.52, wc.radius * 0.52, 0.05, 14);
  rimBack.rotateZ(Math.PI / 2);
  const beadOut = new THREE.TorusGeometry(wc.radius * 0.55, 0.036, 6, 16);
  beadOut.rotateY(Math.PI / 2);
  beadOut.translate(tireWidth * 0.48, 0, 0);
  const beadIn = new THREE.TorusGeometry(wc.radius * 0.55, 0.036, 6, 16);
  beadIn.rotateY(Math.PI / 2);
  beadIn.translate(-tireWidth * 0.48, 0, 0);
  const rimParts: THREE.BufferGeometry[] = [
    normalizeForMerge(rimBarrel),
    normalizeForMerge(rimBack),
    normalizeForMerge(beadOut),
    normalizeForMerge(beadIn),
  ];
  rimBarrel.dispose();
  rimBack.dispose();
  beadOut.dispose();
  beadIn.dispose();
  for (let s = 0; s < 3; s++) {
    const sp = new THREE.BoxGeometry(tireWidth + 0.055, wc.radius * 1.04, 0.068);
    sp.rotateX((s * Math.PI) / 3);
    rimParts.push(normalizeForMerge(sp));
    sp.dispose();
  }
  const rimMerged = mergeGeometries(rimParts, false)!;
  for (const p of rimParts) p.dispose();

  const hubGeo = new THREE.CylinderGeometry(0.115, 0.115, tireWidth + 0.07, 10);
  hubGeo.rotateZ(Math.PI / 2);

  const built: SharedVariantGeometries = {
    body: bodyMerged,
    tireMerged,
    rimMerged,
    hubGeo,
    caliperGeo: new THREE.BoxGeometry(0.14, 0.24, 0.18),
    armGeo: new THREE.BoxGeometry(0.68, 0.075, 0.14),
    strutGeo: new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8),
    swRimGeo: new THREE.TorusGeometry(0.15, 0.025, 6, 14),
    swSpokeGeo: new THREE.BoxGeometry(0.26, 0.03, 0.025),
    aoGeo: new THREE.PlaneGeometry(3.4, 5.8),
    aoTex: createChassisAoTexture(),
  };

  VARIANT_GEO_CACHE.set(variantId, built);
  return built;
}

// Shared immutable neutral materials across ALL trucks (never mutated per vehicle).
let SHARED_STATIC_MATS: {
  wellDark: THREE.MeshStandardMaterial;
  metalSteel: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  tireMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  fogLightMat: THREE.MeshStandardMaterial;
} | null = null;

function getSharedStaticMats() {
  if (!SHARED_STATIC_MATS) {
    SHARED_STATIC_MATS = {
      wellDark: new THREE.MeshStandardMaterial({ name: 'SharedWheelWell', color: '#0e131b', roughness: 0.92, metalness: 0.05 }),
      metalSteel: new THREE.MeshStandardMaterial({ name: 'SharedSteel', color: '#5a687c', roughness: 0.34, metalness: 0.82 }),
      glassMat: new THREE.MeshPhysicalMaterial({ name: 'SharedGlass', color: '#0f1e30', roughness: 0.06, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.03, transparent: true, opacity: 0.86 }),
      tireMat: new THREE.MeshStandardMaterial({ name: 'SharedTire', color: '#181c22', roughness: 0.90, metalness: 0.03 }),
      caliperMat: new THREE.MeshStandardMaterial({ name: 'SharedCaliper', color: '#e03e2d', roughness: 0.32, metalness: 0.38 }),
      fogLightMat: new THREE.MeshStandardMaterial({ name: 'SharedFogLens', color: '#ffefcf', emissive: new THREE.Color('#ffbe64'), emissiveIntensity: 1.9, roughness: 0.18 }),
    };
  }
  return SHARED_STATIC_MATS;
}

/**
 * Optimized procedural off-road rally truck supporting 3 distinct shared-geometry
 * variants (`apex-x`, `frost-blade`, `glacier-titan`), live customization, and
 * ~4.5x fewer draw calls via static material-bucketed geometry merging.
 */
export class RallyTruckModel implements Disposable {
  public readonly root = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();
  public readonly wheels: WheelVisualRig[] = [];
  public readonly steeringWheelMesh: THREE.Object3D;
  public readonly variantId: VehicleVariantId;

  private readonly isAI: boolean;
  private readonly paintMat: THREE.MeshPhysicalMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly primaryMat: THREE.MeshPhysicalMaterial;
  private readonly secondaryMat: THREE.MeshPhysicalMaterial;
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly brakeLightMat: THREE.MeshStandardMaterial;
  private readonly reverseLightMat: THREE.MeshStandardMaterial;
  private readonly headlightLensMat: THREE.MeshStandardMaterial;
  private readonly aoMat: THREE.MeshBasicMaterial;
  private readonly headlightSpotLeft: THREE.SpotLight | null = null;
  private readonly headlightSpotRight: THREE.SpotLight | null = null;
  private readonly headlightTargetLeft = new THREE.Object3D();
  private readonly headlightTargetRight = new THREE.Object3D();
  private readonly ownMats: THREE.Material[] = [];
  private distantLod = false;

  constructor(
    headlightSpec: HeadlightRigSpec,
    registerShadowMaterial?: (mat: THREE.MeshStandardMaterial) => void,
    livery?: VehicleLivery,
    options?: RallyTruckModelOptions,
  ) {
    this.isAI = Boolean(options?.isAI);
    this.variantId = options?.variantId ?? 'apex-x';
    this.root.name = `RallyTruck_${this.variantId}`;
    this.bodyGroup.name = 'ApexXBodyGroup';
    this.root.add(this.bodyGroup);

    const shared = getSharedStaticMats();
    const geos = buildVariantGeometries(this.variantId);
    const resolved = options?.customization ? resolveCustomizationToLivery(options.customization) : null;
    const activeLivery = resolved?.livery ?? livery;

    this.paintMat = new THREE.MeshPhysicalMaterial({
      name: `Paint_${this.variantId}`,
      color: activeLivery?.bodyColor ?? '#dce6f0',
      roughness: 0.24,
      metalness: 0.16,
      clearcoat: 0.9,
      clearcoatRoughness: 0.11,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      name: `Trim_${this.variantId}`,
      color: activeLivery?.trimColor ?? '#1b232f',
      roughness: 0.54,
      metalness: 0.36,
    });
    this.primaryMat = new THREE.MeshPhysicalMaterial({
      name: `Primary_${this.variantId}`,
      color: activeLivery?.stripePrimary ?? '#f27222',
      roughness: 0.25,
      metalness: 0.14,
      clearcoat: 0.86,
      clearcoatRoughness: 0.13,
    });
    this.secondaryMat = new THREE.MeshPhysicalMaterial({
      name: `Secondary_${this.variantId}`,
      color: activeLivery?.stripeSecondary ?? '#22b8f0',
      roughness: 0.25,
      metalness: 0.15,
      clearcoat: 0.84,
      clearcoatRoughness: 0.14,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      name: `Rim_${this.variantId}`,
      color: resolved?.rimColor ?? '#6b788b',
      roughness: resolved?.rimRoughness ?? 0.26,
      metalness: resolved?.rimMetalness ?? 0.88,
    });
    this.headlightLensMat = new THREE.MeshStandardMaterial({
      name: 'HeadlightLens',
      color: resolved?.headlightColor ?? '#f4fbff',
      emissive: new THREE.Color(resolved?.headlightColor ?? '#cceeff'),
      emissiveIntensity: 2.35,
      roughness: 0.14,
    });
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      name: 'BrakeLightLens',
      color: '#5a0e12',
      emissive: new THREE.Color('#ff2929'),
      emissiveIntensity: 0.72,
      roughness: 0.2,
    });
    this.reverseLightMat = new THREE.MeshStandardMaterial({
      name: 'ReverseLightLens',
      color: '#8894a3',
      emissive: new THREE.Color('#fff5e0'),
      emissiveIntensity: 0.0,
      roughness: 0.2,
    });
    this.aoMat = new THREE.MeshBasicMaterial({
      map: geos.aoTex,
      color: '#0b182e',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });

    this.ownMats.push(
      this.paintMat,
      this.trimMat,
      this.primaryMat,
      this.secondaryMat,
      this.rimMat,
      this.headlightLensMat,
      this.brakeLightMat,
      this.reverseLightMat,
      this.aoMat,
    );

    if (registerShadowMaterial && !this.isAI) {
      registerShadowMaterial(this.trimMat);
    }

    const matMap: Record<BodyBucketKey, THREE.Material> = {
      paint: this.paintMat,
      trim: this.trimMat,
      well: shared.wellDark,
      steel: shared.metalSteel,
      primary: this.primaryMat,
      secondary: this.secondaryMat,
      glass: shared.glassMat,
      headlights: this.headlightLensMat,
      fogLights: shared.fogLightMat,
      brakeLights: this.brakeLightMat,
      reverseLights: this.reverseLightMat,
    };

    // Attach merged static body meshes (~11 draw calls instead of ~75!)
    for (const key of Object.keys(geos.body) as BodyBucketKey[]) {
      const geo = geos.body[key];
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, matMap[key]);
      mesh.castShadow = !this.isAI ? key === 'paint' || key === 'trim' : key === 'paint';
      mesh.receiveShadow = true;
      this.bodyGroup.add(mesh);
    }

    // Interior steering wheel (kept independent for rotation animation)
    const swGroup = new THREE.Group();
    const swYBase = this.variantId === 'frost-blade' ? -0.49 : this.variantId === 'glacier-titan' ? -0.40 : -0.44;
    swGroup.position.set(0.36, swYBase + (this.variantId === 'frost-blade' ? 0.72 : 0.84), 0.48);
    swGroup.rotation.x = -0.35;
    swGroup.add(
      new THREE.Mesh(geos.swRimGeo, this.trimMat),
      new THREE.Mesh(geos.swSpokeGeo, this.primaryMat),
    );
    swGroup.visible = !this.isAI;
    this.bodyGroup.add(swGroup);
    this.steeringWheelMesh = swGroup;

    // Player-only dynamic SpotLights (AI skips 10 expensive PBR SpotLights to protect GPU fillrate!)
    if (!this.isAI) {
      const headColor = resolved?.headlightColor ?? headlightSpec.color;
      this.headlightSpotLeft = new THREE.SpotLight(headColor, headlightSpec.intensity, headlightSpec.distance, headlightSpec.angleRad, headlightSpec.penumbra, 1.6);
      this.headlightSpotLeft.position.set(-0.68, 0.04, 2.30);
      this.headlightTargetLeft.position.set(-0.68, -0.59, 22);
      this.headlightSpotLeft.target = this.headlightTargetLeft;

      this.headlightSpotRight = new THREE.SpotLight(headColor, headlightSpec.intensity, headlightSpec.distance, headlightSpec.angleRad, headlightSpec.penumbra, 1.6);
      this.headlightSpotRight.position.set(0.68, 0.04, 2.30);
      this.headlightTargetRight.position.set(0.68, -0.59, 22);
      this.headlightSpotRight.target = this.headlightTargetRight;

      this.bodyGroup.add(
        this.headlightSpotLeft,
        this.headlightTargetLeft,
        this.headlightSpotRight,
        this.headlightTargetRight,
      );
    }

    // Ground-hugging soft contact AO decal
    const aoMesh = new THREE.Mesh(geos.aoGeo, this.aoMat);
    aoMesh.rotation.x = -Math.PI / 2;
    aoMesh.position.set(0, -VEHICLE_CONFIG.chassis.halfHeight - 0.44, 0);
    this.root.add(aoMesh);

    // 4 independent animated wheels using shared merged tire & rim geometries
    const wc = VEHICLE_CONFIG.wheels;
    const wheelCoords: ReadonlyArray<[number, number, number]> = [
      [wc.trackHalfWidth, wc.connectionY, wc.frontAxleZ],
      [-wc.trackHalfWidth, wc.connectionY, wc.frontAxleZ],
      [wc.trackHalfWidth, wc.connectionY, wc.rearAxleZ],
      [-wc.trackHalfWidth, wc.connectionY, wc.rearAxleZ],
    ];

    for (const [wx, wy, wz] of wheelCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy - wc.suspensionRestLength * 0.65, wz);

      const spinMesh = new THREE.Group();
      const tire = new THREE.Mesh(geos.tireMerged, shared.tireMat);
      tire.castShadow = !this.isAI;
      tire.receiveShadow = true;
      const rim = new THREE.Mesh(geos.rimMerged, this.rimMat);
      const hub = new THREE.Mesh(geos.hubGeo, this.primaryMat);
      spinMesh.add(tire, rim, hub);

      const caliper = new THREE.Mesh(geos.caliperGeo, shared.caliperMat);
      caliper.position.set(Math.sign(wx) * -0.14, 0.12, 0.16);
      caliper.visible = !this.isAI;
      pivot.add(spinMesh, caliper);
      this.root.add(pivot);

      const suspensionArm = new THREE.Mesh(geos.armGeo, shared.metalSteel);
      suspensionArm.position.set(Math.sign(wx) * 0.60, -0.46, wz);
      this.root.add(suspensionArm);

      const strutShaft = new THREE.Mesh(geos.strutGeo, this.primaryMat);
      strutShaft.position.set(Math.sign(wx) * 0.78, -0.30, wz);
      this.root.add(strutShaft);

      this.wheels.push({
        pivot,
        spinMesh,
        suspensionArm,
        strutShaft,
        caliper,
        baseLocalX: wx,
        baseLocalY: wy,
        baseLocalZ: wz,
      });
    }
  }

  public applyCustomization(custom: VehicleCustomization): void {
    const r = resolveCustomizationToLivery(custom);
    this.paintMat.color.set(r.livery.bodyColor);
    this.trimMat.color.set(r.livery.trimColor);
    this.primaryMat.color.set(r.livery.stripePrimary);
    this.secondaryMat.color.set(r.livery.stripeSecondary);
    this.rimMat.color.set(r.rimColor);
    this.rimMat.roughness = r.rimRoughness;
    this.rimMat.metalness = r.rimMetalness;
    this.headlightLensMat.color.set(r.headlightColor);
    this.headlightLensMat.emissive.set(r.headlightColor);
    if (this.headlightSpotLeft) this.headlightSpotLeft.color.set(r.headlightColor);
    if (this.headlightSpotRight) this.headlightSpotRight.color.set(r.headlightColor);
  }

  public setDistanceLod(distanceMeters: number): void {
    const shouldSimplify = distanceMeters > 95;
    if (shouldSimplify === this.distantLod) return;
    this.distantLod = shouldSimplify;
    for (const w of this.wheels) {
      w.suspensionArm.visible = !shouldSimplify;
      w.strutShaft.visible = !shouldSimplify;
    }
  }

  public applyState(state: VehicleVisualState): void {
    this.root.position.copy(state.chassisPosition);
    this.root.quaternion.copy(state.chassisQuaternion);

    this.bodyGroup.rotation.x = state.bodyPitchRad;
    this.bodyGroup.rotation.z = state.bodyRollRad;

    if (!this.isAI) {
      this.steeringWheelMesh.rotation.z = state.steerAngleRad * 3.8;
    }

    this.brakeLightMat.emissiveIntensity = state.braking ? 3.2 : 0.72;
    this.reverseLightMat.emissiveIntensity = state.reversing ? 2.2 : 0.0;
    this.headlightLensMat.emissiveIntensity = state.headlightsOn ? 2.35 : 0.25;
    if (this.headlightSpotLeft) this.headlightSpotLeft.visible = state.headlightsOn;
    if (this.headlightSpotRight) this.headlightSpotRight.visible = state.headlightsOn;

    const rest = VEHICLE_CONFIG.wheels.suspensionRestLength;
    for (let i = 0; i < this.wheels.length; i++) {
      const rig = this.wheels[i]!;
      const suspLen = state.wheelSuspensionLengths[i] ?? rest;
      const wheelY = rig.baseLocalY - suspLen;

      rig.pivot.position.set(rig.baseLocalX, wheelY, rig.baseLocalZ);
      rig.pivot.rotation.y = i < 2 ? state.steerAngleRad : 0;
      rig.spinMesh.rotation.x = state.wheelSpinRadians[i] ?? 0;

      if (!this.distantLod) {
        const compression = Math.max(-0.25, Math.min(0.4, rest - suspLen));
        rig.suspensionArm.position.y = rig.baseLocalY - rest * 0.55 + compression * 0.42;
        rig.suspensionArm.rotation.z = Math.sign(rig.baseLocalX) * compression * 0.6;
        rig.strutShaft.scale.y = Math.max(0.55, 1.0 - compression * 0.85);
        rig.strutShaft.position.y = rig.baseLocalY - rest * 0.20 + compression * 0.40;
      }
    }
  }

  public dispose(): void {
    // Only dispose per-vehicle material instances; shared geometries remain cached safely.
    for (const m of this.ownMats) m.dispose();
  }
}

function createChassisAoTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size / 2;
    const g = ctx.createRadialGradient(h, h, size * 0.1, h, h, h);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
