import {
  RESOLUTION_PRESETS,
  type ComputedDisplayMetrics,
  type ResolutionPresetId,
} from '@/config/displayConfig';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import {
  ATMOSPHERE_PRESETS,
  type TimeOfDayPresetId,
} from '@/config/environmentConfig';
import {
  WEATHER_PRESETS,
  WEATHER_STATE_ORDER,
  type WeatherStateId,
} from '@/config/weatherConfig';
import type { WeatherTelemetry } from '@/environment/WeatherSystem';
import {
  QUALITY_TIER_ORDER,
  getGraphicsProfile,
  type QualityTier,
} from '@/config/graphicsProfiles';
import type { AITelemetrySummary } from '@/ai/AIRacingManager';
import type { VfxToggles } from '@/config/vfxConfig';
import type { TireTrackTelemetry } from '@/effects/TireTrackSystem';
import type { VfxTelemetry } from '@/effects/VehicleVfxManager';
import { CAMERA_PRESETS, type CameraPresetId } from '@/engine/CameraController';
import type { EngineSnapshot } from '@/engine/GameEngine';
import type { WorldTelemetry } from '@/environment/AlpineWorldScene';
import type { RaceTelemetry } from '@/gameplay/RaceManager';
import type { VehicleTelemetry } from '@/physics/VehiclePhysics';
import type { PerformanceSnapshot } from '@/core/PerformanceMonitor';
import type { GraphicsCapabilities, RenderPipelineStatus } from '@/rendering/types';

export interface DebugPanelCallbacks {
  onSelectTier: (tier: QualityTier) => void;
  onToggleAutoAdjust: (enabled: boolean) => void;
  onSelectAtmosphere: (presetId: TimeOfDayPresetId) => void;
  onSelectWeather?: (stateId: WeatherStateId) => void;
  onToggleWeatherAuto?: (enabled: boolean) => void;
  onSelectCameraPreset: (presetId: CameraPresetId) => void;
  onSelectResolution: (presetId: ResolutionPresetId) => void;
  onChangeRenderScale: (scale: number) => void;
  onToggleFullscreen: () => void;
  onTogglePhysicsDebug: (enabled: boolean) => void;
  onChangeVfxToggle: (key: keyof VfxToggles, enabled: boolean) => void;
  onOpenRaceMenu: () => void;
  onChangeExposure: (offset: number) => void;
  onResetCamera: () => void;
}

export class DebugPanel {
  public readonly element: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly autoToggle: HTMLInputElement;
  private readonly renderScaleSlider: HTMLInputElement;
  private readonly renderScaleValueEl: HTMLElement;
  private readonly fullscreenBtn: HTMLButtonElement;
  private readonly exposureSlider: HTMLInputElement;
  private readonly exposureValueEl: HTMLElement;
  private readonly tierButtons = new Map<QualityTier, HTMLButtonElement>();
  private readonly resolutionButtons = new Map<ResolutionPresetId, HTMLButtonElement>();
  private readonly atmosphereButtons = new Map<TimeOfDayPresetId, HTMLButtonElement>();
  private readonly weatherButtons = new Map<WeatherStateId, HTMLButtonElement>();
  private readonly weatherAutoToggle: HTMLInputElement;
  private readonly weatherListEl: HTMLElement;
  private readonly cameraButtons = new Map<CameraPresetId, HTMLButtonElement>();
  private readonly metricsEls: Record<string, HTMLElement> = {};
  private readonly capListEl: HTMLElement;
  private readonly vehicleListEl: HTMLElement;
  private readonly physicsDebugToggle: HTMLInputElement;
  private readonly vfxListEl: HTMLElement;
  private readonly vfxToggleInputs = new Map<keyof VfxToggles, HTMLInputElement>();
  private readonly raceListEl: HTMLElement;
  private readonly fallbackNoteEl: HTMLElement;
  private cachedCapabilities: GraphicsCapabilities | null = null;
  private cachedDisplay: ComputedDisplayMetrics | null = null;

  constructor(parent: HTMLElement, callbacks: DebugPanelCallbacks) {
    this.element = document.createElement('aside');
    this.element.className = 'debug-dock';
    this.element.setAttribute('aria-label', 'Engine Diagnostics and Graphics Controls');

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'debug-toggle';
    this.toggleBtn.setAttribute('data-testid', 'debug-toggle');
    this.toggleBtn.setAttribute('aria-expanded', String(ENGINE_CONFIG.debug.panelOpenByDefault));
    this.toggleBtn.textContent = ENGINE_CONFIG.debug.panelOpenByDefault ? 'Hide Debug' : 'Debug';
    this.toggleBtn.addEventListener('click', () => this.toggle());

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'debug-panel';
    this.panelEl.setAttribute('data-testid', 'debug-panel');
    this.panelEl.hidden = !ENGINE_CONFIG.debug.panelOpenByDefault;

    // 1. Quality profiles
    const qualitySection = this.createSection('Graphics Profile');
    const tierRow = document.createElement('div');
    tierRow.className = 'segmented-row';
    for (const tier of QUALITY_TIER_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = tier;
      btn.setAttribute('data-testid', `quality-btn-${tier}`);
      btn.addEventListener('click', () => callbacks.onSelectTier(tier));
      tierRow.appendChild(btn);
      this.tierButtons.set(tier, btn);
    }
    qualitySection.appendChild(tierRow);

    const autoRow = document.createElement('label');
    autoRow.className = 'control-row';
    autoRow.innerHTML = '<span>Adaptive Quality Governor</span>';
    this.autoToggle = document.createElement('input');
    this.autoToggle.type = 'checkbox';
    this.autoToggle.checked = true;
    this.autoToggle.addEventListener('change', () => callbacks.onToggleAutoAdjust(this.autoToggle.checked));
    autoRow.appendChild(this.autoToggle);
    qualitySection.appendChild(autoRow);
    this.panelEl.appendChild(qualitySection);

    // 1b. Display & Resolution controls
    const displaySection = this.createSection('Display & Resolution');
    const resRow = document.createElement('div');
    resRow.className = 'segmented-row cols-5';
    for (const preset of RESOLUTION_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = preset.shortLabel;
      btn.setAttribute('title', preset.label);
      btn.setAttribute('data-testid', `res-btn-${preset.id}`);
      btn.addEventListener('click', () => callbacks.onSelectResolution(preset.id));
      resRow.appendChild(btn);
      this.resolutionButtons.set(preset.id, btn);
    }
    displaySection.appendChild(resRow);

    const rsRow = document.createElement('div');
    rsRow.className = 'control-row';
    const rsLabel = document.createElement('span');
    rsLabel.textContent = 'Render Scale';
    this.renderScaleSlider = document.createElement('input');
    this.renderScaleSlider.type = 'range';
    this.renderScaleSlider.min = '50';
    this.renderScaleSlider.max = '100';
    this.renderScaleSlider.step = '5';
    this.renderScaleSlider.value = '100';
    this.renderScaleSlider.setAttribute('data-testid', 'render-scale-slider');
    this.renderScaleValueEl = document.createElement('span');
    this.renderScaleValueEl.style.fontFamily = 'var(--font-mono)';
    this.renderScaleValueEl.style.minWidth = '38px';
    this.renderScaleValueEl.style.textAlign = 'right';
    this.renderScaleValueEl.textContent = '100%';
    this.renderScaleSlider.addEventListener('input', () => {
      const pct = Number(this.renderScaleSlider.value);
      this.renderScaleValueEl.textContent = `${pct}%`;
      callbacks.onChangeRenderScale(pct / 100);
    });
    rsRow.append(rsLabel, this.renderScaleSlider, this.renderScaleValueEl);
    displaySection.appendChild(rsRow);

    this.fullscreenBtn = document.createElement('button');
    this.fullscreenBtn.type = 'button';
    this.fullscreenBtn.className = 'ui-btn';
    this.fullscreenBtn.setAttribute('data-testid', 'fullscreen-toggle');
    this.fullscreenBtn.textContent = 'Enter Fullscreen (F)';
    this.fullscreenBtn.addEventListener('click', () => callbacks.onToggleFullscreen());
    displaySection.appendChild(this.fullscreenBtn);
    this.panelEl.appendChild(displaySection);

    // 2. Atmosphere & exposure
    const atmoSection = this.createSection('Atmosphere & Exposure');
    const atmoRow = document.createElement('div');
    atmoRow.className = 'segmented-row cols-3';
    const presetIds: readonly TimeOfDayPresetId[] = ['golden-sunset', 'crisp-sunrise', 'polar-twilight'];
    const shortLabels: Readonly<Record<TimeOfDayPresetId, string>> = {
      'golden-sunset': 'Sunset',
      'crisp-sunrise': 'Sunrise',
      'polar-twilight': 'Twilight',
    };
    for (const id of presetIds) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = shortLabels[id];
      btn.setAttribute('title', ATMOSPHERE_PRESETS[id].label);
      btn.setAttribute('data-testid', `atmo-btn-${id}`);
      btn.addEventListener('click', () => callbacks.onSelectAtmosphere(id));
      atmoRow.appendChild(btn);
      this.atmosphereButtons.set(id, btn);
    }
    atmoSection.appendChild(atmoRow);

    const expRow = document.createElement('div');
    expRow.className = 'control-row';
    const expLabel = document.createElement('span');
    expLabel.textContent = 'Exposure';
    this.exposureSlider = document.createElement('input');
    this.exposureSlider.type = 'range';
    this.exposureSlider.min = '-0.6';
    this.exposureSlider.max = '0.6';
    this.exposureSlider.step = '0.02';
    this.exposureSlider.value = '0';
    this.exposureValueEl = document.createElement('span');
    this.exposureValueEl.style.fontFamily = 'var(--font-mono)';
    this.exposureValueEl.style.minWidth = '38px';
    this.exposureValueEl.style.textAlign = 'right';
    this.exposureValueEl.textContent = '+0.00';
    this.exposureSlider.addEventListener('input', () => {
      const val = Number(this.exposureSlider.value);
      this.exposureValueEl.textContent = `${val >= 0 ? '+' : ''}${val.toFixed(2)}`;
      callbacks.onChangeExposure(val);
    });
    expRow.append(expLabel, this.exposureSlider, this.exposureValueEl);
    atmoSection.appendChild(expRow);

    const camRow = document.createElement('div');
    camRow.className = 'segmented-row cols-5';
    for (const preset of CAMERA_PRESETS.filter((p) => p.group === 'scene')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = preset.label;
      btn.setAttribute('data-testid', `cam-btn-${preset.id}`);
      btn.addEventListener('click', () => callbacks.onSelectCameraPreset(preset.id));
      camRow.appendChild(btn);
      this.cameraButtons.set(preset.id, btn);
    }
    atmoSection.appendChild(camRow);

    const matCamRow = document.createElement('div');
    matCamRow.className = 'segmented-row cols-5';
    for (const preset of CAMERA_PRESETS.filter((p) => p.group === 'material')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = preset.label;
      btn.setAttribute('title', `Material showcase: ${preset.label}`);
      btn.setAttribute('data-testid', `cam-btn-${preset.id}`);
      btn.addEventListener('click', () => callbacks.onSelectCameraPreset(preset.id));
      matCamRow.appendChild(btn);
      this.cameraButtons.set(preset.id, btn);
    }
    atmoSection.appendChild(matCamRow);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ui-btn';
    resetBtn.textContent = 'Reset Showcase Camera';
    resetBtn.addEventListener('click', () => callbacks.onResetCamera());
    atmoSection.appendChild(resetBtn);
    this.panelEl.appendChild(atmoSection);

    // 2b. M9 Dynamic Weather controls & telemetry
    const weatherSection = this.createSection('Dynamic Weather');
    const wRow = document.createElement('div');
    wRow.className = 'segmented-row';
    for (const wid of WEATHER_STATE_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn';
      btn.textContent = WEATHER_PRESETS[wid].shortLabel;
      btn.setAttribute('title', WEATHER_PRESETS[wid].label);
      btn.setAttribute('data-testid', `weather-btn-${wid}`);
      btn.addEventListener('click', () => callbacks.onSelectWeather?.(wid));
      wRow.appendChild(btn);
      this.weatherButtons.set(wid, btn);
    }
    weatherSection.appendChild(wRow);
    const wAutoRow = document.createElement('label');
    wAutoRow.className = 'control-row';
    wAutoRow.innerHTML = '<span>Auto Weather Cycle</span>';
    this.weatherAutoToggle = document.createElement('input');
    this.weatherAutoToggle.type = 'checkbox';
    this.weatherAutoToggle.setAttribute('data-testid', 'weather-auto-toggle');
    this.weatherAutoToggle.addEventListener('change', () =>
      callbacks.onToggleWeatherAuto?.(this.weatherAutoToggle.checked),
    );
    wAutoRow.appendChild(this.weatherAutoToggle);
    weatherSection.appendChild(wAutoRow);
    this.weatherListEl = document.createElement('div');
    this.weatherListEl.className = 'cap-list';
    this.weatherListEl.setAttribute('data-testid', 'weather-telemetry');
    weatherSection.appendChild(this.weatherListEl);
    this.panelEl.appendChild(weatherSection);

    // 3. Telemetry
    const perfSection = this.createSection('Telemetry');
    const metricsGrid = document.createElement('div');
    metricsGrid.className = 'metrics-grid';
    const metricDefs: ReadonlyArray<[string, string]> = [
      ['fps', 'FPS'],
      ['frameMs', 'Frame ms'],
      ['low1', '1% Low'],
      ['resScale', 'Scale'],
      ['draws', 'Draw Calls'],
      ['tris', 'Triangles'],
      ['dispRes', 'Display'],
      ['renderRes', 'Internal'],
      ['geo', 'Geometries'],
      ['tex', 'Textures'],
    ];
    for (const [key, label] of metricDefs) {
      const item = document.createElement('div');
      item.className = 'metric-item';
      const l = document.createElement('span');
      l.className = 'metric-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'metric-value';
      v.textContent = '--';
      v.setAttribute('data-testid', `metric-${key}`);
      item.append(l, v);
      metricsGrid.appendChild(item);
      this.metricsEls[key] = v;
    }
    perfSection.appendChild(metricsGrid);
    this.panelEl.appendChild(perfSection);

    // 4. Vehicle Physics Telemetry
    const physSection = this.createSection('Vehicle Physics (Rapier 3D)');
    const physToggleRow = document.createElement('label');
    physToggleRow.className = 'control-row';
    physToggleRow.innerHTML = '<span>Physics Debug Wireframe</span>';
    this.physicsDebugToggle = document.createElement('input');
    this.physicsDebugToggle.type = 'checkbox';
    this.physicsDebugToggle.setAttribute('data-testid', 'physics-debug-toggle');
    this.physicsDebugToggle.addEventListener('change', () =>
      callbacks.onTogglePhysicsDebug(this.physicsDebugToggle.checked),
    );
    physToggleRow.appendChild(this.physicsDebugToggle);
    physSection.appendChild(physToggleRow);
    this.vehicleListEl = document.createElement('div');
    this.vehicleListEl.className = 'cap-list';
    physSection.appendChild(this.vehicleListEl);
    this.panelEl.appendChild(physSection);

    // 4b. M6 VFX & Nitro Telemetry + Toggles
    const vfxSection = this.createSection('VFX & Nitro');
    const toggleDefs: ReadonlyArray<[keyof VfxToggles, string]> = [
      ['snowSpray', 'Snow Spray'],
      ['nitroEffects', 'Nitro Effects'],
      ['tireTracks', 'Tire Tracks'],
      ['driftEffects', 'Drift Effects'],
      ['envParticles', 'Env Particles'],
    ];
    for (const [key, label] of toggleDefs) {
      const row = document.createElement('label');
      row.className = 'control-row';
      const span = document.createElement('span');
      span.textContent = label;
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = true;
      chk.setAttribute('data-testid', `vfx-toggle-${key}`);
      chk.addEventListener('change', () => callbacks.onChangeVfxToggle(key, chk.checked));
      row.append(span, chk);
      vfxSection.appendChild(row);
      this.vfxToggleInputs.set(key, chk);
    }
    this.vfxListEl = document.createElement('div');
    this.vfxListEl.className = 'cap-list';
    vfxSection.appendChild(this.vfxListEl);
    this.panelEl.appendChild(vfxSection);

    // 4c. M7 Race & AI Telemetry
    const raceSection = this.createSection('Race & AI');
    const openMenuBtn = document.createElement('button');
    openMenuBtn.type = 'button';
    openMenuBtn.className = 'ui-btn';
    openMenuBtn.textContent = 'Open Race Menu (Tab)';
    openMenuBtn.addEventListener('click', () => callbacks.onOpenRaceMenu());
    raceSection.appendChild(openMenuBtn);
    this.raceListEl = document.createElement('div');
    this.raceListEl.className = 'cap-list';
    raceSection.appendChild(this.raceListEl);
    this.panelEl.appendChild(raceSection);

    // 5. Hardware & Pipeline
    const capSection = this.createSection('Renderer & Capabilities');
    this.capListEl = document.createElement('div');
    this.capListEl.className = 'cap-list';
    this.fallbackNoteEl = document.createElement('div');
    this.fallbackNoteEl.className = 'cap-warn';
    this.fallbackNoteEl.hidden = true;
    capSection.append(this.capListEl, this.fallbackNoteEl);
    this.panelEl.appendChild(capSection);

    this.element.append(this.toggleBtn, this.panelEl);
    parent.appendChild(this.element);
  }

  public toggle(): void {
    const nextOpen = this.panelEl.hidden;
    this.panelEl.hidden = !nextOpen;
    this.toggleBtn.setAttribute('aria-expanded', String(nextOpen));
    this.toggleBtn.textContent = nextOpen ? 'Hide Debug' : 'Debug';
  }

  public syncInitial(snapshot: EngineSnapshot): void {
    this.cachedCapabilities = snapshot.capabilities;
    this.cachedDisplay = snapshot.display;
    this.setActiveTier(snapshot.activeTier);
    this.setActiveAtmosphere(snapshot.atmospherePresetId);
    this.setActiveCameraPreset(snapshot.cameraPresetId);
    this.setDisplayState(snapshot.display, snapshot.isFullscreen);
    this.autoToggle.checked = snapshot.autoAdjustEnabled;
    this.physicsDebugToggle.checked = snapshot.physicsDebugVisible;
    this.renderVehicleTelemetry(snapshot.vehicle);
    this.renderWeatherTelemetry(snapshot.weather);
    this.renderVfxTelemetry(snapshot.vfx, snapshot.tireTracks, snapshot.vehicle, snapshot.activeTier);
    this.renderRaceTelemetry(snapshot.race, snapshot.ai);
    this.renderCapabilities(snapshot.capabilities, snapshot.pipeline, snapshot.activeTier, snapshot.world);
    this.updateTelemetry(
      snapshot.performance,
      snapshot.pipeline,
      snapshot.viewport.pixelRatio,
      snapshot.dynamicScale,
      snapshot.activeTier,
      snapshot.viewport,
      snapshot.world,
      snapshot.capabilities,
      snapshot.display,
    );
  }

  public setDisplayState(display: ComputedDisplayMetrics, isFullscreen: boolean): void {
    this.cachedDisplay = display;
    for (const [id, btn] of this.resolutionButtons) {
      btn.classList.toggle('is-active', id === display.presetId);
      btn.setAttribute('aria-pressed', String(id === display.presetId));
    }
    const sliderPct = Math.round(display.userRenderScale * 100);
    if (this.renderScaleSlider.value !== String(sliderPct)) {
      this.renderScaleSlider.value = String(sliderPct);
    }
    this.renderScaleValueEl.textContent = `${sliderPct}%`;
    this.fullscreenBtn.textContent = isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)';
    this.setText('dispRes', `${display.displayWidth}×${display.displayHeight}`);
    this.setText('renderRes', `${display.renderWidth}×${display.renderHeight}`);
  }

  public setActiveTier(tier: QualityTier): void {
    for (const [id, btn] of this.tierButtons) {
      btn.classList.toggle('is-active', id === tier);
      btn.setAttribute('aria-pressed', String(id === tier));
    }
  }

  public setActiveAtmosphere(presetId: TimeOfDayPresetId): void {
    for (const [id, btn] of this.atmosphereButtons) {
      btn.classList.toggle('is-active', id === presetId);
      btn.setAttribute('aria-pressed', String(id === presetId));
    }
  }

  public setActiveCameraPreset(presetId: CameraPresetId): void {
    for (const [id, btn] of this.cameraButtons) {
      btn.classList.toggle('is-active', id === presetId);
      btn.setAttribute('aria-pressed', String(id === presetId));
    }
  }

  public updateTelemetry(
    perf: PerformanceSnapshot,
    pipeline: RenderPipelineStatus,
    pixelRatio: number,
    dynamicScale: number,
    tier: QualityTier,
    viewport: { width: number; height: number },
    world?: WorldTelemetry,
    capabilities?: GraphicsCapabilities,
    display?: ComputedDisplayMetrics,
    vehicle?: VehicleTelemetry | null,
    vfx?: VfxTelemetry | null,
    tireTracks?: TireTrackTelemetry | null,
    race?: RaceTelemetry | null,
    ai?: AITelemetrySummary | null,
    weather?: WeatherTelemetry | null,
  ): void {
    this.setText('fps', perf.fps.toFixed(1));
    this.setText('frameMs', `${perf.avgFrameMs.toFixed(1)} ms`);
    this.setText('low1', `${Math.round(perf.onePercentLowFps)} FPS`);
    const effScale = display ? display.effectiveScale : pixelRatio;
    this.setText('resScale', `${Math.round(effScale * 100)}% (dyn ${Math.round(dynamicScale * 100)}%)`);
    this.setText('draws', String(perf.drawCalls));
    this.setText('tris', perf.triangles.toLocaleString());
    this.setText('geo', String(perf.geometries));
    this.setText('tex', String(perf.textures));

    const activeDisplay = display ?? this.cachedDisplay;
    if (activeDisplay) {
      this.cachedDisplay = activeDisplay;
      this.setText('dispRes', `${activeDisplay.displayWidth}×${activeDisplay.displayHeight}`);
      this.setText('renderRes', `${activeDisplay.renderWidth}×${activeDisplay.renderHeight}`);
    } else {
      this.setText('dispRes', `${viewport.width}×${viewport.height}`);
    }

    if (vehicle !== undefined) {
      this.renderVehicleTelemetry(vehicle);
    }
    if (vfx !== undefined || tireTracks !== undefined) {
      this.renderVfxTelemetry(vfx ?? null, tireTracks ?? null, vehicle ?? null, tier);
    }
    if (race !== undefined || ai !== undefined) {
      this.renderRaceTelemetry(race ?? null, ai ?? null);
    }
    if (weather !== undefined && weather !== null) {
      this.renderWeatherTelemetry(weather);
    }

    if (capabilities) {
      this.cachedCapabilities = capabilities;
    }
    if (this.cachedCapabilities && world) {
      this.renderCapabilities(this.cachedCapabilities, pipeline, tier, world);
    }
  }

  public dispose(): void {
    this.element.remove();
  }

  private renderWeatherTelemetry(w: WeatherTelemetry): void {
    for (const [id, btn] of this.weatherButtons) {
      btn.classList.toggle('is-active', id === w.targetState);
    }
    if (this.weatherAutoToggle.checked !== w.autoCycleEnabled) {
      this.weatherAutoToggle.checked = w.autoCycleEnabled;
    }
    const rows: ReadonlyArray<[string, string]> = [
      ['Weather', `${w.label}${w.transitionProgress < 1 ? ` (${Math.round(w.transitionProgress * 100)}%)` : ''}`],
      ['Wind / Gust', `${w.windSpeedMps.toFixed(1)} m/s · ${w.gustFactor.toFixed(2)}×${w.isGusting ? ' GUST' : ''}`],
      ['Visibility', `${w.visibilityMeters} m`],
      ['Grip / Drag', `${w.gripScale.toFixed(2)}× / ${w.powderDragScale.toFixed(2)}×`],
      ['Snow Cover', `${Math.round(w.accumulationAmount * 100)}%`],
    ];
    this.weatherListEl.replaceChildren(
      ...rows.map(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'cap-row';
        const k = document.createElement('span');
        k.className = 'cap-key';
        k.textContent = key;
        const val = document.createElement('span');
        val.className = 'cap-val';
        val.textContent = value;
        row.append(k, val);
        return row;
      }),
    );
  }

  private renderVehicleTelemetry(v: VehicleTelemetry | null): void {
    if (!v) {
      this.vehicleListEl.textContent = 'Vehicle inactive';
      return;
    }
    const rows: ReadonlyArray<[string, string]> = [
      ['Speed / Gear', `${v.speedKmh.toFixed(1)} km/h (G${v.gear < 0 ? 'R' : v.gear})`],
      ['RPM / Steer', `${v.engineRpm} / ${v.steeringAngleDeg.toFixed(1)}°`],
      ['Surface', v.surface],
      ['Contacts', v.wheelContacts.map((c) => (c ? '●' : '○')).join(' ')],
      ['Susp (m)', v.suspensionTravel.map((s) => s.toFixed(2)).join(' ')],
      ['Slip Lng/Lat', `${v.longitudinalSlip.toFixed(2)} / ${v.lateralSlip.toFixed(2)} (${v.slipAngleDeg.toFixed(0)}°)`],
      ['Drift / Coll.', `${v.isDrifting ? 'YES' : 'NO'} / ${v.collisionCount} (${v.lastCollisionImpulse})`],
      ['Fixed dt', `${(v.fixedTimestep * 1000).toFixed(2)} ms`],
    ];
    this.vehicleListEl.replaceChildren(
      ...rows.map(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'cap-row';
        const k = document.createElement('span');
        k.className = 'cap-key';
        k.textContent = key;
        const val = document.createElement('span');
        val.className = 'cap-val';
        val.textContent = value;
        row.append(k, val);
        return row;
      }),
    );
  }

  private renderVfxTelemetry(
    vfx: VfxTelemetry | null,
    tracks: TireTrackTelemetry | null,
    vehicle: VehicleTelemetry | null,
    tier: QualityTier,
  ): void {
    if (!vfx) {
      this.vfxListEl.textContent = 'VFX inactive';
      return;
    }
    for (const [key, chk] of this.vfxToggleInputs) {
      if (chk.checked !== vfx.toggles[key]) chk.checked = vfx.toggles[key];
    }
    const nitroText = vehicle
      ? `${Math.round(vehicle.nitro.amount)}% (${vehicle.nitro.active ? 'BOOST' : vehicle.nitro.recharging ? 'CHG' : 'RDY'})`
      : '--';
    const rows: ReadonlyArray<[string, string]> = [
      ['Particles', `${vfx.activeParticles} / ${vfx.pooledParticles}`],
      ['Emit Rate', `${vfx.emissionRatePerSec} /s`],
      ['Nitro', nitroText],
      ['Drift Int.', vfx.driftIntensity.toFixed(2)],
      ['Track Segs', tracks ? `${tracks.activeSegments} / ${tracks.maxSegments}` : '--'],
      ['Track Mem', tracks ? `${Math.round(tracks.memoryBytes / 1024)} KB` : '--'],
      ['VFX Tier', tier],
    ];
    this.vfxListEl.replaceChildren(
      ...rows.map(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'cap-row';
        const k = document.createElement('span');
        k.className = 'cap-key';
        k.textContent = key;
        const val = document.createElement('span');
        val.className = 'cap-val';
        val.textContent = value;
        row.append(k, val);
        return row;
      }),
    );
  }

  private renderRaceTelemetry(race: RaceTelemetry | null, ai: AITelemetrySummary | null): void {
    if (!race) {
      this.raceListEl.textContent = 'Race inactive';
      return;
    }
    const rows: ReadonlyArray<[string, string]> = [
      ['Race State', race.state],
      ['Mode / Diff', `${race.mode} / ${race.difficulty}`],
      ['Position', `P${race.position} / ${race.totalRacers}`],
      ['AI Count', String(ai?.count ?? 0)],
      ['AI Avg Spd', `${ai?.avgSpeedKmh.toFixed(1) ?? '0.0'} km/h`],
      ['AI OT / Rec', `${ai?.overtakingCount ?? 0} / ${ai?.recoveringCount ?? 0}`],
      ['Wrong Way', race.wrongWay ? 'YES' : 'NO'],
      ['Countdown', race.countdownRemainingSec > 0 ? `${race.countdownRemainingSec.toFixed(1)}s` : '--'],
    ];
    this.raceListEl.replaceChildren(
      ...rows.map(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'cap-row';
        const k = document.createElement('span');
        k.className = 'cap-key';
        k.textContent = key;
        const val = document.createElement('span');
        val.className = 'cap-val';
        val.textContent = value;
        row.append(k, val);
        return row;
      }),
    );
  }

  private renderCapabilities(
    cap: GraphicsCapabilities,
    pipeline: RenderPipelineStatus,
    tier: QualityTier,
    world: WorldTelemetry,
  ): void {
    const profile = getGraphicsProfile(tier);
    const totalProps =
      world.props.rocks +
      world.props.iceBoulders +
      world.props.glaciers +
      world.props.snowMounds +
      world.props.pineTrees +
      world.props.trackMarkers;

    const rows: ReadonlyArray<[string, string]> = [
      ['GPU', cap.renderer],
      ['Class', `${cap.classification} (rec: ${cap.recommendedTier})`],
      ['HDR Target', pipeline.renderTargetType],
      ['Bloom / Grade', `${pipeline.bloomActive ? 'ON' : 'OFF'} / ${pipeline.colorGradingActive ? 'ON' : 'OFF'}`],
      [
        'CSM Shadows',
        world.shadows.csmActive
          ? `${world.shadows.cascadeCount}×${world.shadows.mapSize}px (${world.shadows.maxFar}m)`
          : 'OFF',
      ],
      [
        'Planar Lake',
        world.lake.planarActive
          ? `${world.lake.textureWidth}px / ${world.lake.parallaxSteps}p${world.lake.secondaryCracks ? '+B' : ''} (${world.lake.reflectionRenders})`
          : 'OFF (Fresnel)',
      ],
      [
        'Fog / Mist',
        `${world.atmosphere.fogQuality} / ${world.mist.lakeMistLayers}L${world.mist.glacierFogActive ? '+G' : ''}`,
      ],
      [
        'Rays / AO',
        `${world.atmosphere.godRaysEnabled ? `${world.atmosphere.godRaySamples}t` : 'OFF'} / ${world.atmosphere.contactShadowsEnabled ? 'ON' : 'OFF'}`,
      ],
      ['Snow / Track', `${world.atmosphere.snowParticles}p / ${world.trackLengthMeters}m`],
      ['Props / Coll.', `${totalProps} inst / ${world.colliderCounts.boundaries + world.colliderCounts.obstacles}`],
      ['LOD Dist', `${profile.props.lodDistance}m`],
      ['WebGPU API', cap.webgpuApiPresent ? 'Detected (WebGL2 active)' : 'Not available'],
    ];

    this.capListEl.replaceChildren(
      ...rows.map(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'cap-row';
        const k = document.createElement('span');
        k.className = 'cap-key';
        k.textContent = key;
        const v = document.createElement('span');
        v.className = 'cap-val';
        v.textContent = value;
        row.append(k, v);
        return row;
      }),
    );

    const note =
      this.cachedDisplay?.gpuCapReason ??
      pipeline.fallbackReason ??
      world.lake.fallbackReason;
    if (note) {
      this.fallbackNoteEl.textContent = note;
      this.fallbackNoteEl.hidden = false;
    } else if (!cap.debugRendererInfoExposed) {
      this.fallbackNoteEl.textContent =
        'WEBGL_debug_renderer_info is hidden by browser privacy settings; GPU identity is not spoofed.';
      this.fallbackNoteEl.hidden = false;
    } else {
      this.fallbackNoteEl.hidden = true;
    }
  }

  public setVisible(visible: boolean): void {
    this.element.hidden = !visible;
  }

  private setText(key: string, value: string): void {
    const el = this.metricsEls[key];
    if (el) el.textContent = value;
  }

  private createSection(title: string): HTMLElement {
    const section = document.createElement('div');
    section.className = 'panel-section';
    const heading = document.createElement('div');
    heading.className = 'panel-heading';
    heading.textContent = title;
    section.appendChild(heading);
    return section;
  }
}
