import * as THREE from 'three';
import {
  computeDisplayMetrics,
  type ComputedDisplayMetrics,
  type ResolutionPresetId,
} from '@/config/displayConfig';
import { AIRacingManager, type AITelemetrySummary } from '@/ai/AIRacingManager';
import { AssetPipeline } from '@/assets/AssetPipeline';
import { VehicleAudioSystem } from '@/audio/VehicleAudioSystem';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import {
  ATMOSPHERE_PRESETS,
  type AtmospherePreset,
  type TimeOfDayPresetId,
} from '@/config/environmentConfig';
import type { WeatherStateId } from '@/config/weatherConfig';
import { WeatherSystem, type WeatherTelemetry } from '@/environment/WeatherSystem';
import {
  AI_LIMITS_BY_TIER,
  buildStartingGridSlots,
  type RaceConfig,
} from '@/config/raceConfig';
import type { GraphicsProfile, QualityTier } from '@/config/graphicsProfiles';
import type { GameSettings } from '@/config/settingsConfig';
import {
  getDefaultCustomization,
  type VehicleCustomization,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import { VFX_QUALITY_BUDGETS, type VfxToggles } from '@/config/vfxConfig';
import { ProgressionManager } from '@/progression/ProgressionManager';
import { SAVE_STORAGE_KEY, exportSaveJson, importSaveJson, type SaveDataV1 } from '@/progression/SaveSystem';
import { DisposableRegistry } from '@/core/Disposable';
import { TireTrackSystem, type TireTrackTelemetry } from '@/effects/TireTrackSystem';
import { VehicleVfxManager, type VfxTelemetry } from '@/effects/VehicleVfxManager';
import { EngineError, normalizeError } from '@/core/errors';
import { EventBus } from '@/core/EventBus';
import { GameLoop } from '@/core/GameLoop';
import { Logger } from '@/core/Logger';
import { PerformanceMonitor, type PerformanceSnapshot } from '@/core/PerformanceMonitor';
import {
  CameraController,
  type CameraPresetId,
  type DriveCameraMode,
} from '@/engine/CameraController';
import { AlpineWorldScene, type WorldTelemetry } from '@/environment/AlpineWorldScene';
import { InputController, type VehicleInputState } from '@/gameplay/InputController';
import { LapTracker, type LapTelemetry } from '@/gameplay/LapTracker';
import {
  RaceManager,
  type RacerStandingInput,
  type RaceTelemetry,
} from '@/gameplay/RaceManager';
import { PhysicsEngine } from '@/physics/PhysicsEngine';
import type { NearestOpponentHud } from '@/ui/DrivingHud';
import { VEHICLE_CONFIG } from '@/config/vehicleConfig';
import { VehiclePhysics, type RecoveryResult, type VehicleTelemetry } from '@/physics/VehiclePhysics';
import { detectGraphicsCapabilities } from '@/rendering/CapabilityDetector';
import { PostProcessingPipeline } from '@/rendering/PostProcessingPipeline';
import { QualityManager } from '@/rendering/QualityManager';
import type {
  GraphicsCapabilities,
  QualityChangeEvent,
  RenderPipelineStatus,
} from '@/rendering/types';
import { WebGL2Backend } from '@/rendering/WebGL2Backend';
import { RallyTruckModel } from '@/vehicles/RallyTruckModel';

export type EngineLifecycleState = 'idle' | 'initializing' | 'running' | 'context-lost' | 'error' | 'disposed';

export interface EngineEvents {
  stateChange: { state: EngineLifecycleState; error?: EngineError };
  loadProgress: { percent: number; stage: string };
  qualityChange: { profile: GraphicsProfile; event: QualityChangeEvent; dynamicScale: number };
  atmosphereChange: { presetId: TimeOfDayPresetId };
  cameraPresetChange: { presetId: CameraPresetId };
  displayChange: { display: ComputedDisplayMetrics; isFullscreen: boolean };
  saveChange: { save: SaveDataV1 };
  achievementUnlocked: { titles: string[] };
  vehicleRecovered: { message: string; source: 'manual' | 'hud' | 'auto'; usedFallback: boolean };
  telemetry: {
    perf: PerformanceSnapshot;
    pipeline: RenderPipelineStatus;
    pixelRatio: number;
    dynamicScale: number;
    tier: QualityTier;
    viewport: { width: number; height: number };
    display: ComputedDisplayMetrics;
    isFullscreen: boolean;
    world: WorldTelemetry;
    weather: WeatherTelemetry;
    vehicle: VehicleTelemetry | null;
    vfx: VfxTelemetry | null;
    tireTracks: TireTrackTelemetry | null;
    lap: LapTelemetry | null;
    race: RaceTelemetry;
    ai: AITelemetrySummary;
    nearestOpponent: NearestOpponentHud | null;
    driveCameraMode: DriveCameraMode;
    paused: boolean;
  };
}

export interface EngineSnapshot {
  state: EngineLifecycleState;
  capabilities: GraphicsCapabilities;
  activeTier: QualityTier;
  autoAdjustEnabled: boolean;
  dynamicScale: number;
  atmospherePresetId: TimeOfDayPresetId;
  cameraPresetId: CameraPresetId;
  driveCameraMode: DriveCameraMode;
  paused: boolean;
  headlightsOn: boolean;
  audioEnabled: boolean;
  physicsDebugVisible: boolean;
  exposureOffset: number;
  pipeline: RenderPipelineStatus;
  world: WorldTelemetry;
  weather: WeatherTelemetry;
  vehicle: VehicleTelemetry | null;
  vfx: VfxTelemetry | null;
  tireTracks: TireTrackTelemetry | null;
  lap: LapTelemetry | null;
  race: RaceTelemetry;
  ai: AITelemetrySummary;
  nearestOpponent: NearestOpponentHud | null;
  performance: PerformanceSnapshot;
  viewport: { width: number; height: number; pixelRatio: number };
  display: ComputedDisplayMetrics;
  isFullscreen: boolean;
  physics: { initialized: boolean; gravityY: number; bodyCount: number };
  assetDecoders: { meshopt: boolean; ktx2: boolean };
}

/**
 * Primary orchestrator for ICEBOUND — Extreme Ice Racing.
 * Coordinates rendering backend, capability detection, quality scaling,
 * post-processing, lighting, foundation scene, performance telemetry, and loop.
 */
export class GameEngine {
  public readonly events = new EventBus<EngineEvents>();
  public readonly logger = new Logger('info');

  private readonly container: HTMLElement;
  private readonly disposables = new DisposableRegistry();
  private readonly perfMonitor = new PerformanceMonitor(ENGINE_CONFIG.performance.sampleWindowSize);
  private readonly physics: PhysicsEngine;

  private state: EngineLifecycleState = 'idle';
  private capabilities: GraphicsCapabilities | null = null;
  private backend: WebGL2Backend | null = null;
  private qualityManager: QualityManager | null = null;
  private cameraController: CameraController | null = null;
  private worldScene: AlpineWorldScene | null = null;
  private vehiclePhysics: VehiclePhysics | null = null;
  private vehicleModel: RallyTruckModel | null = null;
  private vfxManager: VehicleVfxManager | null = null;
  private tireTracks: TireTrackSystem | null = null;
  private inputController: InputController | null = null;
  private lapTracker: LapTracker | null = null;
  private raceManager = new RaceManager();
  private aiManager: AIRacingManager | null = null;
  private audioSystem: VehicleAudioSystem | null = null;
  private readonly progression: ProgressionManager;
  private readonly hadPersistedSave: boolean;
  private readonly startInFreeRun: boolean;
  private raceElapsedSec = 0;
  private lastRecordedRaceState = 'LOADING';
  private playerCollisionCount = 0;
  private wasPlayerColliding = false;
  private recoveryCooldownSec = 0;
  private activeHubOpen = false;
  private postProcessing: PostProcessingPipeline | null = null;
  private assetPipeline: AssetPipeline | null = null;
  private gameLoop: GameLoop | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private atmospherePresetId: TimeOfDayPresetId = 'golden-sunset';
  private atmoFromPreset: AtmospherePreset = ATMOSPHERE_PRESETS['golden-sunset'];
  private atmoToPreset: AtmospherePreset = ATMOSPHERE_PRESETS['golden-sunset'];
  private atmoBlendProgress = 1.0;
  private atmoTransitionDurationSec = 4.5;
  private atmoLastRebakeBucket = 4;
  private readonly weather = new WeatherSystem('light-snow');
  private userExposureOffset = 0;
  private resolutionPresetId: ResolutionPresetId = 'auto';
  private userRenderScale = 1.0;
  private containerWidth = 1280;
  private containerHeight = 720;
  private displayMetrics: ComputedDisplayMetrics | null = null;
  private isFullscreen = false;
  private paused = false;
  private headlightsOn = true;
  private physicsDebugVisible = false;
  private lastTelemetryEmitTime = 0;
  private readonly interpPosScratch = new THREE.Vector3();
  private readonly interpQuatScratch = new THREE.Quaternion();
  private readonly fwdScratch = new THREE.Vector3();
  private readonly spawnQuatScratch = new THREE.Quaternion();
  private readonly spawnPosScratch = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(container: HTMLElement) {
    this.container = container;
    this.physics = new PhysicsEngine(this.logger);
    this.disposables.add(this.physics);
    this.hadPersistedSave =
      typeof localStorage !== 'undefined' && localStorage.getItem(SAVE_STORAGE_KEY) !== null;
    this.progression = new ProgressionManager();
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    this.startInFreeRun = params?.get('freerun') === '1';
  }

  public getState(): EngineLifecycleState {
    return this.state;
  }

  public async initialize(): Promise<EngineSnapshot> {
    if (this.state !== 'idle') {
      throw new EngineError('RENDERER_INIT_FAILED', `Engine cannot initialize from state "${this.state}".`);
    }

    this.setState('initializing');
    this.emitProgress(8, 'Probing WebGL2 & GPU capabilities');

    try {
      const capabilities = detectGraphicsCapabilities();
      this.capabilities = capabilities;

      if (!capabilities.webgl2Supported) {
        throw new EngineError(
          'WEBGL2_UNSUPPORTED',
          'WebGL2 is required to run ICEBOUND — Extreme Ice Racing.',
          { recoverable: false },
        );
      }

      this.logger.info('Engine', 'Capabilities detected.', {
        renderer: capabilities.renderer,
        debugInfoExposed: capabilities.debugRendererInfoExposed,
        classification: capabilities.classification,
        recommendedTier: capabilities.recommendedTier,
        maxTextureSize: capabilities.maxTextureSize,
        floatColorBufferSupported: capabilities.floatColorBufferSupported,
      });

      this.emitProgress(24, `Initializing WebGL2 backend (${capabilities.recommendedTier})`);

      const savedData = this.progression.getData();
      const initialTier = this.hadPersistedSave
        ? savedData.settings.qualityTier
        : capabilities.recommendedTier;
      if (!this.hadPersistedSave) {
        savedData.settings.qualityTier = capabilities.recommendedTier;
      }
      const qualityManager = new QualityManager(initialTier, !this.hadPersistedSave);
      this.qualityManager = qualityManager;
      const initialProfile = qualityManager.getProfile();

      const backend = new WebGL2Backend({
        container: this.container,
        profile: initialProfile,
        logger: this.logger,
      });
      this.backend = backend;
      this.disposables.add(backend);

      backend.setContextLostHandlers(
        () => {
          this.gameLoop?.stop();
          this.setState(
            'context-lost',
            new EngineError('CONTEXT_LOST', 'WebGL2 graphics context was lost. Waiting for recovery.', {
              recoverable: true,
            }),
          );
        },
        () => {
          this.setState('running');
          this.gameLoop?.start();
        },
      );

      this.emitProgress(45, 'Configuring asset pipeline (GLTF / Meshopt / KTX2)');
      const assetPipeline = new AssetPipeline(backend.renderer, this.logger);
      this.assetPipeline = assetPipeline;
      this.disposables.add(assetPipeline);

      this.emitProgress(55, 'Generating alpine valley, track spline & frozen lake');
      const preset = ATMOSPHERE_PRESETS[this.atmospherePresetId];
      const aspect = backend.width / Math.max(1, backend.height);
      const cameraController = new CameraController(aspect, backend.canvas);
      this.cameraController = cameraController;
      this.disposables.add(cameraController);

      const worldScene = new AlpineWorldScene(
        backend.renderer,
        cameraController.camera,
        preset,
        initialProfile,
      );
      this.worldScene = worldScene;
      this.disposables.add(worldScene);

      this.emitProgress(70, 'Initializing Rapier 3D vehicle physics & APEX-X truck');
      const vehiclePhysics = new VehiclePhysics(
        this.physics,
        worldScene.trackSpline,
        worldScene.terrain,
        worldScene.colliders,
      );
      await vehiclePhysics.initialize();
      this.vehiclePhysics = vehiclePhysics;
      this.disposables.add(vehiclePhysics);

      const selectedVariant = savedData.selectedVehicleId;
      const selectedCustom = savedData.customizationsByVehicle[selectedVariant] ?? getDefaultCustomization(selectedVariant);
      vehiclePhysics.applyVehicleVariant(selectedVariant);
      const vehicleModel = new RallyTruckModel(
        worldScene.getHeadlightRigSpec(),
        (mat) => worldScene.shadows.setupMaterial(mat),
        undefined,
        { variantId: selectedVariant, customization: selectedCustom },
      );
      this.vehicleModel = vehicleModel;
      worldScene.scene.add(vehicleModel.root);
      worldScene.scene.add(vehiclePhysics.debugGroup);
      // Dispose whichever variant model is currently active (avoids retaining swapped-out refs).
      this.disposables.add(() => this.vehicleModel?.dispose());

      // Snap initial visual state to spawned truck and settle one brief step.
      const idleInput: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitroRequested: false };
      for (let i = 0; i < 4; i++) vehiclePhysics.step(ENGINE_CONFIG.loop.fixedDeltaSeconds, idleInput);
      vehicleModel.applyState(vehiclePhysics.getVisualState(1, this.headlightsOn));

      // M6 pooled VFX manager (snow spray, drift trails, nitro flames/light/heat, headlight cones)
      const vfxBudget = VFX_QUALITY_BUDGETS[initialProfile.id];
      const vfxManager = new VehicleVfxManager(
        vehicleModel,
        initialProfile.id,
        preset,
        backend.pixelRatio,
      );
      this.vfxManager = vfxManager;
      worldScene.scene.add(vfxManager.worldGroup);
      this.disposables.add(vfxManager);

      // M6 bounded GPU ring-buffer tire-track ribbon mesh (4 wheel lanes in 1 draw call)
      const tireTracks = new TireTrackSystem(
        vfxBudget.tireTrackSegmentsPerWheel,
        vfxBudget.tireTrackFadeSeconds,
        vfxBudget.tireTrackMinStepMeters,
        0.42,
      );
      this.tireTracks = tireTracks;
      worldScene.scene.add(tireTracks.mesh);
      this.disposables.add(tireTracks);

      const lapTracker = new LapTracker(worldScene.trackSpline);
      this.lapTracker = lapTracker;

      // M7 AI Racing Manager (starts clean in free-run Time Trial so M1-M6 stay uncluttered)
      const aiManager = new AIRacingManager(
        this.physics,
        worldScene.trackSpline,
        worldScene.terrain,
        worldScene.getHeadlightRigSpec(),
        (mat) => worldScene.shadows.setupMaterial(mat),
      );
      this.aiManager = aiManager;
      worldScene.scene.add(aiManager.group);
      this.disposables.add(aiManager);
      if (this.startInFreeRun) {
        this.raceManager.enterFreeRunTimeTrial();
        this.activeHubOpen = false;
      } else {
        this.raceManager.openMenu();
        this.activeHubOpen = true;
      }
      this.lastRecordedRaceState = this.raceManager.getState();

      const audioSystem = new VehicleAudioSystem();
      audioSystem.setVolumes(
        savedData.settings.masterVolume,
        savedData.settings.engineVolume,
        savedData.settings.effectsVolume,
        savedData.settings.musicVolume,
      );
      this.audioSystem = audioSystem;
      this.disposables.add(audioSystem);

      worldScene.setSnowIntensityScale(savedData.settings.snowIntensity);
      this.resolutionPresetId = savedData.settings.resolutionPreset;
      this.userRenderScale = savedData.settings.renderScale;

      if (!this.startInFreeRun) {
        const vt0 = vehiclePhysics.getTelemetry();
        this.cameraController?.setShowcaseMode('menu', new THREE.Vector3(vt0.position.x, vt0.position.y, vt0.position.z), 0);
      }

      const inputController = new InputController({
        onResetVehicle: () => this.recoverPlayerVehicle('manual'),
        onCycleCamera: () => this.cycleDriveCamera(),
        onTogglePause: () => this.togglePause(),
        onToggleHeadlights: () => this.toggleHeadlights(),
        onToggleAudio: () => void this.toggleAudio(),
      });
      this.inputController = inputController;
      this.disposables.add(() => inputController.dispose());

      this.emitProgress(84, 'Building HDR post-processing pipeline');
      const postProcessing = new PostProcessingPipeline({
        renderer: backend.renderer,
        scene: worldScene.scene,
        camera: cameraController.camera,
        capabilities,
        logger: this.logger,
        profile: initialProfile,
        width: backend.width,
        height: backend.height,
        pixelRatio: backend.pixelRatio,
      });
      this.postProcessing = postProcessing;
      this.postProcessing.applyAtmosphere(preset);
      this.disposables.add(postProcessing);

      this.applyEffectiveExposure();

      // Initialize exact display vs internal render resolution before first frame.
      const initRect = this.container.getBoundingClientRect();
      this.containerWidth = Math.max(320, Math.round(initRect.width || 1280));
      this.containerHeight = Math.max(180, Math.round(initRect.height || 720));
      this.applyDisplaySettings();

      const fullscreenHandler = () => {
        this.isFullscreen = document.fullscreenElement !== null;
        if (this.displayMetrics) {
          this.events.emit('displayChange', {
            display: this.displayMetrics,
            isFullscreen: this.isFullscreen,
          });
        }
      };
      document.addEventListener('fullscreenchange', fullscreenHandler);
      this.disposables.add(() => document.removeEventListener('fullscreenchange', fullscreenHandler));

      // Wire quality profile transitions.
      const unsubQuality = qualityManager.subscribe((profile, event) => {
        this.applyQualityProfile(profile, event);
      });
      this.disposables.add(unsubQuality);

      // Responsive viewport resize handling.
      const resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        this.handleResize(entry.contentRect.width, entry.contentRect.height);
      });
      resizeObserver.observe(this.container);
      this.resizeObserver = resizeObserver;
      this.disposables.add(() => this.resizeObserver?.disconnect());

      const windowResizeHandler = () => {
        const rect = this.container.getBoundingClientRect();
        this.handleResize(rect.width, rect.height);
      };
      window.addEventListener('resize', windowResizeHandler);
      this.disposables.add(() => window.removeEventListener('resize', windowResizeHandler));

      // Fixed-step loop driving real Rapier 3D raycast vehicle physics, AI & race rules.
      const loop = new GameLoop(
        {
          onFixedUpdate: (fixedDt) => {
            this.stepSimulation(fixedDt);
          },
          onRender: (frameDt, elapsedSeconds, alpha) => {
            this.renderFrame(frameDt, elapsedSeconds, alpha);
          },
          onError: (err) => {
            const engineErr = normalizeError(err);
            this.logger.error('GameLoop', engineErr.message, engineErr);
            this.setState('error', engineErr);
          },
        },
        ENGINE_CONFIG.loop,
      );
      this.gameLoop = loop;
      loop.setFrameRateCap(savedData.settings.frameRateCap);
      this.disposables.add(() => loop.stop());

      // Warm up one synchronous frame before fading out loading overlay.
      this.emitProgress(96, 'Rendering initial frame');
      this.renderFrame(ENGINE_CONFIG.loop.fixedDeltaSeconds, 0, 1);

      this.inputController?.setEnabled(this.startInFreeRun);
      this.emitProgress(100, 'Ready');
      this.setState('running');
      loop.start();

      return this.getSnapshot();
    } catch (rawError) {
      const error = normalizeError(rawError, 'RENDERER_INIT_FAILED');
      this.logger.error('Engine', error.message, error);
      this.setState('error', error);
      throw error;
    }
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityManager?.setTier(tier, 'manual', `Manual selection: ${tier}`);
  }

  public setAutoAdjustEnabled(enabled: boolean): void {
    this.qualityManager?.setAutoAdjustEnabled(enabled);
  }

  public setAtmospherePreset(presetId: TimeOfDayPresetId): void {
    if (!this.worldScene || !this.qualityManager) return;
    this.atmospherePresetId = presetId;
    const preset = ATMOSPHERE_PRESETS[presetId];
    this.atmoFromPreset = preset;
    this.atmoToPreset = preset;
    this.atmoBlendProgress = 1.0;
    this.atmoLastRebakeBucket = 4;
    this.worldScene.applyAtmosphere(preset, this.qualityManager.getProfile());
    this.vfxManager?.applyAtmosphere(preset);
    this.postProcessing?.applyAtmosphere(preset);
    this.applyEffectiveExposure();
    this.events.emit('atmosphereChange', { presetId });
    this.logger.info('Engine', `Atmosphere preset changed to ${presetId}.`);
  }

  public setAtmosphereSmooth(presetId: TimeOfDayPresetId, durationSec = 4.5): void {
    if (!this.worldScene || !this.qualityManager) return;
    const next = ATMOSPHERE_PRESETS[presetId];
    if (!next) return;
    if (presetId === this.atmoToPreset.id && this.atmoBlendProgress >= 0.999) return;
    this.atmoFromPreset = this.atmoToPreset;
    this.atmoToPreset = next;
    this.atmospherePresetId = presetId;
    this.atmoBlendProgress = 0.0;
    this.atmoTransitionDurationSec = Math.max(0.5, Math.min(20, durationSec));
    this.atmoLastRebakeBucket = -1;
    this.events.emit('atmosphereChange', { presetId });
  }

  public setWeather(stateId: WeatherStateId, instant = false, durationSec = 6.0): void {
    this.weather.setTargetWeather(stateId, instant, durationSec);
    if (instant && this.worldScene && this.qualityManager) {
      const ws = this.weather.step(0, 0);
      this.vehiclePhysics?.setWeatherModifiers(ws.gripScale, ws.powderDragScale);
      this.worldScene.shadows.applyWeatherAndBlend(
        this.atmoFromPreset,
        this.atmoToPreset,
        this.atmoBlendProgress,
        this.qualityManager.getProfile(),
        ws.fogDensityScale,
        ws.sunIntensityScale,
        ws.hemiIntensityScale,
        ws.fogHazeBlend,
      );
      this.worldScene.atmosphere.applyBlendedPreset(
        this.atmoFromPreset,
        this.atmoToPreset,
        this.atmoBlendProgress,
        ws.fogHazeBlend,
        false,
      );
      this.worldScene.mist.setWeatherOpacityScale(ws.mistOpacityScale);
      this.postProcessing?.setGodRayWeatherScale(ws.godRayScale);
    }
    this.logger.info('Weather', `Weather target set to ${stateId} (${instant ? 'instant' : `${durationSec}s transition`}).`);
  }

  public setWeatherAutoCycle(enabled: boolean, intervalSec = 32): void {
    this.weather.setAutoCycle(enabled, intervalSec);
  }

  public getWeatherTelemetry(): WeatherTelemetry {
    return this.weather.getTelemetry();
  }

  public setCameraPreset(presetId: CameraPresetId): void {
    if (!this.cameraController) return;
    if (presetId === 'mat-glacier' && this.worldScene) {
      const anchor = this.worldScene.props.getShowcaseAnchor('glacier');
      if (anchor) {
        const sun = this.worldScene.atmosphere.sunDirection;
        // Position camera opposite the sun vector to showcase true glacier backlighting & SSS.
        this.cameraController.setPose(
          presetId,
          [anchor.x - sun.x * 22, anchor.y + 8.5, anchor.z - sun.z * 22],
          [anchor.x, anchor.y + 5.2, anchor.z],
        );
        this.events.emit('cameraPresetChange', { presetId });
        return;
      }
    }
    if (presetId === 'mat-granite' && this.worldScene) {
      const anchor = this.worldScene.props.getShowcaseAnchor('rock');
      if (anchor) {
        this.cameraController.setPose(
          presetId,
          [anchor.x + 18, anchor.y + 6.5, anchor.z + 18],
          [anchor.x, anchor.y + 2.2, anchor.z],
        );
        this.events.emit('cameraPresetChange', { presetId });
        return;
      }
    }
    this.cameraController.setPreset(presetId);
    this.events.emit('cameraPresetChange', { presetId });
  }

  public setExposureOffset(offset: number): void {
    this.userExposureOffset = Math.max(-1.0, Math.min(1.0, offset));
    this.applyEffectiveExposure();
  }

  public setResolutionPreset(presetId: ResolutionPresetId): void {
    this.resolutionPresetId = presetId;
    this.applyDisplaySettings();
    this.logger.info('Display', `Resolution preset set to ${presetId}.`, this.displayMetrics);
  }

  public setRenderScale(scale: number): void {
    this.userRenderScale = Math.max(0.5, Math.min(1.0, Number.isFinite(scale) ? scale : 1.0));
    this.applyDisplaySettings();
  }

  public async toggleFullscreen(): Promise<boolean> {
    if (typeof document === 'undefined') return false;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        this.isFullscreen = false;
      } else {
        const root = document.getElementById('app') ?? document.documentElement;
        await root.requestFullscreen();
        this.isFullscreen = true;
      }
      if (this.displayMetrics) {
        this.events.emit('displayChange', {
          display: this.displayMetrics,
          isFullscreen: this.isFullscreen,
        });
      }
      return this.isFullscreen;
    } catch (error) {
      this.logger.warn('Display', 'Fullscreen transition rejected by browser.', error);
      return this.isFullscreen;
    }
  }

  public resetCamera(): void {
    this.cameraController?.reset();
    this.events.emit('cameraPresetChange', { presetId: 'hero-valley' });
  }

  /**
   * Centralized, race-preserving player vehicle recovery invoked identically by
   * keyboard `R`, HUD `RESET (R)` button, and automatic rollover detection.
   * Never resets lap, timer, checkpoints, AI opponents, vehicle choice, or weather.
   */
  public recoverPlayerVehicle(
    source: 'manual' | 'hud' | 'auto' = 'manual',
    bypassCooldown = false,
  ): RecoveryResult | null {
    if (!this.vehiclePhysics || !this.vehiclePhysics.isReady) return null;

    const rState = this.raceManager.getState();
    if (this.paused || rState !== 'RACING') {
      return null;
    }

    if (!bypassCooldown && this.recoveryCooldownSec > 0) {
      if (source !== 'auto') {
        this.events.emit('vehicleRecovered', {
          message: `RECOVERY READY IN ${this.recoveryCooldownSec.toFixed(1)}s`,
          source,
          usedFallback: false,
        });
      }
      return null;
    }

    const result = this.vehiclePhysics.recoverToSafePose(
      this.aiManager?.getOpponentPositionsXZ() ?? [],
    );
    if (!result.ok) {
      this.events.emit('vehicleRecovered', {
        message: 'RECOVERY BLOCKED — TRY AGAIN',
        source,
        usedFallback: true,
      });
      return result;
    }

    this.recoveryCooldownSec = VEHICLE_CONFIG.recovery.cooldownSeconds;
    this.wasPlayerColliding = false;
    this.vfxManager?.reset();
    this.vehicleModel?.applyState(this.vehiclePhysics.getVisualState(1, this.headlightsOn));
    this.cameraController?.snapToVehicle();

    const msg =
      result.reason === 'crowded-fallback'
        ? 'RECOVERED (CROWDED TRACK — CLEAR ZONE)'
        : source === 'auto'
          ? 'AUTO-RECOVERED ON TRACK'
          : 'VEHICLE RECOVERED';
    this.events.emit('vehicleRecovered', {
      message: msg,
      source,
      usedFallback: result.usedFallback,
    });
    this.logger.info('Recovery', msg, { source, position: result.position, reason: result.reason });
    return result;
  }

  public setVehicleOrientation(pitchRad: number, rollRad: number, yawRad: number): void {
    this.vehiclePhysics?.setChassisOrientation(pitchRad, rollRad, yawRad);
  }

  public getRecoveryDiagnostics() {
    return this.vehiclePhysics?.getRecoveryDiagnostics() ?? null;
  }

  public resetVehicle(toStart = true): void {
    if (!this.vehiclePhysics) return;
    if (toStart) {
      this.vehiclePhysics.resetToStart();
      this.lapTracker?.reset();
      this.recoveryCooldownSec = 0;
      this.vfxManager?.reset();
      this.tireTracks?.clear();
      this.cameraController?.snapToVehicle();
    } else {
      this.recoverPlayerVehicle('manual', true);
    }
  }

  public setVfxToggles(partial: Partial<VfxToggles>): void {
    this.vfxManager?.setToggles(partial);
    if (partial.tireTracks !== undefined) {
      this.tireTracks?.setEnabled(partial.tireTracks);
    }
    if (partial.envParticles !== undefined) {
      this.worldScene?.setEnvParticlesVisible(partial.envParticles);
    }
  }

  public setNitroAmount(amount: number): void {
    this.vehiclePhysics?.setNitroAmount(amount);
  }

  public clearTireTracks(): void {
    this.tireTracks?.clear();
  }

  public cycleDriveCamera(): DriveCameraMode {
    return this.cameraController?.cycleDriveMode() ?? 'chase-near';
  }

  public setDriveCameraMode(mode: DriveCameraMode): void {
    this.cameraController?.setDriveMode(mode);
  }

  public setOrbitPose(
    position: readonly [number, number, number],
    target: readonly [number, number, number],
  ): void {
    this.cameraController?.setPose('start-gate', position, target);
  }

  public togglePause(): boolean {
    const rState = this.raceManager.getState();
    if (rState === 'MENU' || rState === 'RESULTS') {
      return this.paused;
    }
    this.raceManager.togglePause();
    this.paused = this.raceManager.getState() === 'PAUSED';
    return this.paused;
  }

  public openRaceMenu(): void {
    this.paused = false;
    this.activeHubOpen = false;
    this.cameraController?.setShowcaseMode('none');
    this.raceManager.openMenu();
    this.inputController?.setEnabled(false);
  }

  public isFreeRunBoot(): boolean {
    return this.startInFreeRun;
  }

  public getSaveData(): SaveDataV1 {
    return this.progression.getData();
  }

  public setHubActive(mode: 'hidden' | 'menu' | 'garage'): void {
    this.activeHubOpen = mode !== 'hidden';
    if (mode !== 'hidden') {
      this.paused = false;
      this.raceManager.openMenu();
      this.inputController?.setEnabled(false);
      if (this.vehiclePhysics) {
        this.vehiclePhysics.getInterpolatedPose(1, this.interpPosScratch, this.interpQuatScratch);
        this.fwdScratch.set(0, 0, 1).applyQuaternion(this.interpQuatScratch);
        const yaw = Math.atan2(this.fwdScratch.x, this.fwdScratch.z);
        this.cameraController?.setShowcaseMode(mode, this.interpPosScratch, yaw);
      }
    } else {
      this.cameraController?.setShowcaseMode('none');
      this.cameraController?.setDriveMode(this.progression.getData().settings.cameraMode);
      this.cameraController?.snapToVehicle();
    }
  }

  public previewVehicle(variantId: VehicleVariantId, custom: VehicleCustomization): void {
    if (!this.worldScene || !this.vehiclePhysics) return;
    if (this.vehicleModel && this.vehicleModel.variantId === variantId) {
      this.vehicleModel.applyCustomization(custom);
      return;
    }
    const prev = this.vehicleModel;
    const next = new RallyTruckModel(
      this.worldScene.getHeadlightRigSpec(),
      (mat) => this.worldScene!.shadows.setupMaterial(mat),
      undefined,
      { variantId, customization: custom },
    );
    this.vehicleModel = next;
    this.worldScene.scene.add(next.root);
    next.applyState(this.vehiclePhysics.getVisualState(1, this.headlightsOn));
    this.vfxManager?.reattachToTruck(next);
    if (prev) {
      this.worldScene.scene.remove(prev.root);
      prev.dispose();
    }
  }

  public selectVehicle(variantId: VehicleVariantId): boolean {
    const ok = this.progression.selectVehicle(variantId);
    if (ok) {
      const save = this.progression.getData();
      this.vehiclePhysics?.applyVehicleVariant(variantId);
      this.previewVehicle(variantId, save.customizationsByVehicle[variantId]);
      this.events.emit('saveChange', { save });
    }
    return ok;
  }

  public applyVehicleVariant(variantId: VehicleVariantId): void {
    this.vehiclePhysics?.applyVehicleVariant(variantId);
  }

  public getActiveVehicleProfile() {
    return this.vehiclePhysics?.getVehicleProfile() ?? null;
  }

  public saveCustomization(variantId: VehicleVariantId, custom: VehicleCustomization): VehicleCustomization {
    const saved = this.progression.setCustomization(variantId, custom);
    this.previewVehicle(variantId, saved);
    this.events.emit('saveChange', { save: this.progression.getData() });
    return saved;
  }

  public applySettings(settings: GameSettings): void {
    this.progression.updateSettings(settings);
    this.audioSystem?.setVolumes(
      settings.masterVolume,
      settings.engineVolume,
      settings.effectsVolume,
      settings.musicVolume,
    );
    this.worldScene?.setSnowIntensityScale(settings.snowIntensity);
    if (this.qualityManager && this.qualityManager.getTier() !== settings.qualityTier) {
      this.qualityManager.setTier(settings.qualityTier, 'manual', `Settings: ${settings.qualityTier}`);
    }
    this.resolutionPresetId = settings.resolutionPreset;
    this.userRenderScale = settings.renderScale;
    this.gameLoop?.setFrameRateCap(settings.frameRateCap);
    this.applyDisplaySettings();
    this.events.emit('saveChange', { save: this.progression.getData() });
  }

  public setFrameRateCap(fps: 0 | 30 | 45 | 60): void {
    this.gameLoop?.setFrameRateCap(fps);
    const cur = this.progression.getData().settings;
    if (cur.frameRateCap !== fps) {
      this.progression.updateSettings({ ...cur, frameRateCap: fps });
    }
  }

  public getPacingInfo(capOverride?: number) {
    return (
      this.gameLoop?.getPacingInfo(capOverride) ?? {
        capFps: capOverride ?? this.progression.getData().settings.frameRateCap,
        detectedRefreshHz: 0,
        uniformForCap: true,
        note: 'Measuring display refresh rate...',
      }
    );
  }

  public exportSaveJson(): string {
    return exportSaveJson(this.progression.getData());
  }

  public importSaveJson(raw: string): boolean {
    const imported = importSaveJson(raw);
    if (!imported) return false;
    this.progression.replaceSave(imported);
    this.applySettings(imported.settings);
    this.previewVehicle(
      imported.selectedVehicleId,
      imported.customizationsByVehicle[imported.selectedVehicleId],
    );
    this.events.emit('saveChange', { save: imported });
    return true;
  }

  public playUiCue(kind: 'click' | 'select' | 'customize' | 'transition'): void {
    this.audioSystem?.playUiCue(kind);
  }

  public resumeFreeDrive(): void {
    this.paused = false;
    this.activeHubOpen = false;
    this.cameraController?.setShowcaseMode('none');
    this.aiManager?.clearOpponents();
    this.raceManager.enterFreeRunTimeTrial();
    this.cameraController?.setDriveMode(this.progression.getData().settings.cameraMode);
    this.inputController?.setEnabled(true);
    this.resetVehicle(true);
  }

  public startRace(config: Partial<RaceConfig>): void {
    if (!this.worldScene || !this.vehiclePhysics || !this.aiManager || !this.qualityManager) return;
    this.paused = false;
    this.activeHubOpen = false;
    this.cameraController?.setShowcaseMode('none');
    this.playerCollisionCount = 0;
    this.wasPlayerColliding = false;
    this.recoveryCooldownSec = 0;
    const tierCap = AI_LIMITS_BY_TIER[this.qualityManager.getTier()];
    const requestedAi = config.mode === 'time-trial' ? 0 : Math.min(tierCap, config.aiCount ?? 3);

    // Explicitly move out of any active state through MENU->GRID cleanly if needed.
    const st = this.raceManager.getState();
    if (st === 'RACING' || st === 'COUNTDOWN' || st === 'PAUSED' || st === 'FINISHED') {
      this.raceManager.openMenu();
    }
    const prepared = this.raceManager.prepareRace({ ...config, aiCount: requestedAi });
    if (!prepared) return;

    const totalRacers = 1 + (this.raceManager.getConfig().mode === 'time-trial' ? 0 : this.raceManager.getConfig().aiCount);
    const slots = buildStartingGridSlots(
      this.worldScene.trackSpline,
      totalRacers,
      (x, z) => this.worldScene!.terrain.getHeight(x, z),
    );

    // Place AI ahead/staggered so countdown & grid showcase show rivals right in front!
    const aiCount = totalRacers - 1;
    const aiSlots = slots.slice(0, aiCount);
    const playerSlot = slots[aiCount] ?? slots[0]!;

    // Pass dummy slot 0 offset so spawnOpponents uses indices 1..aiCount mapped to aiSlots.
    this.aiManager.spawnOpponents(aiCount, this.raceManager.getConfig().difficulty, [playerSlot, ...aiSlots]);

    const eqId = this.progression.getData().selectedVehicleId;
    const eqCustom = this.progression.getData().customizationsByVehicle[eqId];
    this.spawnQuatScratch.setFromAxisAngle(this.upAxis, playerSlot.yawRad);
    this.vehiclePhysics.applyVehicleVariant(eqId);
    this.previewVehicle(eqId, eqCustom);
    this.vehiclePhysics.resetToStart();
    this.spawnPosScratch.set(playerSlot.x, playerSlot.y + 1.62, playerSlot.z);
    this.vehiclePhysics.teleport(this.spawnPosScratch, this.spawnQuatScratch);
    this.lapTracker?.reset(false);
    this.vfxManager?.reset();
    this.tireTracks?.clear();
    this.cameraController?.setDriveMode(this.progression.getData().settings.cameraMode);
    this.cameraController?.snapToVehicle();

    this.inputController?.setEnabled(true);
    this.raceManager.beginCountdown();
    this.lastRecordedRaceState = this.raceManager.getState();
  }

  public restartRace(): void {
    const cfg = this.raceManager.getConfig();
    this.startRace(cfg);
  }

  public getCheckpoints(): Array<{ index: number; x: number; y: number; z: number }> {
    if (!this.worldScene) return [];
    return this.worldScene.trackSpline.checkpoints.map((cp) => ({
      index: cp.index,
      x: cp.position.x,
      y: cp.position.y,
      z: cp.position.z,
    }));
  }

  public stepRaceManual(steps: number, input: VehicleInputState): void {
    const dt = ENGINE_CONFIG.loop.fixedDeltaSeconds;
    for (let i = 0; i < steps; i++) {
      this.stepSimulation(dt, input);
    }
  }

  public toggleHeadlights(): boolean {
    this.headlightsOn = !this.headlightsOn;
    return this.headlightsOn;
  }

  public async toggleAudio(): Promise<boolean> {
    if (!this.audioSystem) return false;
    return this.audioSystem.toggle();
  }

  public setPhysicsDebugVisible(visible: boolean): void {
    this.physicsDebugVisible = visible;
    this.vehiclePhysics?.setDebugVisible(visible);
  }

  public setDriveInputOverride(state: Partial<VehicleInputState> | null): void {
    this.inputController?.setOverride(state);
  }

  public teleportVehicle(x: number, y: number, z: number, yawRad: number): void {
    if (!this.vehiclePhysics) return;
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
    this.vehiclePhysics.teleport(new THREE.Vector3(x, y, z), quat);
    this.cameraController?.snapToVehicle();
  }

  public stepPhysicsManual(steps: number, input: VehicleInputState): void {
    if (!this.vehiclePhysics) return;
    const dt = ENGINE_CONFIG.loop.fixedDeltaSeconds;
    for (let i = 0; i < steps; i++) {
      this.vehiclePhysics.step(dt, input);
    }
  }

  public getSnapshot(): EngineSnapshot {
    if (!this.capabilities || !this.qualityManager || !this.backend || !this.postProcessing || !this.worldScene || !this.cameraController || !this.displayMetrics) {
      throw new EngineError('RENDERER_INIT_FAILED', 'Engine snapshot requested before initialization.');
    }

    return {
      state: this.state,
      capabilities: this.capabilities,
      activeTier: this.qualityManager.getTier(),
      autoAdjustEnabled: this.qualityManager.isAutoAdjustEnabled(),
      dynamicScale: this.qualityManager.getDynamicScale(),
      atmospherePresetId: this.atmospherePresetId,
      cameraPresetId: this.cameraController.getActivePresetId(),
      driveCameraMode: this.cameraController.getDriveMode(),
      paused: this.paused,
      headlightsOn: this.headlightsOn,
      audioEnabled: this.audioSystem?.isEnabled() ?? false,
      physicsDebugVisible: this.physicsDebugVisible,
      exposureOffset: this.userExposureOffset,
      pipeline: this.postProcessing.getStatus(),
      world: this.worldScene.getTelemetry(),
      weather: this.weather.getTelemetry(),
      vehicle: this.vehiclePhysics?.getTelemetry() ?? null,
      vfx: this.vfxManager?.getTelemetry() ?? null,
      tireTracks: this.tireTracks?.getTelemetry() ?? null,
      lap: this.lapTracker?.getTelemetry() ?? null,
      race: this.raceManager.getTelemetry(),
      ai: this.aiManager?.getTelemetry() ?? { count: 0, avgSpeedKmh: 0, overtakingCount: 0, recoveringCount: 0 },
      nearestOpponent: this.computeNearestOpponent(),
      performance: this.perfMonitor.getSnapshot(),
      viewport: {
        width: this.displayMetrics.displayWidth,
        height: this.displayMetrics.displayHeight,
        pixelRatio: this.backend.pixelRatio,
      },
      display: this.displayMetrics,
      isFullscreen: this.isFullscreen,
      physics: this.physics.getStatus(),
      assetDecoders: this.assetPipeline?.getConfiguredDecoders() ?? { meshopt: false, ktx2: false },
    };
  }

  public dispose(): void {
    if (this.state === 'disposed') return;
    this.disposables.dispose();
    this.events.clear();
    this.state = 'disposed';
    this.logger.info('Engine', 'Engine disposed cleanly.');
  }

  private renderFrame(frameDt: number, elapsedSeconds: number, alpha = 1): void {
    if (!this.backend || !this.worldScene || !this.cameraController || !this.postProcessing || !this.qualityManager) {
      return;
    }

    let vehicleCamTarget:
      | {
          position: THREE.Vector3;
          quaternion: THREE.Quaternion;
          speedMps: number;
          lateralSpeedMps: number;
          nitroActive?: boolean;
          driftIntensity?: number;
          collisionImpulse?: number;
          shakeScale?: number;
          sampleGroundHeight: (x: number, z: number) => number;
        }
      | undefined;

    if (this.vehiclePhysics && this.vehiclePhysics.isReady && this.vehicleModel) {
      const visualState = this.vehiclePhysics.getVisualState(alpha, this.headlightsOn);
      this.vehicleModel.applyState(visualState);
      this.aiManager?.syncVisuals(alpha, this.headlightsOn, this.cameraController.camera.position);
      this.vehiclePhysics.getInterpolatedPose(alpha, this.interpPosScratch, this.interpQuatScratch);
      const vt = this.vehiclePhysics.getTelemetry();
      const vfxBudget = VFX_QUALITY_BUDGETS[this.qualityManager.getTier()];

      if (!this.paused) {
        this.vfxManager?.update(frameDt, elapsedSeconds, vt, this.headlightsOn);
        const slipForTracks = (w: number): number => {
          const isRear = w >= 2;
          return Math.min(
            1,
            vt.longitudinalSlip * 0.45 +
              vt.lateralSlip * (isRear ? 1.0 : 0.45) +
              (vt.braking ? 0.45 : 0) +
              (isRear ? vt.driftIntensity * 0.7 : 0),
          );
        };
        this.tireTracks?.update(elapsedSeconds, [
          {
            inContact: vt.wheelContacts[0],
            contactPoint: vt.wheelContactPoints[0],
            contactNormal: vt.wheelContactNormals[0],
            surface: vt.wheelSurfaces[0],
            slipIntensity: slipForTracks(0),
            speedMps: vt.speedMps,
          },
          {
            inContact: vt.wheelContacts[1],
            contactPoint: vt.wheelContactPoints[1],
            contactNormal: vt.wheelContactNormals[1],
            surface: vt.wheelSurfaces[1],
            slipIntensity: slipForTracks(1),
            speedMps: vt.speedMps,
          },
          {
            inContact: vt.wheelContacts[2],
            contactPoint: vt.wheelContactPoints[2],
            contactNormal: vt.wheelContactNormals[2],
            surface: vt.wheelSurfaces[2],
            slipIntensity: slipForTracks(2),
            speedMps: vt.speedMps,
          },
          {
            inContact: vt.wheelContacts[3],
            contactPoint: vt.wheelContactPoints[3],
            contactNormal: vt.wheelContactNormals[3],
            surface: vt.wheelSurfaces[3],
            slipIntensity: slipForTracks(3),
            speedMps: vt.speedMps,
          },
        ]);
      }

      const motionOk = this.progression.getData().settings.motionEffects;
      vehicleCamTarget = {
        position: this.interpPosScratch,
        quaternion: this.interpQuatScratch,
        speedMps: vt.speedMps,
        lateralSpeedMps: vt.lateralSpeedMps,
        nitroActive: vt.nitro.active && (this.vfxManager?.getToggles().nitroEffects ?? true),
        driftIntensity: vt.driftIntensity,
        collisionImpulse: vt.isColliding ? vt.lastCollisionImpulse : 0,
        shakeScale: motionOk ? vfxBudget.cameraShakeScale : 0,
        sampleGroundHeight: (x, z) => this.worldScene!.terrain.getHeight(x, z),
      };
    }

    if (this.activeHubOpen && this.cameraController.getShowcaseMode() !== 'none') {
      this.cameraController.updateShowcase(frameDt, this.interpPosScratch);
    } else {
      this.cameraController.update(frameDt, vehicleCamTarget);
    }

    // M9 Dynamic Weather & Smooth Time-of-Day transition step
    const ws = this.weather.step(this.paused ? 0 : frameDt, elapsedSeconds);
    if (this.weather.consumeTransitionCue()) {
      this.audioSystem?.playWeatherTransitionCue();
    }
    this.vehiclePhysics?.setWeatherModifiers(ws.gripScale, ws.powderDragScale);
    this.audioSystem?.updateWeatherAmbience(ws.audioWindGain, ws.audioStormGain, ws.gustFactor);

    let rebakeEnv = false;
    if (this.atmoBlendProgress < 1.0) {
      this.atmoBlendProgress = Math.min(1.0, this.atmoBlendProgress + frameDt / Math.max(0.5, this.atmoTransitionDurationSec));
      const bucket = Math.floor(this.atmoBlendProgress * 4);
      if (bucket > this.atmoLastRebakeBucket) {
        this.atmoLastRebakeBucket = bucket;
        rebakeEnv = true;
      }
      if (this.atmoBlendProgress >= 1.0) {
        this.atmoFromPreset = this.atmoToPreset;
        this.vfxManager?.applyAtmosphere(this.atmoToPreset);
        this.postProcessing.applyAtmosphere(this.atmoToPreset);
        this.applyEffectiveExposure();
        rebakeEnv = true;
      }
    }

    const atmoT = this.atmoBlendProgress;
    const atmoEased = atmoT * atmoT * (3 - 2 * atmoT);
    this.worldScene.atmosphere.applyBlendedPreset(
      this.atmoFromPreset,
      this.atmoToPreset,
      atmoEased,
      ws.fogHazeBlend,
      rebakeEnv,
    );
    this.worldScene.shadows.applyWeatherAndBlend(
      this.atmoFromPreset,
      this.atmoToPreset,
      atmoEased,
      this.qualityManager.getProfile(),
      ws.fogDensityScale,
      ws.sunIntensityScale,
      ws.hemiIntensityScale,
      ws.fogHazeBlend,
    );
    this.worldScene.mist.setWeatherOpacityScale(ws.mistOpacityScale);
    this.postProcessing.setGodRayWeatherScale(ws.godRayScale);

    const wakePayload = this.vehiclePhysics && this.vehiclePhysics.isReady
      ? {
          x: this.interpPosScratch.x,
          y: this.interpPosScratch.y,
          z: this.interpPosScratch.z,
          speedMps: this.vehiclePhysics.getTelemetry().speedMps,
        }
      : null;

    this.worldScene.update(elapsedSeconds, frameDt, this.cameraController.camera.position, ws, wakePayload);
    this.postProcessing.updateSunScreenProjection(this.worldScene.atmosphere.sunDirection);
    this.backend.resetStats();
    this.postProcessing.render();

    const stats = this.backend.getStats();
    this.perfMonitor.recordFrame(frameDt * 1000, stats);

    const perf = this.perfMonitor.getSnapshot();
    this.qualityManager.evaluatePerformance(perf);

    if (elapsedSeconds - this.lastTelemetryEmitTime >= 0.08 && this.displayMetrics) {
      this.lastTelemetryEmitTime = elapsedSeconds;
      this.events.emit('telemetry', {
        perf,
        pipeline: this.postProcessing.getStatus(),
        pixelRatio: this.backend.pixelRatio,
        dynamicScale: this.qualityManager.getDynamicScale(),
        tier: this.qualityManager.getTier(),
        viewport: { width: this.displayMetrics.displayWidth, height: this.displayMetrics.displayHeight },
        display: this.displayMetrics,
        isFullscreen: this.isFullscreen,
        world: this.worldScene.getTelemetry(),
        weather: this.weather.getTelemetry(),
        vehicle: this.vehiclePhysics?.getTelemetry() ?? null,
        vfx: this.vfxManager?.getTelemetry() ?? null,
        tireTracks: this.tireTracks?.getTelemetry() ?? null,
        lap: this.lapTracker?.getTelemetry() ?? null,
        race: this.raceManager.getTelemetry(),
        ai: this.aiManager?.getTelemetry() ?? { count: 0, avgSpeedKmh: 0, overtakingCount: 0, recoveringCount: 0 },
        nearestOpponent: this.computeNearestOpponent(),
        driveCameraMode: this.cameraController.getDriveMode(),
        paused: this.paused,
      });
    }
  }

  private handleResize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.containerWidth = Math.max(320, Math.round(width));
    this.containerHeight = Math.max(180, Math.round(height));
    this.applyDisplaySettings();
  }

  private applyDisplaySettings(): void {
    if (!this.backend || !this.cameraController || !this.postProcessing || !this.qualityManager || !this.capabilities) {
      return;
    }

    const metrics = computeDisplayMetrics({
      presetId: this.resolutionPresetId,
      containerWidth: this.containerWidth,
      containerHeight: this.containerHeight,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      userRenderScale: this.userRenderScale,
      dynamicScale: this.qualityManager.getDynamicScale(),
      profile: this.qualityManager.getProfile(),
      classification: this.capabilities.classification,
      maxRenderbufferSize: this.capabilities.maxRenderbufferSize,
    });

    this.displayMetrics = metrics;
    this.backend.setDisplayAndRenderSize(
      metrics.displayWidth,
      metrics.displayHeight,
      metrics.renderWidth,
      metrics.renderHeight,
    );
    this.cameraController.resize(metrics.renderWidth, metrics.renderHeight);
    this.worldScene?.onCameraResize();
    this.postProcessing.setRenderSize(metrics.renderWidth, metrics.renderHeight);

    this.events.emit('displayChange', {
      display: metrics,
      isFullscreen: this.isFullscreen,
    });
  }

  private applyQualityProfile(profile: GraphicsProfile, event: QualityChangeEvent): void {
    if (!this.backend || !this.worldScene || !this.postProcessing || !this.qualityManager) return;

    const preset = ATMOSPHERE_PRESETS[this.atmospherePresetId];
    const dynScale = this.qualityManager.getDynamicScale();

    this.backend.applyProfile(profile, dynScale);
    this.worldScene.applyProfile(profile, preset);
    const vfxBudget = VFX_QUALITY_BUDGETS[profile.id];
    this.vfxManager?.applyQualityProfile(profile.id, this.backend.pixelRatio);
    this.tireTracks?.applyBudget(vfxBudget.tireTrackFadeSeconds, vfxBudget.tireTrackMinStepMeters);
    this.postProcessing.applyProfile(profile);
    this.applyDisplaySettings();
    this.applyEffectiveExposure();

    this.logger.info('Quality', event.message, {
      previousTier: event.previousTier,
      nextTier: event.nextTier,
      dynamicScale: dynScale,
      pixelRatio: this.backend.pixelRatio,
    });

    this.events.emit('qualityChange', {
      profile,
      event,
      dynamicScale: dynScale,
    });
  }

  private applyEffectiveExposure(): void {
    if (!this.backend || !this.qualityManager) return;
    const profile = this.qualityManager.getProfile();
    const preset = ATMOSPHERE_PRESETS[this.atmospherePresetId];
    const effective = Math.max(0.4, Math.min(2.0, profile.postProcessing.exposure + preset.exposureOffset + this.userExposureOffset));
    this.backend.setExposure(effective);
    this.worldScene?.setOutputMode(!profile.postProcessing.enabled, effective);
  }

  private stepSimulation(fixedDt: number, forcedInput?: VehicleInputState): void {
    const rState = this.raceManager.getState();
    if (this.paused || rState === 'MENU' || rState === 'PAUSED' || rState === 'RESULTS') {
      return;
    }

    this.raceElapsedSec += fixedDt;
    if (this.recoveryCooldownSec > 0) {
      this.recoveryCooldownSec = Math.max(0, this.recoveryCooldownSec - fixedDt);
    }
    const locked = this.raceManager.isControlsLocked();
    const rawInput = forcedInput ??
      this.inputController?.sample() ?? {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
        nitroRequested: false,
      };
    const effectiveInput: VehicleInputState = locked
      ? { throttle: 0, brake: 0, steer: 0, handbrake: true, nitroRequested: false }
      : rawInput;

    if (this.vehiclePhysics && this.vehiclePhysics.isReady && this.worldScene) {
      this.vehiclePhysics.step(fixedDt, effectiveInput);
      if (locked) {
        this.vehiclePhysics.holdGridBrake();
      }
      const vt = this.vehiclePhysics.getTelemetry();

      // Player heading & closest spline progress (zero per-tick allocations)
      this.vehiclePhysics.getInterpolatedPose(1, this.interpPosScratch, this.interpQuatScratch);
      this.fwdScratch.set(0, 0, 1).applyQuaternion(this.interpQuatScratch);
      const closest = this.worldScene.trackSpline.queryClosestXZ(vt.position.x, vt.position.z);

      const lapTel = this.lapTracker?.update(
        vt.position.x,
        vt.position.z,
        fixedDt,
        rState === 'RACING' && vt.speedMps > 0.25,
        this.fwdScratch.x,
        this.fwdScratch.z,
        vt.speedMps,
      );
      if (lapTel && this.lapTracker?.wasLapCompletedThisTick()) {
        this.raceManager.notifyLapCompleted(lapTel.lapsCompleted, true);
      }

      // Update AI opponents (idle/braked cleanly during GRID/COUNTDOWN, racing on GO!)
      this.aiManager?.step(fixedDt, this.raceElapsedSec, this.raceManager.isSimulationRunning(), {
        x: vt.position.x,
        z: vt.position.z,
        forwardX: this.fwdScratch.x,
        forwardZ: this.fwdScratch.z,
        speedMps: vt.speedMps,
        trackT: closest?.sample.t ?? 0,
        signedLateral: closest?.signedLateral ?? 0,
      });

      const standingsInput: RacerStandingInput[] = [];
      if (lapTel) {
        standingsInput.push({
          id: 'player',
          name: 'APEX-X',
          isPlayer: true,
          color: '#dce6f0',
          lapsCompleted: lapTel.lapsCompleted,
          checkpointsPassed: lapTel.checkpointsPassed,
          totalCheckpoints: lapTel.totalCheckpoints,
          progress: lapTel.progress,
          bestLapSeconds: lapTel.bestLapSeconds,
          totalRaceTimeSeconds: null,
          finished: false,
          finishOrder: null,
        });
      }
      if (this.aiManager) {
        standingsInput.push(...this.aiManager.getStandingInputs());
      }

      this.raceManager.step(
        fixedDt,
        this.worldScene.trackSpline.totalLength,
        standingsInput,
        this.lapTracker?.isWrongWay() ?? false,
      );

      // M8 real gameplay stat & achievement tracking
      if (rState === 'RACING') {
        this.progression.recordDrivingTick(
          vt.speedMps * fixedDt,
          vt.isDrifting,
          vt.nitro.active,
          fixedDt,
        );
        if (vt.isColliding && !this.wasPlayerColliding && vt.lastCollisionImpulse > 40) {
          this.playerCollisionCount++;
        }
        this.wasPlayerColliding = vt.isColliding;
        // Automatic rollover recovery after sustained upside-down / side-stuck delay.
        if (
          vt.isOverturned &&
          vt.rolloverTimerSec >= VEHICLE_CONFIG.recovery.autoRecoverDelaySeconds &&
          this.recoveryCooldownSec <= 0
        ) {
          this.recoverPlayerVehicle('auto');
        }
        const midUnlocks = this.progression.consumeRecentUnlocks();
        if (midUnlocks.length > 0) {
          this.progression.save();
          this.events.emit('achievementUnlocked', { titles: midUnlocks });
          this.events.emit('saveChange', { save: this.progression.getData() });
        }
      }
      const nextRaceState = this.raceManager.getState();
      if (nextRaceState === 'RESULTS' && this.lastRecordedRaceState !== 'RESULTS') {
        const res = this.raceManager.getTelemetry().results;
        if (res) {
          const unlocks = this.progression.recordRaceCompleted({
            eventId: this.raceManager.getConfig().eventId,
            mode: res.mode,
            playerPosition: res.playerPosition,
            bestLapSeconds: res.playerBestLapSeconds,
            collisions: this.playerCollisionCount,
          });
          this.events.emit('saveChange', { save: this.progression.getData() });
          if (unlocks.length > 0) {
            this.events.emit('achievementUnlocked', { titles: unlocks });
          }
        }
      }
      this.lastRecordedRaceState = nextRaceState;

      // Dispatch procedural audio cues strictly through existing VehicleAudioSystem
      for (const cue of this.raceManager.consumeCues()) {
        if (cue.type === 'countdown-tick') this.audioSystem?.playCountdownBeep(false);
        else if (cue.type === 'go') this.audioSystem?.playCountdownBeep(true);
        else if (cue.type === 'lap-complete') this.audioSystem?.playLapCue(false);
        else if (cue.type === 'final-lap') this.audioSystem?.playLapCue(true);
        else if (cue.type === 'overtake') this.audioSystem?.playOvertakeCue();
        else if (cue.type === 'finish') this.audioSystem?.playRaceFinishCue(Boolean(cue.won));
      }

      this.audioSystem?.update({
        rpm: vt.engineRpm,
        redlineRpm: 7400,
        throttle: effectiveInput.throttle,
        speedKmh: vt.speedKmh,
        lateralSlip: vt.lateralSlip,
        braking: vt.braking,
        surface: vt.surface,
        collisionImpulse: vt.isColliding ? vt.lastCollisionImpulse : 0,
        nitroActive: vt.nitro.active,
        nitroIgnited: vt.nitro.ignited,
      });
    } else {
      this.physics.step(fixedDt);
    }
  }

  private computeNearestOpponent(): NearestOpponentHud | null {
    if (!this.vehiclePhysics || !this.aiManager || this.aiManager.count === 0) return null;
    const vt = this.vehiclePhysics.getTelemetry();
    this.vehiclePhysics.getInterpolatedPose(1, this.interpPosScratch, this.interpQuatScratch);
    this.fwdScratch.set(0, 0, 1).applyQuaternion(this.interpQuatScratch);
    return this.aiManager.getNearestOpponentInfo(vt.position.x, vt.position.z, this.fwdScratch.x, this.fwdScratch.z);
  }

  private emitProgress(percent: number, stage: string): void {
    this.events.emit('loadProgress', { percent, stage });
  }

  private setState(state: EngineLifecycleState, error?: EngineError): void {
    this.state = state;
    this.events.emit('stateChange', { state, error });
  }
}
