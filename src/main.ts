import type { ResolutionPresetId } from '@/config/displayConfig';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import type { RaceConfig } from '@/config/raceConfig';
import type { GameSettings } from '@/config/settingsConfig';
import type { VehicleCustomization, VehicleVariantId } from '@/config/vehiclesCatalog';
import type { VfxToggles } from '@/config/vfxConfig';
import type { WeatherStateId } from '@/config/weatherConfig';
import type { WeatherTelemetry } from '@/environment/WeatherSystem';
import type { SaveDataV1 } from '@/progression/SaveSystem';
import { EngineError, normalizeError } from '@/core/errors';
import {
  CAMERA_PRESETS,
  type CameraPresetId,
  type DriveCameraMode,
} from '@/engine/CameraController';
import { GameEngine, type EngineSnapshot } from '@/engine/GameEngine';
import type { VehicleInputState } from '@/gameplay/InputController';
import { DebugPanel } from '@/ui/DebugPanel';
import { DrivingHud } from '@/ui/DrivingHud';
import { ErrorOverlay } from '@/ui/ErrorOverlay';
import { GameShell } from '@/ui/GameShell';
import { LoadingScreen } from '@/ui/LoadingScreen';
import { MainMenuHub, type HubScreenId } from '@/ui/MainMenuHub';
import { RaceOverlays } from '@/ui/RaceOverlays';
import '@/ui/styles.css';

interface IceboundDebugHandle {
  getSnapshot: () => EngineSnapshot;
  setQualityTier: (tier: 'ULTRA' | 'HIGH' | 'MEDIUM' | 'LOW') => void;
  setAutoAdjustEnabled: (enabled: boolean) => void;
  setFrameRateCap: (cap: 0 | 30 | 45 | 60) => void;
  getPacingInfo: (cap?: number) => ReturnType<GameEngine['getPacingInfo']>;
  setAtmospherePreset: (id: 'golden-sunset' | 'crisp-sunrise' | 'polar-twilight') => void;
  setAtmosphereSmooth: (id: 'golden-sunset' | 'crisp-sunrise' | 'polar-twilight', durationSec?: number) => void;
  setWeather: (id: WeatherStateId, instant?: boolean, durationSec?: number) => void;
  setWeatherAutoCycle: (enabled: boolean, intervalSec?: number) => void;
  getWeatherTelemetry: () => WeatherTelemetry;
  setCameraPreset: (id: CameraPresetId) => void;
  setDriveCameraMode: (mode: DriveCameraMode) => void;
  setOrbitPose: (pos: readonly [number, number, number], target: readonly [number, number, number]) => void;
  setResolutionPreset: (id: ResolutionPresetId) => void;
  setRenderScale: (scale: number) => void;
  setPhysicsDebugVisible: (visible: boolean) => void;
  setVfxToggles: (partial: Partial<VfxToggles>) => void;
  setNitroAmount: (amount: number) => void;
  clearTireTracks: () => void;
  openRaceMenu: () => void;
  openMainMenu: (screen?: HubScreenId) => void;
  selectVehicle: (variantId: VehicleVariantId) => boolean;
  applyVehicleVariant: (variantId: VehicleVariantId) => void;
  getActiveVehicleProfile: () => ReturnType<GameEngine['getActiveVehicleProfile']>;
  previewVehicle: (variantId: VehicleVariantId, custom: VehicleCustomization) => void;
  saveCustomization: (variantId: VehicleVariantId, custom: VehicleCustomization) => VehicleCustomization;
  applySettings: (settings: GameSettings) => void;
  getSaveData: () => SaveDataV1;
  exportSaveJson: () => string;
  importSaveJson: (json: string) => boolean;
  startRace: (config: Partial<RaceConfig>) => void;
  restartRace: () => void;
  resumeFreeDrive: () => void;
  stepRaceManual: (steps: number, input: VehicleInputState) => void;
  getCheckpoints: () => Array<{ index: number; x: number; y: number; z: number }>;
  setDriveInputOverride: (state: Partial<VehicleInputState> | null) => void;
  stepPhysicsManual: (steps: number, input: VehicleInputState) => void;
  teleportVehicle: (x: number, y: number, z: number, yawRad: number) => void;
  setVehicleOrientation: (pitchRad: number, rollRad: number, yawRad: number) => void;
  getRecoveryDiagnostics: () => ReturnType<GameEngine['getRecoveryDiagnostics']>;
  recoverPlayerVehicle: (source?: 'manual' | 'hud' | 'auto', bypassCooldown?: boolean) => unknown;
  resetVehicle: (toStart?: boolean) => void;
  toggleFullscreen: () => Promise<boolean>;
  resetCamera: () => void;
}

declare global {
  interface Window {
    __ICEBOUND__?: IceboundDebugHandle;
  }
}

function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) {
    throw new EngineError('VIEWPORT_MISSING', `Required DOM container "#${id}" was not found.`);
  }
  return el;
}

async function bootstrap(): Promise<void> {
  const viewport = requireElement('viewport');
  const uiRoot = requireElement('ui-root');

  const loadingScreen = new LoadingScreen(uiRoot);
  const errorOverlay = new ErrorOverlay(uiRoot);
  const gameShell = new GameShell(uiRoot);
  const engine = new GameEngine(viewport);

  const drivingHud = new DrivingHud(uiRoot, {
    onTogglePause: () => engine.togglePause(),
    onResetVehicle: () => engine.recoverPlayerVehicle('hud'),
    onCycleCamera: () => engine.cycleDriveCamera(),
    onToggleHeadlights: () => engine.toggleHeadlights(),
    onToggleAudio: () => void engine.toggleAudio(),
    onOpenRaceMenu: () => {
      syncHubScreen('hidden');
      engine.openRaceMenu();
    },
    onRestartRace: () => {
      syncHubScreen('hidden');
      engine.restartRace();
    },
    onOpenMainMenu: () => openHub('main'),
  });

  const raceOverlays = new RaceOverlays(uiRoot, {
    onStartRace: (cfg) => {
      syncHubScreen('hidden');
      engine.startRace(cfg);
    },
    onRestartRace: () => {
      syncHubScreen('hidden');
      engine.restartRace();
    },
    onReturnToMenu: () => {
      syncHubScreen('hidden');
      engine.openRaceMenu();
    },
    onResumeFreeDrive: () => {
      syncHubScreen('hidden');
      engine.resumeFreeDrive();
    },
    onOpenMainMenu: () => openHub('main'),
  });

  const mainMenuHub = new MainMenuHub(uiRoot, engine.getSaveData(), {
    onPlayQuick: () => {
      syncHubScreen('hidden');
      engine.startRace({ mode: 'quick-race', difficulty: 'normal', aiCount: 3, totalLaps: 2 });
    },
    onOpenQuickRaceSetup: () => {
      syncHubScreen('hidden');
      raceOverlays.setPresetMode('quick-race');
      engine.openRaceMenu();
    },
    onOpenTimeTrialSetup: () => {
      syncHubScreen('hidden');
      raceOverlays.setPresetMode('time-trial');
      engine.openRaceMenu();
    },
    onOpenScreen: (screen) => openHub(screen),
    onPreviewVehicle: (variantId, custom) => engine.previewVehicle(variantId, custom),
    onSelectVehicle: (variantId) => engine.selectVehicle(variantId),
    onSaveCustomization: (variantId, custom) => engine.saveCustomization(variantId, custom),
    onApplySettings: (settings) => engine.applySettings(settings),
    onGetPacingInfo: (cap) => engine.getPacingInfo(cap),
    onExportSave: () => engine.exportSaveJson(),
    onImportSave: (json) => engine.importSaveJson(json),
    onUiCue: (kind) => engine.playUiCue(kind),
  });

  const syncHubScreen = (screen: HubScreenId): void => {
    const inHub = screen !== 'hidden';
    mainMenuHub.show(screen, engine.getSaveData());
    gameShell.setVisible(!inHub);
    drivingHud.setVisible(!inHub);
    debugPanel.setVisible(!inHub);
  };

  const openHub = (screen: HubScreenId): void => {
    if (screen === 'hidden') {
      syncHubScreen('hidden');
      engine.setHubActive('hidden');
      return;
    }
    const camMode = screen === 'garage' || screen === 'vehicles' ? 'garage' : 'menu';
    engine.setHubActive(camMode);
    syncHubScreen(screen);
  };

  const debugPanel = new DebugPanel(uiRoot, {
    onSelectTier: (tier) => engine.setQualityTier(tier),
    onToggleAutoAdjust: (enabled) => engine.setAutoAdjustEnabled(enabled),
    onSelectAtmosphere: (presetId) => engine.setAtmospherePreset(presetId),
    onSelectWeather: (stateId) => engine.setWeather(stateId, false, 6.0),
    onToggleWeatherAuto: (enabled) => engine.setWeatherAutoCycle(enabled),
    onSelectCameraPreset: (presetId) => engine.setCameraPreset(presetId),
    onSelectResolution: (presetId) => engine.setResolutionPreset(presetId),
    onChangeRenderScale: (scale) => engine.setRenderScale(scale),
    onToggleFullscreen: () => void engine.toggleFullscreen(),
    onTogglePhysicsDebug: (enabled) => engine.setPhysicsDebugVisible(enabled),
    onChangeVfxToggle: (key, enabled) => engine.setVfxToggles({ [key]: enabled }),
    onOpenRaceMenu: () => {
      syncHubScreen('hidden');
      engine.openRaceMenu();
    },
    onChangeExposure: (offset) => engine.setExposureOffset(offset),
    onResetCamera: () => engine.resetCamera(),
  });

  engine.events.on('loadProgress', ({ percent, stage }) => {
    loadingScreen.setProgress(percent, stage);
  });

  engine.events.on('stateChange', ({ state, error }) => {
    if ((state === 'error' || state === 'context-lost') && error) {
      errorOverlay.show(error);
    } else if (state === 'running') {
      errorOverlay.hide();
    }
  });

  engine.events.on('qualityChange', ({ profile }) => {
    debugPanel.setActiveTier(profile.id);
    const snap = engine.getSnapshot();
    gameShell.update(snap.performance.fps, profile.id);
    debugPanel.updateTelemetry(
      snap.performance,
      snap.pipeline,
      snap.viewport.pixelRatio,
      snap.dynamicScale,
      profile.id,
      snap.viewport,
      snap.world,
      snap.capabilities,
    );
  });

  engine.events.on('atmosphereChange', ({ presetId }) => {
    debugPanel.setActiveAtmosphere(presetId);
  });

  engine.events.on('cameraPresetChange', ({ presetId }) => {
    debugPanel.setActiveCameraPreset(presetId);
  });

  engine.events.on('displayChange', ({ display, isFullscreen }) => {
    debugPanel.setDisplayState(display, isFullscreen);
  });

  engine.events.on('saveChange', ({ save }) => {
    mainMenuHub.setSaveData(save);
  });

  engine.events.on('achievementUnlocked', ({ titles }) => {
    drivingHud.showToast(`UNLOCKED · ${titles.join(' · ')}`);
  });

  engine.events.on('vehicleRecovered', ({ message }) => {
    drivingHud.showToast(message);
  });

  let lastTelemetryWall = performance.now();
  engine.events.on('telemetry', ({ perf, pipeline, pixelRatio, dynamicScale, tier, viewport: vp, world, weather, display, vehicle, vfx, tireTracks, lap, race, ai, nearestOpponent, driveCameraMode, paused }) => {
    const now = performance.now();
    drivingHud.tickToast((now - lastTelemetryWall) / 1000);
    lastTelemetryWall = now;
    gameShell.update(perf.fps, tier);
    debugPanel.updateTelemetry(perf, pipeline, pixelRatio, dynamicScale, tier, vp, world, undefined, display, vehicle, vfx, tireTracks, race, ai, weather);
    if (vehicle && lap) {
      drivingHud.update(vehicle, lap, driveCameraMode, paused, race, nearestOpponent);
    }
    raceOverlays.update(race.state, race.results, mainMenuHub.getScreen() !== 'hidden');
  });

  const keyHandler = (event: KeyboardEvent) => {
    if (event.code === 'Tab') {
      event.preventDefault();
      syncHubScreen('hidden');
      engine.openRaceMenu();
      return;
    }
    if (event.code === ENGINE_CONFIG.debug.toggleKey) {
      event.preventDefault();
      debugPanel.setVisible(true);
      debugPanel.toggle();
      return;
    }
    if (event.code === 'KeyF') {
      event.preventDefault();
      void engine.toggleFullscreen();
      return;
    }
    if (event.code.startsWith('Digit')) {
      const idx = Number(event.code.slice(5)) - 1;
      const preset = CAMERA_PRESETS[idx];
      if (preset) {
        engine.setCameraPreset(preset.id);
      }
    }
  };
  window.addEventListener('keydown', keyHandler);

  if (ENGINE_CONFIG.debug.exposeWindowHandle) {
    window.__ICEBOUND__ = {
      getSnapshot: () => engine.getSnapshot(),
      setQualityTier: (tier) => engine.setQualityTier(tier),
      setAutoAdjustEnabled: (enabled) => engine.setAutoAdjustEnabled(enabled),
      setFrameRateCap: (cap) => engine.setFrameRateCap(cap),
      getPacingInfo: (cap) => engine.getPacingInfo(cap),
      setAtmospherePreset: (id) => engine.setAtmospherePreset(id),
      setAtmosphereSmooth: (id, dur) => engine.setAtmosphereSmooth(id, dur),
      setWeather: (id, instant, dur) => engine.setWeather(id, instant, dur),
      setWeatherAutoCycle: (enabled, intervalSec) => engine.setWeatherAutoCycle(enabled, intervalSec),
      getWeatherTelemetry: () => engine.getWeatherTelemetry(),
      setCameraPreset: (id) => engine.setCameraPreset(id),
      setDriveCameraMode: (mode) => engine.setDriveCameraMode(mode),
      setOrbitPose: (pos, target) => engine.setOrbitPose(pos, target),
      setResolutionPreset: (id) => engine.setResolutionPreset(id),
      setRenderScale: (scale) => engine.setRenderScale(scale),
      setPhysicsDebugVisible: (visible) => engine.setPhysicsDebugVisible(visible),
      setVfxToggles: (partial) => engine.setVfxToggles(partial),
      setNitroAmount: (amount) => engine.setNitroAmount(amount),
      clearTireTracks: () => engine.clearTireTracks(),
      openRaceMenu: () => {
        syncHubScreen('hidden');
        engine.openRaceMenu();
      },
      openMainMenu: (screen = 'main') => openHub(screen),
      selectVehicle: (vid) => engine.selectVehicle(vid),
      applyVehicleVariant: (vid) => engine.applyVehicleVariant(vid),
      getActiveVehicleProfile: () => engine.getActiveVehicleProfile(),
      previewVehicle: (vid, custom) => engine.previewVehicle(vid, custom),
      saveCustomization: (vid, custom) => engine.saveCustomization(vid, custom),
      applySettings: (settings) => engine.applySettings(settings),
      getSaveData: () => engine.getSaveData(),
      exportSaveJson: () => engine.exportSaveJson(),
      importSaveJson: (json) => engine.importSaveJson(json),
      startRace: (cfg) => {
        syncHubScreen('hidden');
        engine.startRace(cfg);
      },
      restartRace: () => {
        syncHubScreen('hidden');
        engine.restartRace();
      },
      resumeFreeDrive: () => {
        syncHubScreen('hidden');
        engine.resumeFreeDrive();
      },
      stepRaceManual: (steps, input) => engine.stepRaceManual(steps, input),
      getCheckpoints: () => engine.getCheckpoints(),
      setDriveInputOverride: (state) => engine.setDriveInputOverride(state),
      stepPhysicsManual: (steps, input) => engine.stepPhysicsManual(steps, input),
      teleportVehicle: (x, y, z, yawRad) => engine.teleportVehicle(x, y, z, yawRad),
      setVehicleOrientation: (p, r, y) => engine.setVehicleOrientation(p, r, y),
      getRecoveryDiagnostics: () => engine.getRecoveryDiagnostics(),
      recoverPlayerVehicle: (source, bypass) => engine.recoverPlayerVehicle(source, bypass),
      resetVehicle: (toStart) => engine.resetVehicle(toStart),
      toggleFullscreen: () => engine.toggleFullscreen(),
      resetCamera: () => engine.resetCamera(),
    };
  }

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', keyHandler);
    delete window.__ICEBOUND__;
    mainMenuHub.dispose();
    raceOverlays.dispose();
    drivingHud.dispose();
    debugPanel.dispose();
    gameShell.dispose();
    loadingScreen.dispose();
    errorOverlay.dispose();
    engine.dispose();
  });

  try {
    const initialSnapshot = await engine.initialize();
    debugPanel.syncInitial(initialSnapshot);
    gameShell.update(initialSnapshot.performance.fps, initialSnapshot.activeTier);
    if (!engine.isFreeRunBoot()) {
      syncHubScreen('main');
    } else {
      syncHubScreen('hidden');
    }
    // Allow CSS transition to smoothly reveal the live WebGL2 canvas.
    requestAnimationFrame(() => loadingScreen.hide());
  } catch (rawError) {
    const error = normalizeError(rawError, 'RENDERER_INIT_FAILED');
    loadingScreen.hide();
    errorOverlay.show(error);
  }
}

void bootstrap();
