import * as THREE from 'three';
import { ALPINE_WORLD_CONFIG, type AtmospherePreset } from '@/config/environmentConfig';
import { VFX_QUALITY_BUDGETS } from '@/config/vfxConfig';
import { WEATHER_QUALITY_BUDGETS } from '@/config/weatherConfig';
import { getGraphicsProfile, type GraphicsProfile } from '@/config/graphicsProfiles';
import type { Disposable } from '@/core/Disposable';
import { AtmosphereSystem } from '@/environment/AtmosphereSystem';
import type { WeatherFrameSnapshot } from '@/environment/WeatherSystem';
import { EnvironmentProps, type PropCounts } from '@/environment/EnvironmentProps';
import { FrozenLakeSystem, type FrozenLakeStatus } from '@/environment/FrozenLakeSystem';
import {
  VolumetricMistSystem,
  type VolumetricMistStatus,
} from '@/environment/VolumetricMistSystem';
import { AlpineTerrainMaterial } from '@/materials/AlpineTerrainMaterial';
import {
  buildWorldColliderBundle,
  type ObstacleColliderDesc,
  type WorldColliderBundle,
} from '@/physics/ColliderBuilder';
import { ShadowSystem, type ShadowSystemStatus } from '@/rendering/ShadowSystem';
import { AlpineTerrain } from '@/terrain/AlpineTerrain';
import { buildAlpineTrack, type TrackBuildResult } from '@/track/TrackBuilder';
import { TrackSpline } from '@/track/TrackSpline';

export interface HeadlightRigSpec {
  color: string;
  intensity: number;
  distance: number;
  angleRad: number;
  penumbra: number;
  nitroBloomThresholdHint: number;
}

export interface WorldTelemetry {
  shadows: ShadowSystemStatus;
  lake: FrozenLakeStatus;
  mist: VolumetricMistStatus;
  props: PropCounts;
  atmosphere: {
    fogQuality: string;
    heightFogEnabled: boolean;
    godRaysEnabled: boolean;
    godRaySamples: number;
    aoStrength: number;
    contactShadowsEnabled: boolean;
    snowParticles: number;
    windGustsEnabled: boolean;
  };
  trackLengthMeters: number;
  checkpointCount: number;
  colliderCounts: {
    boundaries: number;
    obstacles: number;
    heightfieldSamples: number;
  };
}

/**
 * M2 Alpine Valley & Frozen Lake Environment Scene.
 * Integrates:
 * - Atmospheric sky dome + PMREM environment lighting
 * - Real Cascaded Shadow Mapping (Three.js CSM)
 * - Domain-warped fractal mountain terrain + outer horizon skirt LOD
 * - Closed-loop carved alpine racing track with start/finish gantry & checkpoints
 * - Real planar-reflected frozen lake with parallax cracks & update throttling
 * - Instanced snow-covered rocks, ice boulders, glaciers, snow mounds, alpine pines & track markers
 * - Deterministic Rapier 3D collision geometry bundle (ready for M5 vehicle physics)
 */
export class AlpineWorldScene implements Disposable {
  public readonly scene: THREE.Scene;
  public readonly atmosphere: AtmosphereSystem;
  public readonly shadows: ShadowSystem;
  public readonly trackSpline: TrackSpline;
  public readonly terrain: AlpineTerrain;
  public readonly frozenLake: FrozenLakeSystem;
  public readonly props: EnvironmentProps;
  public readonly mist: VolumetricMistSystem;
  public readonly colliders: WorldColliderBundle;

  private innerTerrainMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private outerTerrainMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private innerTerrainMaterial: AlpineTerrainMaterial;
  private outerTerrainMaterial: AlpineTerrainMaterial;
  private trackBuild: TrackBuildResult;
  private currentTerrainSegments: number;
  private currentPropTierKey: string;

  private readonly snowLayers: Array<{
    points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    velocities: Float32Array;
    radiusXZ: number;
    topY: number;
    bottomY: number;
    windScale: number;
    baseSize: number;
    baseOpacity: number;
    maxCount: number;
  }> = [];
  private snowTexture: THREE.CanvasTexture | null = null;
  private lakeIceDust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private lakeIceDustCount = 0;
  private ridgeGustRibbons: Array<{
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    baseX: number;
    baseY: number;
    baseZ: number;
    speedScale: number;
    phase: number;
  }> = [];
  private envParticlesVisible = true;
  private snowIntensityScale = 1.0;
  private currentSnowCount = 0;
  private activeSnowVisibleCount = 0;

  private activePreset: AtmospherePreset;
  private activeProfile: GraphicsProfile;

  constructor(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    preset: AtmospherePreset,
    profile: GraphicsProfile,
  ) {
    this.scene = new THREE.Scene();
    this.scene.name = 'IceboundAlpineWorldScene';
    this.activePreset = preset;
    this.activeProfile = profile;

    // 1. Sky dome + baked PMREM environment lighting
    this.atmosphere = new AtmosphereSystem(this.scene, renderer, preset);

    // 2. Real Cascaded Shadow Mapping (CSM on MEDIUM/HIGH/ULTRA, fallback light on LOW)
    this.shadows = new ShadowSystem(this.scene, camera, preset, profile);

    // 3. Closed-loop alpine track spline & deterministic domain-warped terrain
    this.trackSpline = new TrackSpline(ALPINE_WORLD_CONFIG.trackSampleCount);
    this.terrain = new AlpineTerrain(this.trackSpline, ALPINE_WORLD_CONFIG.seed);

    // 4. Inner high-res playable terrain + outer low-density mountain skirt LOD
    this.currentTerrainSegments = profile.terrain.segments;
    this.innerTerrainMaterial = new AlpineTerrainMaterial(
      preset,
      profile,
      this.atmosphere.sunDirection,
      (mat) => this.shadows.setupMaterial(mat),
      'inner',
    );
    const outerShaderProfile = { ...getGraphicsProfile('LOW'), atmosphere: profile.atmosphere, fogDensityScale: profile.fogDensityScale };
    this.outerTerrainMaterial = new AlpineTerrainMaterial(
      preset,
      outerShaderProfile,
      this.atmosphere.sunDirection,
      undefined,
      'outer',
    );

    const innerGeo = this.terrain.buildInnerGeometry(this.currentTerrainSegments);
    this.innerTerrainMesh = new THREE.Mesh(innerGeo, this.innerTerrainMaterial.material);
    this.innerTerrainMesh.name = 'AlpineValleyTerrainInner';
    this.innerTerrainMesh.receiveShadow = true;
    this.innerTerrainMesh.castShadow = false;
    this.scene.add(this.innerTerrainMesh);

    const outerGeo = this.terrain.buildOuterSkirtGeometry();
    this.outerTerrainMesh = new THREE.Mesh(outerGeo, this.outerTerrainMaterial.material);
    this.outerTerrainMesh.name = 'AlpineMountainSkirtLOD';
    this.outerTerrainMesh.receiveShadow = false;
    this.outerTerrainMesh.castShadow = false;
    this.scene.add(this.outerTerrainMesh);

    // 5. Track ribbon, start/finish gantry, checkpoint portals
    this.trackBuild = buildAlpineTrack(this.trackSpline, preset, (mat) =>
      this.shadows.setupMaterial(mat),
    );
    this.scene.add(this.trackBuild.group);

    // 6. Real planar-reflected frozen lake (skip high-overdraw particles during mirror pass)
    let savedParticlesVis = true;
    this.frozenLake = new FrozenLakeSystem(
      this.terrain,
      preset,
      profile,
      this.atmosphere.sunDirection,
      {
        onBeforeReflect: () => {
          savedParticlesVis = this.envParticlesVisible;
          if (savedParticlesVis) this.setEnvParticlesVisible(false);
        },
        onAfterReflect: () => {
          if (savedParticlesVis) this.setEnvParticlesVisible(true);
        },
      },
    );
    this.scene.add(this.frozenLake.group);

    // 7. Instanced environmental props & trackside markers
    this.currentPropTierKey = profile.id;
    this.props = new EnvironmentProps(
      this.terrain,
      this.trackSpline,
      preset,
      profile,
      this.atmosphere.sunDirection,
      (mat) => this.shadows.setupMaterial(mat),
    );
    this.scene.add(this.props.group);

    // 7b. Low-lying frozen lake mist & localized glacier fog plumes
    this.mist = new VolumetricMistSystem(
      preset,
      profile,
      this.atmosphere.sunDirection,
      this.props.getGlacierAnchors(),
    );
    this.scene.add(this.mist.group);

    // 8. Wind-direction-aware multi-layer drifting snow + frozen lake micro-ice fragments + ridge gust ribbons
    this.rebuildSnowParticles(this.computeSnowBudget(profile));
    this.rebuildLakeIceDust(VFX_QUALITY_BUDGETS[profile.id].lakeIceFragments);
    this.rebuildRidgeGustRibbons(WEATHER_QUALITY_BUDGETS[profile.id].ridgeGustRibbons);

    // 9. Physics-ready Rapier 3D collider bundle (static terrain, lake, walls, obstacles)
    const combinedObstacles: Array<{
      kind: ObstacleColliderDesc['kind'];
      x: number;
      y: number;
      z: number;
      radius: number;
      height: number;
    }> = [
      ...this.props.obstacleAnchors,
      ...this.trackBuild.obstacleAnchors.map((a) => ({
        kind: 'gantry' as const,
        x: a.position.x,
        y: a.position.y,
        z: a.position.z,
        radius: a.radius,
        height: a.height,
      })),
    ];
    this.colliders = buildWorldColliderBundle(this.terrain, this.trackSpline, combinedObstacles);
  }

  public getHeadlightRigSpec(): HeadlightRigSpec {
    // Prepared parameters for future M5/M6 vehicles; no fake vehicle lights emitted in M4.
    const isTwilight = this.activePreset.id === 'polar-twilight';
    return {
      color: '#eaf4ff',
      intensity: isTwilight ? 42 : 24,
      distance: isTwilight ? 110 : 75,
      angleRad: 0.44,
      penumbra: 0.45,
      nitroBloomThresholdHint: this.activeProfile.postProcessing.bloomThreshold,
    };
  }

  public getTelemetry(): WorldTelemetry {
    return {
      shadows: this.shadows.getStatus(),
      lake: this.frozenLake.getStatus(),
      mist: this.mist.getStatus(),
      props: this.props.getCounts(),
      atmosphere: {
        fogQuality: this.activeProfile.atmosphere.fogQuality,
        heightFogEnabled: this.activeProfile.atmosphere.heightFogEnabled,
        godRaysEnabled: this.activeProfile.atmosphere.godRaysEnabled,
        godRaySamples: this.activeProfile.atmosphere.godRaySamples,
        aoStrength: this.activeProfile.atmosphere.aoStrength,
        contactShadowsEnabled: this.activeProfile.atmosphere.contactShadowsEnabled,
        snowParticles: this.currentSnowCount,
        windGustsEnabled: this.activeProfile.atmosphere.windGustsEnabled,
      },
      trackLengthMeters: Math.round(this.trackSpline.totalLength),
      checkpointCount: this.trackSpline.checkpoints.length,
      colliderCounts: {
        boundaries: this.colliders.boundaries.length,
        obstacles: this.colliders.obstacles.length,
        heightfieldSamples: this.colliders.terrain.heights.length,
      },
    };
  }

  public applyAtmosphere(preset: AtmospherePreset, profile: GraphicsProfile): void {
    this.activePreset = preset;
    this.activeProfile = profile;
    this.atmosphere.applyPreset(preset);
    this.shadows.applyAtmosphere(preset, profile);
    this.innerTerrainMaterial.applyAtmosphere(preset, this.atmosphere.sunDirection, profile);
    this.outerTerrainMaterial.applyAtmosphere(preset, this.atmosphere.sunDirection, {
      ...getGraphicsProfile('LOW'),
      atmosphere: profile.atmosphere,
      fogDensityScale: profile.fogDensityScale,
    });
    this.frozenLake.applyAtmosphere(preset, this.atmosphere.sunDirection);
    this.props.applyAtmosphere(preset, this.atmosphere.sunDirection);
    this.mist.applyAtmosphere(preset, this.atmosphere.sunDirection);
  }

  public setOutputMode(directOutput: boolean, exposure: number): void {
    this.atmosphere.setOutputMode(directOutput, exposure);
    this.frozenLake.setOutputMode(directOutput, exposure);
  }

  public applyProfile(profile: GraphicsProfile, preset: AtmospherePreset): void {
    this.activeProfile = profile;
    this.activePreset = preset;

    const csmRebuilt = this.shadows.applyProfile(profile, preset, []);

    if (csmRebuilt) {
      // Cleanly re-bind CSM defines + custom shader hooks on all shadow-receiving materials.
      const prevInner = this.innerTerrainMaterial;
      this.innerTerrainMaterial = new AlpineTerrainMaterial(
        preset,
        profile,
        this.atmosphere.sunDirection,
        (mat) => this.shadows.setupMaterial(mat),
        `inner-${profile.id}`,
      );
      this.innerTerrainMesh.material = this.innerTerrainMaterial.material;
      prevInner.dispose();

      this.scene.remove(this.trackBuild.group);
      this.trackBuild.dispose();
      this.trackBuild = buildAlpineTrack(this.trackSpline, preset, (mat) =>
        this.shadows.setupMaterial(mat),
      );
      this.scene.add(this.trackBuild.group);

      this.currentPropTierKey = profile.id;
      this.props.rebuild(
        this.terrain,
        this.trackSpline,
        preset,
        profile,
        this.atmosphere.sunDirection,
        (mat) => this.shadows.setupMaterial(mat),
      );
    } else {
      this.innerTerrainMaterial.applyProfile(profile, preset);
      if (this.currentPropTierKey !== profile.id) {
        this.currentPropTierKey = profile.id;
        this.props.rebuild(
          this.terrain,
          this.trackSpline,
          preset,
          profile,
          this.atmosphere.sunDirection,
          (mat) => this.shadows.setupMaterial(mat),
        );
      }
    }

    this.outerTerrainMaterial.applyProfile(
      { ...getGraphicsProfile('LOW'), atmosphere: profile.atmosphere, fogDensityScale: profile.fogDensityScale },
      preset,
    );
    this.frozenLake.applyProfile(profile);
    this.mist.rebuild(profile, this.props.getGlacierAnchors());

    if (this.currentTerrainSegments !== profile.terrain.segments) {
      this.currentTerrainSegments = profile.terrain.segments;
      const nextGeo = this.terrain.buildInnerGeometry(this.currentTerrainSegments);
      this.innerTerrainMesh.geometry.dispose();
      this.innerTerrainMesh.geometry = nextGeo;
    }

    const targetSnowCount = this.computeSnowBudget(profile);
    if (this.currentSnowCount !== targetSnowCount) {
      this.rebuildSnowParticles(targetSnowCount);
    }
    const targetIceDust = VFX_QUALITY_BUDGETS[profile.id].lakeIceFragments;
    if (this.lakeIceDustCount !== targetIceDust) {
      this.rebuildLakeIceDust(targetIceDust);
    }
    this.rebuildRidgeGustRibbons(WEATHER_QUALITY_BUDGETS[profile.id].ridgeGustRibbons);
  }

  public setEnvParticlesVisible(visible: boolean): void {
    this.envParticlesVisible = visible;
    for (const layer of this.snowLayers) {
      layer.points.visible = visible;
    }
    if (this.lakeIceDust) {
      this.lakeIceDust.visible = visible;
    }
    for (const r of this.ridgeGustRibbons) {
      r.mesh.visible = visible;
    }
  }

  public getActiveSnowParticleCount(): number {
    return this.activeSnowVisibleCount;
  }

  public setSnowIntensityScale(scale: number): void {
    this.snowIntensityScale = Math.max(0.25, Math.min(1.5, Number.isFinite(scale) ? scale : 1.0));
    for (const layer of this.snowLayers) {
      layer.points.material.opacity = Math.min(0.95, layer.baseOpacity * this.snowIntensityScale);
    }
  }

  public onCameraResize(): void {
    this.shadows.updateFrustums();
  }

  public update(
    elapsedSeconds: number,
    deltaSeconds: number,
    cameraPosition: THREE.Vector3,
    weather?: WeatherFrameSnapshot,
    vehicleWake?: { x: number; y: number; z: number; speedMps: number } | null,
  ): void {
    this.atmosphere.update(elapsedSeconds, cameraPosition);
    this.shadows.update();
    this.mist.update(elapsedSeconds);

    const dt = Math.min(deltaSeconds, 0.05);
    const gustEnabled = this.activeProfile.atmosphere.windGustsEnabled;
    const windSpeed = weather ? weather.windSpeedMps : 6.0;
    const windDirX = weather ? weather.windDirX : 0.97;
    const windDirZ = weather ? weather.windDirZ : 0.24;
    const gustFactor = weather
      ? weather.gustFactor
      : gustEnabled
        ? 1.0 + 0.42 * Math.sin(elapsedSeconds * 0.42) + 0.22 * Math.sin(elapsedSeconds * 1.15 + 1.4)
        : 1.0;
    const densityScale = weather ? Math.min(1.0, weather.snowDensityScale * 0.8 + 0.2) : 0.85;
    const sizeScale = weather ? weather.snowSizeScale : 1.0;
    const opScale = weather ? weather.snowOpacityScale : 0.85;
    const wakeEnabled = WEATHER_QUALITY_BUDGETS[this.activeProfile.id].vehicleWakeEnabled && Boolean(vehicleWake && vehicleWake.speedMps > 3);
    let visibleCount = 0;

    for (const layer of this.snowLayers) {
      // Dynamic density scaling via drawRange (zero buffer reallocations per frame!)
      const targetDraw = Math.max(8, Math.min(layer.maxCount, Math.round(layer.maxCount * densityScale * Math.min(1.0, this.snowIntensityScale))));
      layer.points.geometry.setDrawRange(0, targetDraw);
      visibleCount += targetDraw;
      layer.points.material.size = layer.baseSize * sizeScale;
      layer.points.material.opacity = Math.min(0.95, layer.baseOpacity * opScale * this.snowIntensityScale);

      const positions = layer.points.geometry.attributes['position'];
      if (!positions) continue;
      const arr = positions.array as Float32Array;
      const vels = layer.velocities;
      const span = layer.radiusXZ * 2;
      const baseWindX = windDirX * windSpeed * layer.windScale;
      const baseWindZ = windDirZ * windSpeed * layer.windScale;
      const vyMul = 0.85 + 0.45 * opScale;
      const camX = cameraPosition.x;
      const camY = cameraPosition.y;
      const camZ = cameraPosition.z;
      const minY = camY + layer.bottomY;
      const maxY = camY + layer.topY;
      const maxX = camX + layer.radiusXZ;
      const minX = camX - layer.radiusXZ;
      const maxZ = camZ + layer.radiusXZ;
      const minZ = camZ - layer.radiusXZ;
      const wakeOn = wakeEnabled && vehicleWake !== null && vehicleWake !== undefined;
      const wakeX = wakeOn ? vehicleWake!.x : 0;
      const wakeY = wakeOn ? vehicleWake!.y : 0;
      const wakeZ = wakeOn ? vehicleWake!.z : 0;
      const wakePow = wakeOn ? Math.min(1.0, vehicleWake!.speedMps / 22) * 18.0 * dt : 0;

      for (let i = 0; i < targetDraw; i++) {
        const i3 = i * 3;
        const vx = baseWindX + vels[i3]! * 0.35;
        const vy = vels[i3 + 1]! * vyMul;
        const vz = baseWindZ + vels[i3 + 2]! * 0.35;
        let x = arr[i3]! + vx * dt;
        let y = arr[i3 + 1]! + vy * dt;
        let z = arr[i3 + 2]! + vz * dt;

        if (wakeOn) {
          const dx = x - wakeX;
          const dy = y - wakeY;
          const dz = z - wakeZ;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq > 0.04 && dSq < 88.0) {
            const dist = Math.sqrt(dSq);
            const push = (1 - dist / 9.4) * wakePow;
            x += (dx / dist) * push;
            y += push * 0.45;
            z += (dz / dist) * push;
          }
        }

        const cdx = x - camX;
        const cdy = y - camY;
        const cdz = z - camZ;
        if (cdx * cdx + cdy * cdy + cdz * cdz < 18.0) {
          x += windDirX * 12.0 + (cdx >= 0 ? 5.0 : -5.0);
          z += windDirZ * 12.0 + (cdz >= 0 ? 5.0 : -5.0);
        }

        if (y < minY) y = maxY;
        if (x > maxX) x -= span;
        else if (x < minX) x += span;
        if (z > maxZ) z -= span;
        else if (z < minZ) z += span;

        arr[i3] = x;
        arr[i3 + 1] = y;
        arr[i3 + 2] = z;
      }
      positions.needsUpdate = true;
    }
    this.activeSnowVisibleCount = visibleCount;

    // Lake ice fragment dust + twinkle modulation driven by weather sparkle scale
    if (this.lakeIceDust && this.envParticlesVisible) {
      const sparkle = weather ? weather.iceSparkleScale : 1.0;
      this.lakeIceDust.material.opacity = Math.min(0.85, (0.34 + 0.16 * Math.sin(elapsedSeconds * 3.1)) * sparkle);
      const pAttr = this.lakeIceDust.geometry.attributes['position'];
      if (pAttr) {
        const cx = ALPINE_WORLD_CONFIG.lakeCenterX;
        const rx = ALPINE_WORLD_CONFIG.lakeRadiusX * 0.92;
        const driftX = windDirX * Math.max(1.8, windSpeed * 0.45) * dt;
        for (let i = 0; i < pAttr.count; i++) {
          let x = pAttr.getX(i) + driftX;
          if (x > cx + rx) x -= rx * 2;
          if (x < cx - rx) x += rx * 2;
          pAttr.setX(i, x);
        }
        pAttr.needsUpdate = true;
      }
    }

    // Distant mountain ridge snow-gust ribbons sweeping across high alpine peaks
    if (this.ridgeGustRibbons.length > 0 && this.envParticlesVisible) {
      const gustAlpha = weather
        ? Math.min(0.36, Math.max(0.0, (weather.accumulationAmount * 0.24 + (weather.isGusting ? 0.10 : 0.0)) * gustFactor))
        : 0.06;
      for (const r of this.ridgeGustRibbons) {
        r.mesh.material.opacity = gustAlpha;
        r.mesh.visible = gustAlpha > 0.015;
        if (!r.mesh.visible) continue;
        const drift = ((elapsedSeconds * windSpeed * r.speedScale + r.phase * 140) % 420) - 210;
        r.mesh.position.set(
          r.baseX + windDirX * drift,
          r.baseY + Math.sin(elapsedSeconds * 0.5 + r.phase) * 4.5,
          r.baseZ + windDirZ * drift,
        );
      }
    }
  }

  public getActivePreset(): AtmospherePreset {
    return this.activePreset;
  }

  public getActiveProfile(): GraphicsProfile {
    return this.activeProfile;
  }

  public dispose(): void {
    this.atmosphere.dispose();
    this.shadows.dispose();
    this.innerTerrainMesh.geometry.dispose();
    this.innerTerrainMaterial.dispose();
    this.outerTerrainMesh.geometry.dispose();
    this.outerTerrainMaterial.dispose();
    this.trackBuild.dispose();
    this.frozenLake.dispose();
    this.props.dispose();
    this.mist.dispose();

    this.clearSnowLayers();
    this.clearLakeIceDust();
    this.clearRidgeGustRibbons();
    this.snowTexture?.dispose();
    this.snowTexture = null;
  }

  private clearRidgeGustRibbons(): void {
    for (const r of this.ridgeGustRibbons) {
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    this.ridgeGustRibbons.length = 0;
  }

  private rebuildRidgeGustRibbons(count: number): void {
    this.clearRidgeGustRibbons();
    if (count <= 0) return;
    if (!this.snowTexture) this.snowTexture = this.createSoftSnowTexture();

    const anchors: ReadonlyArray<[number, number, number, number]> = [
      [-180, 68, -260, 1.8],
      [160, 74, -290, 2.1],
      [-320, 62, 40, 1.6],
      [290, 58, -110, 2.3],
      [-40, 88, -360, 1.9],
      [220, 64, 150, 1.5],
    ];
    for (let i = 0; i < Math.min(count, anchors.length); i++) {
      const [bx, by, bz, sp] = anchors[i]!;
      const geo = new THREE.PlaneGeometry(240, 44);
      const mat = new THREE.MeshBasicMaterial({
        color: '#ddeeff',
        map: this.snowTexture,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(bx, by, bz);
      mesh.rotation.y = 0.25 + i * 0.35;
      mesh.renderOrder = 4;
      mesh.name = `RidgeSnowGustRibbon_${i}`;
      mesh.visible = this.envParticlesVisible;
      this.scene.add(mesh);
      this.ridgeGustRibbons.push({
        mesh,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speedScale: sp,
        phase: i * 1.13,
      });
    }
  }

  private clearLakeIceDust(): void {
    if (!this.lakeIceDust) return;
    this.scene.remove(this.lakeIceDust);
    this.lakeIceDust.geometry.dispose();
    this.lakeIceDust.material.dispose();
    this.lakeIceDust = null;
    this.lakeIceDustCount = 0;
  }

  private rebuildLakeIceDust(count: number): void {
    this.clearLakeIceDust();
    this.lakeIceDustCount = count;
    if (count <= 0) return;
    if (!this.snowTexture) this.snowTexture = this.createSoftSnowTexture();

    const pos = new Float32Array(count * 3);
    let seed = 8812341;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * 0.9;
      pos[i * 3] = ALPINE_WORLD_CONFIG.lakeCenterX + Math.cos(ang) * ALPINE_WORLD_CONFIG.lakeRadiusX * rad;
      pos[i * 3 + 1] = ALPINE_WORLD_CONFIG.lakeLevel + 0.18 + rand() * 3.8;
      pos[i * 3 + 2] = ALPINE_WORLD_CONFIG.lakeCenterZ + Math.sin(ang) * ALPINE_WORLD_CONFIG.lakeRadiusZ * rad;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ccf2ff',
      map: this.snowTexture,
      size: 0.34,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.name = 'LakeIceFragmentDust';
    pts.visible = this.envParticlesVisible;
    this.scene.add(pts);
    this.lakeIceDust = pts;
  }

  private computeSnowBudget(profile: GraphicsProfile): number {
    return WEATHER_QUALITY_BUDGETS[profile.id].maxSnowParticles;
  }

  private clearSnowLayers(): void {
    for (const layer of this.snowLayers) {
      this.scene.remove(layer.points);
      layer.points.geometry.dispose();
      layer.points.material.dispose();
    }
    this.snowLayers.length = 0;
  }

  private rebuildSnowParticles(totalCount: number): void {
    this.clearSnowLayers();
    this.currentSnowCount = totalCount;
    if (totalCount <= 0) return;

    if (!this.snowTexture) {
      this.snowTexture = this.createSoftSnowTexture();
    }

    // 3 parallax depth/size tiers reduce overdraw while creating rich 3D blowing snow volume.
    const layerDefs = [
      { share: 0.52, size: 0.42, opacity: 0.40, radiusXZ: 155, topY: 54, bottomY: -28, windScale: 0.85, color: '#dcecff' },
      { share: 0.36, size: 0.58, opacity: 0.46, radiusXZ: 98, topY: 36, bottomY: -20, windScale: 1.15, color: '#f0f7ff' },
      { share: 0.12, size: 0.72, opacity: 0.28, radiusXZ: 52, topY: 22, bottomY: -14, windScale: 1.55, color: '#ffffff' },
    ];

    let seed = 4201337;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    for (let li = 0; li < layerDefs.length; li++) {
      const def = layerDefs[li]!;
      const count = Math.max(12, Math.round(totalCount * def.share));
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);

      for (let i = 0; i < count; i++) {
        positions[i * 3] = (rand() - 0.5) * def.radiusXZ * 2;
        positions[i * 3 + 1] = def.bottomY + rand() * (def.topY - def.bottomY);
        positions[i * 3 + 2] = (rand() - 0.5) * def.radiusXZ * 2;

        // Prevailing cross-valley wind (+X, slight +Z) with gentle terminal fall velocity.
        velocities[i * 3] = 3.6 + rand() * 3.2;
        velocities[i * 3 + 1] = -(1.1 + rand() * 1.45);
        velocities[i * 3 + 2] = 0.4 + (rand() - 0.5) * 1.6;
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const material = new THREE.PointsMaterial({
        color: def.color,
        map: this.snowTexture,
        size: def.size,
        transparent: true,
        opacity: Math.min(0.95, def.opacity * this.snowIntensityScale),
        depthWrite: false,
        alphaTest: 0.02,
        sizeAttenuation: true,
      });

      const points = new THREE.Points(geometry, material);
      points.name = `AlpineDriftingSnowLayer_${li}`;
      points.frustumCulled = false;
      this.scene.add(points);

      this.snowLayers.push({
        points,
        velocities,
        radiusXZ: def.radiusXZ,
        topY: def.topY,
        bottomY: def.bottomY,
        windScale: def.windScale,
        baseSize: def.size,
        baseOpacity: def.opacity,
        maxCount: count,
      });
    }
  }

  private createSoftSnowTexture(): THREE.CanvasTexture {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.35, 'rgba(240, 248, 255, 0.72)');
      grad.addColorStop(0.75, 'rgba(220, 238, 255, 0.16)');
      grad.addColorStop(1.0, 'rgba(220, 238, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }
}
