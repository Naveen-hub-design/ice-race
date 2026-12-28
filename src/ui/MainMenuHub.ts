import { RESOLUTION_PRESETS, type ResolutionPresetId } from '@/config/displayConfig';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import { QUALITY_TIER_ORDER, type QualityTier } from '@/config/graphicsProfiles';
import type { GameSettings } from '@/config/settingsConfig';
import {
  ACCENT_COLOR_OPTIONS,
  BODY_PAINT_OPTIONS,
  HEADLIGHT_COLOR_OPTIONS,
  LIVERY_OPTIONS,
  RIM_COLOR_OPTIONS,
  VEHICLE_VARIANTS,
  WHEEL_FINISH_OPTIONS,
  getDefaultCustomization,
  getVehicleSpecReadout,
  getVehicleVariant,
  type VehicleCustomization,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import { ACHIEVEMENTS } from '@/progression/ProgressionManager';
import type { SaveDataV1 } from '@/progression/SaveSystem';

export type HubScreenId =
  | 'hidden'
  | 'main'
  | 'garage'
  | 'vehicles'
  | 'settings'
  | 'records'
  | 'credits';

export interface MainMenuHubCallbacks {
  onPlayQuick: () => void;
  onOpenQuickRaceSetup: () => void;
  onOpenTimeTrialSetup: () => void;
  onOpenScreen: (screen: HubScreenId) => void;
  onPreviewVehicle: (variantId: VehicleVariantId, custom: VehicleCustomization) => void;
  onSelectVehicle: (variantId: VehicleVariantId) => boolean;
  onSaveCustomization: (variantId: VehicleVariantId, custom: VehicleCustomization) => VehicleCustomization;
  onApplySettings: (settings: GameSettings) => void;
  onGetPacingInfo?: (cap?: number) => { uniformForCap: boolean; note: string };
  onExportSave: () => string;
  onImportSave: (json: string) => boolean;
  onUiCue: (kind: 'click' | 'select' | 'customize' | 'transition') => void;
}

/**
 * M8 standalone polished hub UI containing:
 * - Main Menu (Play, Quick Race, Time Trial, Garage, Vehicle Selection, Settings, Records, Credits)
 * - Interactive Garage & Vehicle Selection (live preview, 3 variants, 6 customization categories)
 * - Persistent Settings (volumes, quality, display, render scale, camera, motion, snow, save export/import)
 * - Player Profile, Records & Achievements
 * - Credits
 * Keeps center/right viewport transparent & pointer-events-none in Garage/Menu so the live
 * alpine 3D vehicle showcase & OrbitControls remain completely interactive.
 */
export class MainMenuHub {
  public readonly element: HTMLElement;
  private readonly callbacks: MainMenuHubCallbacks;
  private screen: HubScreenId = 'hidden';
  private saveData: SaveDataV1;

  private previewVariantId: VehicleVariantId = 'apex-x';
  private draftCustom: VehicleCustomization;
  private recordsTab: 'profile' | 'achievements' = 'profile';
  private statusMessage = '';

  constructor(parent: HTMLElement, initialSave: SaveDataV1, callbacks: MainMenuHubCallbacks) {
    this.callbacks = callbacks;
    this.saveData = initialSave;
    this.previewVariantId = initialSave.selectedVehicleId;
    this.draftCustom = { ...initialSave.customizationsByVehicle[this.previewVariantId] };

    this.element = document.createElement('div');
    this.element.className = 'hub-root';
    this.element.setAttribute('data-testid', 'main-menu-hub');
    this.element.hidden = true;
    parent.appendChild(this.element);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public getScreen(): HubScreenId {
    return this.screen;
  }

  public setSaveData(data: SaveDataV1): void {
    this.saveData = data;
    if (this.screen !== 'garage' && this.screen !== 'vehicles') {
      this.previewVariantId = data.selectedVehicleId;
      this.draftCustom = { ...data.customizationsByVehicle[data.selectedVehicleId] };
    }
    if (this.screen !== 'hidden') {
      this.render();
    }
  }

  public show(screen: HubScreenId, data?: SaveDataV1): void {
    if (data) this.saveData = data;
    const prev = this.screen;
    this.screen = screen;
    this.statusMessage = '';
    if (screen === 'garage' || screen === 'vehicles') {
      if (prev !== 'garage' && prev !== 'vehicles') {
        this.previewVariantId = this.saveData.selectedVehicleId;
        this.draftCustom = { ...this.saveData.customizationsByVehicle[this.previewVariantId] };
      }
      this.callbacks.onPreviewVehicle(this.previewVariantId, this.draftCustom);
    } else if (prev === 'garage' || prev === 'vehicles') {
      // Restore the actually equipped vehicle when exiting Garage / Vehicle Bay without equipping.
      const eq = this.saveData.selectedVehicleId;
      this.previewVariantId = eq;
      this.draftCustom = { ...this.saveData.customizationsByVehicle[eq] };
      this.callbacks.onPreviewVehicle(eq, this.draftCustom);
    }
    this.element.hidden = screen === 'hidden';
    if (screen !== 'hidden') {
      this.render();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.element.remove();
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.screen === 'hidden') return;
    if (e.code === 'Escape' && this.screen !== 'main') {
      e.preventDefault();
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
      return;
    }
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      const buttons = Array.from(this.element.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      if (buttons.length === 0) return;
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const delta = e.code === 'ArrowDown' ? 1 : -1;
      const next = idx < 0 ? 0 : (idx + delta + buttons.length) % buttons.length;
      buttons[next]?.focus();
      e.preventDefault();
    }
  };

  private render(): void {
    this.element.className = `hub-root is-${this.screen}`;
    if (this.screen === 'main') {
      this.renderMainMenu();
    } else if (this.screen === 'vehicles') {
      this.renderVehicleSelection();
    } else if (this.screen === 'garage') {
      this.renderGarageCustomization();
    } else if (this.screen === 'settings') {
      this.renderSettings();
    } else if (this.screen === 'records') {
      this.renderRecords();
    } else if (this.screen === 'credits') {
      this.renderCredits();
    }
  }

  private renderMainMenu(): void {
    const activeVariant = getVehicleVariant(this.saveData.selectedVehicleId);
    const p = this.saveData.profile;
    this.element.innerHTML = `
      <nav class="hub-rail" aria-label="Main Menu">
        <div class="hub-brand-block">
          <div class="hub-kicker">${ENGINE_CONFIG.subtitle.toUpperCase()}</div>
          <h1 class="hub-logo">${ENGINE_CONFIG.title}</h1>
          <div class="hub-driver-chip">
            <span class="chip-name">${escapeHtml(p.driverName)}</span>
            <span class="chip-sep">·</span>
            <span class="chip-car">${escapeHtml(activeVariant.name)}</span>
          </div>
        </div>

        <div class="hub-nav-list">
          <button type="button" class="hub-nav-btn is-primary" data-nav="play" data-testid="menu-btn-play">Play</button>
          <button type="button" class="hub-nav-btn" data-nav="quick-race" data-testid="menu-btn-quick-race">Quick Race</button>
          <button type="button" class="hub-nav-btn" data-nav="time-trial" data-testid="menu-btn-time-trial">Time Trial</button>
          <button type="button" class="hub-nav-btn" data-nav="garage" data-testid="menu-btn-garage">Garage</button>
          <button type="button" class="hub-nav-btn" data-nav="vehicles" data-testid="menu-btn-vehicles">Vehicle Selection</button>
          <button type="button" class="hub-nav-btn" data-nav="settings" data-testid="menu-btn-settings">Settings</button>
          <button type="button" class="hub-nav-btn" data-nav="records" data-testid="menu-btn-records">Records</button>
          <button type="button" class="hub-nav-btn" data-nav="credits" data-testid="menu-btn-credits">Credits</button>
        </div>

        <div class="hub-footer-meta">
          <span>${this.saveData.achievements.length}/${ACHIEVEMENTS.length} Achievements</span>
          <span>${p.wins} Wins · ${Math.round(p.totalDistanceMeters / 100) / 10} km</span>
        </div>
      </nav>
      <div class="hub-showcase-badge" aria-hidden="true">
        <div class="showcase-title">${escapeHtml(activeVariant.name)}</div>
        <div class="showcase-sub">${escapeHtml(activeVariant.tagline)}</div>
      </div>
    `;

    this.element.querySelector('[data-nav="play"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onPlayQuick();
    });
    this.element.querySelector('[data-nav="quick-race"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('select');
      this.callbacks.onOpenQuickRaceSetup();
    });
    this.element.querySelector('[data-nav="time-trial"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('select');
      this.callbacks.onOpenTimeTrialSetup();
    });
    for (const target of ['garage', 'vehicles', 'settings', 'records', 'credits'] as const) {
      this.element.querySelector(`[data-nav="${target}"]`)?.addEventListener('click', () => {
        this.callbacks.onUiCue('transition');
        this.callbacks.onOpenScreen(target);
      });
    }
  }

  private renderVehicleSelection(): void {
    const cardsHtml = VEHICLE_VARIANTS.map((v) => {
      const unlocked = this.saveData.unlockedVehicles.includes(v.id);
      const isSelected = this.saveData.selectedVehicleId === v.id;
      const isPreview = this.previewVariantId === v.id;
      const spec = getVehicleSpecReadout(v.id);
      const gripDelta = spec.powderGripPct - 100;
      const gripText = gripDelta === 0 ? 'STD' : `${gripDelta > 0 ? '+' : ''}${gripDelta}%`;
      return `
        <div class="veh-card${isPreview ? ' is-preview' : ''}${unlocked ? '' : ' is-locked'}" data-testid="veh-card-${v.id}">
          <div class="veh-head">
            <span class="veh-name">${escapeHtml(v.name)}</span>
            <span class="veh-badge${isSelected ? ' is-active' : ''}">${isSelected ? 'EQUIPPED' : unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
          </div>
          <div class="veh-tagline">${escapeHtml(v.tagline)}</div>
          <div class="veh-stats">
            ${statRow('SPD', spec.bars.speed, `${spec.topSpeedKmh} km/h`)}
            ${statRow('ACC', spec.bars.accel, `${spec.powerToWeightMps2.toFixed(2)} m/s²`)}
            ${statRow('HND', spec.bars.handling, `${spec.handlingPct}%`)}
            ${statRow('SNW', spec.bars.grip, `${gripText}`)}
          </div>
          <div class="veh-meta-line">Mass: ${spec.massKg} kg</div>
          <div class="veh-foot">
            <span class="veh-unlock">${escapeHtml(v.unlockLabel)}</span>
            <div class="veh-btns">
              <button type="button" class="mini-btn" data-preview="${v.id}" data-testid="veh-preview-${v.id}">Preview</button>
              <button type="button" class="mini-btn is-accent" data-equip="${v.id}" data-testid="veh-equip-${v.id}" ${unlocked ? '' : 'disabled'}>${isSelected ? 'Selected' : 'Select'}</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    this.element.innerHTML = `
      <aside class="hub-drawer" data-testid="vehicle-selection-panel">
        <div class="drawer-head">
          <div>
            <div class="hub-kicker">VEHICLE BAY</div>
            <h2 class="drawer-title">Vehicle Selection</h2>
          </div>
          <button type="button" class="ui-btn" data-back="main" data-testid="hub-back-btn">Back</button>
        </div>
        <div class="drawer-tabs">
          <button type="button" class="ui-btn is-active" data-tab="vehicles">Select Vehicle</button>
          <button type="button" class="ui-btn" data-tab="garage">Customize</button>
        </div>
        <div class="veh-list">${cardsHtml}</div>
        ${this.statusMessage ? `<div class="hub-status">${escapeHtml(this.statusMessage)}</div>` : ''}
      </aside>
      <div class="garage-orbit-hint">Drag to rotate · Scroll to zoom</div>
    `;

    this.element.querySelector('[data-back="main"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
    });
    this.element.querySelector('[data-tab="garage"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('select');
      this.callbacks.onOpenScreen('garage');
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset['preview'] as VehicleVariantId;
        this.previewVariantId = vid;
        this.draftCustom = { ...this.saveData.customizationsByVehicle[vid] };
        this.callbacks.onUiCue('select');
        this.callbacks.onPreviewVehicle(vid, this.draftCustom);
        this.render();
      });
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset['equip'] as VehicleVariantId;
        if (this.callbacks.onSelectVehicle(vid)) {
          this.previewVariantId = vid;
          this.draftCustom = { ...this.saveData.customizationsByVehicle[vid] };
          this.statusMessage = `Equipped ${getVehicleVariant(vid).name}.`;
          this.callbacks.onUiCue('customize');
          this.callbacks.onPreviewVehicle(vid, this.draftCustom);
          this.render();
        }
      });
    });
  }

  private renderGarageCustomization(): void {
    const v = getVehicleVariant(this.previewVariantId);
    const unlocked = this.saveData.unlockedVehicles.includes(v.id);

    this.element.innerHTML = `
      <aside class="hub-drawer" data-testid="garage-panel">
        <div class="drawer-head">
          <div>
            <div class="hub-kicker">GARAGE · ${escapeHtml(v.name.toUpperCase())}</div>
            <h2 class="drawer-title">Customization</h2>
          </div>
          <button type="button" class="ui-btn" data-back="main" data-testid="hub-back-btn">Back</button>
        </div>
        <div class="drawer-tabs">
          <button type="button" class="ui-btn" data-tab="vehicles">Select Vehicle</button>
          <button type="button" class="ui-btn is-active" data-tab="garage">Customize</button>
        </div>

        <div class="cust-scroll">
          <div class="cust-group">
            <div class="race-group-label">BODY PAINT</div>
            <div class="swatch-grid">
              ${BODY_PAINT_OPTIONS.map(
                (o) => `<button type="button" class="swatch-btn${this.draftCustom.bodyPaintId === o.id ? ' is-active' : ''}" data-cat="bodyPaintId" data-val="${o.id}" data-testid="paint-${o.id}" title="${escapeHtml(o.label)}" style="background:${o.hex}"></button>`,
              ).join('')}
            </div>
          </div>

          <div class="cust-group">
            <div class="race-group-label">LIVERY</div>
            <div class="segmented-row cols-2">
              ${LIVERY_OPTIONS.map((o) => {
                const livOk = this.saveData.unlockedLiveries.includes(o.id);
                return `<button type="button" class="ui-btn${this.draftCustom.liveryId === o.id ? ' is-active' : ''}" data-cat="liveryId" data-val="${o.id}" data-testid="livery-${o.id}" ${livOk ? '' : 'disabled'} title="${escapeHtml(o.unlockLabel)}">${escapeHtml(o.label)}${livOk ? '' : ' 🔒'}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="cust-group">
            <div class="race-group-label">WHEEL FINISH</div>
            <div class="segmented-row cols-4">
              ${WHEEL_FINISH_OPTIONS.map(
                (o) => `<button type="button" class="ui-btn${this.draftCustom.wheelFinishId === o.id ? ' is-active' : ''}" data-cat="wheelFinishId" data-val="${o.id}" data-testid="wfin-${o.id}">${escapeHtml(o.label)}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="cust-group">
            <div class="race-group-label">RIM COLOR</div>
            <div class="swatch-grid cols-5">
              ${RIM_COLOR_OPTIONS.map(
                (o) => `<button type="button" class="swatch-btn${this.draftCustom.rimColorId === o.id ? ' is-active' : ''}" data-cat="rimColorId" data-val="${o.id}" data-testid="rim-${o.id}" title="${escapeHtml(o.label)}" style="background:${o.hex}"></button>`,
              ).join('')}
            </div>
          </div>

          <div class="cust-group">
            <div class="race-group-label">ACCENT COLOR</div>
            <div class="swatch-grid cols-5">
              ${ACCENT_COLOR_OPTIONS.map(
                (o) => `<button type="button" class="swatch-btn${this.draftCustom.accentColorId === o.id ? ' is-active' : ''}" data-cat="accentColorId" data-val="${o.id}" data-testid="accent-${o.id}" title="${escapeHtml(o.label)}" style="background:${o.hex}"></button>`,
              ).join('')}
            </div>
          </div>

          <div class="cust-group">
            <div class="race-group-label">HEADLIGHT TINT</div>
            <div class="segmented-row cols-4">
              ${HEADLIGHT_COLOR_OPTIONS.map(
                (o) => `<button type="button" class="ui-btn${this.draftCustom.headlightColorId === o.id ? ' is-active' : ''}" data-cat="headlightColorId" data-val="${o.id}" data-testid="headlight-${o.id}">${escapeHtml(o.label)}</button>`,
              ).join('')}
            </div>
          </div>
        </div>

        ${this.statusMessage ? `<div class="hub-status" data-testid="garage-status">${escapeHtml(this.statusMessage)}</div>` : ''}
        <div class="cust-actions">
          <button type="button" class="ui-btn is-primary" data-cust-action="save" data-testid="garage-save-btn" ${unlocked ? '' : 'disabled'}>Save Look</button>
          <button type="button" class="ui-btn" data-cust-action="restore" data-testid="garage-restore-btn">Restore</button>
          <button type="button" class="ui-btn" data-cust-action="reset" data-testid="garage-reset-btn">Reset</button>
        </div>
      </aside>
      <div class="garage-orbit-hint">Drag to rotate · Scroll to zoom</div>
    `;

    this.element.querySelector('[data-back="main"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
    });
    this.element.querySelector('[data-tab="vehicles"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('select');
      this.callbacks.onOpenScreen('vehicles');
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset['cat'] as keyof VehicleCustomization;
        const val = btn.dataset['val']!;
        this.draftCustom = { ...this.draftCustom, [cat]: val };
        this.callbacks.onUiCue('customize');
        this.callbacks.onPreviewVehicle(this.previewVariantId, this.draftCustom);
        this.statusMessage = 'Unsaved preview';
        this.render();
      });
    });
    this.element.querySelector('[data-cust-action="save"]')?.addEventListener('click', () => {
      const saved = this.callbacks.onSaveCustomization(this.previewVariantId, this.draftCustom);
      this.draftCustom = { ...saved };
      this.callbacks.onPreviewVehicle(this.previewVariantId, this.draftCustom);
      this.statusMessage = 'Customization saved to profile.';
      this.callbacks.onUiCue('select');
      this.render();
    });
    this.element.querySelector('[data-cust-action="restore"]')?.addEventListener('click', () => {
      this.draftCustom = { ...this.saveData.customizationsByVehicle[this.previewVariantId] };
      this.callbacks.onPreviewVehicle(this.previewVariantId, this.draftCustom);
      this.statusMessage = 'Restored saved look.';
      this.callbacks.onUiCue('click');
      this.render();
    });
    this.element.querySelector('[data-cust-action="reset"]')?.addEventListener('click', () => {
      this.draftCustom = getDefaultCustomization(this.previewVariantId);
      this.callbacks.onPreviewVehicle(this.previewVariantId, this.draftCustom);
      this.statusMessage = 'Reset to factory default (click Save Look to keep).';
      this.callbacks.onUiCue('click');
      this.render();
    });
  }

  private renderSettings(): void {
    const s = { ...this.saveData.settings };
    this.element.innerHTML = `
      <aside class="hub-drawer hub-wide" data-testid="settings-panel">
        <div class="drawer-head">
          <div>
            <div class="hub-kicker">SYSTEM PREFERENCES</div>
            <h2 class="drawer-title">Settings</h2>
          </div>
          <button type="button" class="ui-btn" data-back="main" data-testid="hub-back-btn">Back</button>
        </div>

        <div class="settings-grid">
          <div class="panel-section">
            <div class="panel-heading">Audio</div>
            ${sliderRow('Master', 'masterVolume', Math.round(s.masterVolume * 100), 0, 100, 5, '%')}
            ${sliderRow('Engine', 'engineVolume', Math.round(s.engineVolume * 100), 0, 100, 5, '%')}
            ${sliderRow('Effects', 'effectsVolume', Math.round(s.effectsVolume * 100), 0, 100, 5, '%')}
            ${sliderRow('Ambience', 'musicVolume', Math.round(s.musicVolume * 100), 0, 100, 5, '%')}
          </div>

          <div class="panel-section">
            <div class="panel-heading">Graphics & Display</div>
            <div class="race-group-label">QUALITY TIER</div>
            <div class="segmented-row cols-4">
              ${QUALITY_TIER_ORDER.map(
                (t) => `<button type="button" class="ui-btn${s.qualityTier === t ? ' is-active' : ''}" data-set-tier="${t}" data-testid="set-tier-${t}">${t}</button>`,
              ).join('')}
            </div>
            <div class="race-group-label" style="margin-top:6px;">DISPLAY RESOLUTION</div>
            <div class="segmented-row cols-5">
              ${RESOLUTION_PRESETS.map(
                (r) => `<button type="button" class="ui-btn${s.resolutionPreset === r.id ? ' is-active' : ''}" data-set-res="${r.id}" data-testid="set-res-${r.id}">${r.shortLabel}</button>`,
              ).join('')}
            </div>
            ${sliderRow('Render Scale', 'renderScale', Math.round(s.renderScale * 100), 50, 100, 5, '%')}
            ${sliderRow('Snow Intensity', 'snowIntensity', Math.round(s.snowIntensity * 100), 25, 150, 5, '%')}
          </div>

          <div class="panel-section">
            <div class="panel-heading">Gameplay & Presentation</div>
            <div class="race-group-label">DEFAULT CAMERA</div>
            <div class="segmented-row cols-3">
              ${(['chase-near', 'chase-far', 'hood'] as const).map(
                (c) => `<button type="button" class="ui-btn${s.cameraMode === c ? ' is-active' : ''}" data-set-cam="${c}">${c === 'chase-near' ? 'Near' : c === 'chase-far' ? 'Far' : 'Hood'}</button>`,
              ).join('')}
            </div>
            <div class="race-group-label" style="margin-top:6px;">FRAME RATE CAP</div>
            <div class="segmented-row cols-4">
              ${([
                [60, '60 FPS'],
                [45, '45 FPS'],
                [30, '30 FPS'],
                [0, 'Uncapped'],
              ] as const).map(
                ([cap, lbl]) => `<button type="button" class="ui-btn${s.frameRateCap === cap ? ' is-active' : ''}" data-set-fps="${cap}" data-testid="set-fps-${cap}">${lbl}</button>`,
              ).join('')}
            </div>
            ${(() => {
              const pInfo = this.callbacks.onGetPacingInfo?.(s.frameRateCap);
              if (!pInfo?.note) return '';
              const tone = pInfo.uniformForCap ? 'opacity:0.78;' : 'color:#ffc87a;';
              return `<div class="cap-val" data-testid="fps-pacing-note" style="font-size:10px;line-height:1.35;margin-top:4px;${tone}">${escapeHtml(pInfo.note)}</div>`;
            })()}
            <label class="control-row"><span>VSync (Browser rAF Sync)</span><input type="checkbox" data-set-bool="vsync" ${s.vsync ? 'checked' : ''} /></label>
            <label class="control-row"><span>Motion & Shake Effects</span><input type="checkbox" data-set-bool="motionEffects" ${s.motionEffects ? 'checked' : ''} /></label>
            <div class="control-row"><span>Language</span><span class="cap-val">English (en)</span></div>
          </div>

          <div class="panel-section">
            <div class="panel-heading">Save Data Backup</div>
            <div class="save-backup-row">
              <button type="button" class="ui-btn" data-save-export data-testid="export-save-btn">Export Save JSON</button>
              <button type="button" class="ui-btn" data-save-import data-testid="import-save-btn">Import Save JSON</button>
            </div>
            <textarea class="save-json-box" data-testid="save-json-box" rows="4" placeholder="Exported JSON appears here, or paste JSON to import..."></textarea>
          </div>
        </div>

        ${this.statusMessage ? `<div class="hub-status" data-testid="settings-status">${escapeHtml(this.statusMessage)}</div>` : ''}
      </aside>
    `;

    const commit = (next: GameSettings) => {
      this.saveData.settings = next;
      this.callbacks.onApplySettings(next);
    };

    this.element.querySelector('[data-back="main"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
    });
    this.element.querySelectorAll<HTMLInputElement>('[data-set-range]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset['setRange'] as keyof GameSettings;
        const val = Number(input.value) / 100;
        const lbl = this.element.querySelector(`[data-range-val="${key}"]`);
        if (lbl) lbl.textContent = `${input.value}%`;
        commit({ ...this.saveData.settings, [key]: val });
      });
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-set-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiCue('select');
        commit({ ...this.saveData.settings, qualityTier: btn.dataset['setTier'] as QualityTier });
        this.render();
      });
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-set-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiCue('select');
        commit({ ...this.saveData.settings, resolutionPreset: btn.dataset['setRes'] as ResolutionPresetId });
        this.render();
      });
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-set-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiCue('select');
        commit({ ...this.saveData.settings, cameraMode: btn.dataset['setCam'] as GameSettings['cameraMode'] });
        this.render();
      });
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-set-fps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiCue('select');
        commit({ ...this.saveData.settings, frameRateCap: Number(btn.dataset['setFps']) as 0 | 30 | 45 | 60 });
        this.render();
      });
    });
    this.element.querySelectorAll<HTMLInputElement>('[data-set-bool]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const key = chk.dataset['setBool'] as 'vsync' | 'motionEffects';
        commit({ ...this.saveData.settings, [key]: chk.checked });
      });
    });
    const box = this.element.querySelector<HTMLTextAreaElement>('[data-testid="save-json-box"]')!;
    this.element.querySelector('[data-save-export]')?.addEventListener('click', () => {
      box.value = this.callbacks.onExportSave();
      this.statusMessage = 'Save exported into text box.';
      this.callbacks.onUiCue('click');
      this.element.querySelector('[data-testid="settings-status"]')?.remove();
      const sDiv = document.createElement('div');
      sDiv.className = 'hub-status';
      sDiv.setAttribute('data-testid', 'settings-status');
      sDiv.textContent = this.statusMessage;
      this.element.querySelector('.hub-drawer')?.appendChild(sDiv);
    });
    this.element.querySelector('[data-save-import]')?.addEventListener('click', () => {
      const ok = this.callbacks.onImportSave(box.value);
      this.statusMessage = ok ? 'Save imported & validated.' : 'Invalid save JSON — existing save kept intact.';
      this.callbacks.onUiCue(ok ? 'customize' : 'click');
      this.render();
    });
  }

  private renderRecords(): void {
    const p = this.saveData.profile;
    const bestLap = p.bestLapByEvent['alpine-valley-circuit'];
    const bestTt = p.timeTrialBestByEvent['alpine-valley-circuit'];
    const unlockedCount = this.saveData.achievements.length;

    const bodyHtml =
      this.recordsTab === 'profile'
        ? `
          <div class="records-grid" data-testid="profile-stats-grid">
            ${metricCard('Total Races', String(p.totalRaces))}
            ${metricCard('Wins', String(p.wins))}
            ${metricCard('Podiums', String(p.podiums))}
            ${metricCard('Time Trials', String(p.timeTrialsCompleted))}
            ${metricCard('Distance', `${(p.totalDistanceMeters / 1000).toFixed(2)} km`)}
            ${metricCard('Drift Time', `${p.driftSeconds.toFixed(1)} s`)}
            ${metricCard('Nitro Burn', `${p.nitroSeconds.toFixed(1)} s`)}
            ${metricCard('Clean Races', String(p.cleanRaces))}
          </div>
          <div class="panel-section" style="margin-top:10px;">
            <div class="panel-heading">Event Records · Alpine Valley Open</div>
            <div class="metrics-grid">
              <div class="metric-item"><span class="metric-label">Best Lap</span><span class="metric-value">${bestLap ? fmtSec(bestLap) : '--:--.-'}</span></div>
              <div class="metric-item"><span class="metric-label">Time Trial PB</span><span class="metric-value">${bestTt ? fmtSec(bestTt) : '--:--.-'}</span></div>
              <div class="metric-item"><span class="metric-label">Vehicles</span><span class="metric-value">${this.saveData.unlockedVehicles.length}/${VEHICLE_VARIANTS.length}</span></div>
              <div class="metric-item"><span class="metric-label">Liveries</span><span class="metric-value">${this.saveData.unlockedLiveries.length}/${LIVERY_OPTIONS.length}</span></div>
            </div>
          </div>
        `
        : `
          <div class="ach-list" data-testid="achievements-list">
            ${ACHIEVEMENTS.map((a) => {
              const ok = this.saveData.achievements.includes(a.id);
              return `
                <div class="ach-card${ok ? ' is-unlocked' : ''}" data-testid="ach-${a.id}">
                  <div class="ach-dot">${ok ? '✓' : '·'}</div>
                  <div class="ach-copy">
                    <div class="ach-title">${escapeHtml(a.title)}</div>
                    <div class="ach-desc">${escapeHtml(a.description)}</div>
                  </div>
                  <span class="veh-badge${ok ? ' is-active' : ''}">${ok ? 'UNLOCKED' : 'LOCKED'}</span>
                </div>
              `;
            }).join('')}
          </div>
        `;

    this.element.innerHTML = `
      <aside class="hub-drawer hub-wide" data-testid="records-panel">
        <div class="drawer-head">
          <div>
            <div class="hub-kicker">${escapeHtml(p.driverName)} · ${unlockedCount}/${ACHIEVEMENTS.length} ACHIEVEMENTS</div>
            <h2 class="drawer-title">Records & Profile</h2>
          </div>
          <button type="button" class="ui-btn" data-back="main" data-testid="hub-back-btn">Back</button>
        </div>
        <div class="drawer-tabs">
          <button type="button" class="ui-btn${this.recordsTab === 'profile' ? ' is-active' : ''}" data-rtab="profile" data-testid="tab-profile">Profile & Records</button>
          <button type="button" class="ui-btn${this.recordsTab === 'achievements' ? ' is-active' : ''}" data-rtab="achievements" data-testid="tab-achievements">Achievements (${unlockedCount}/${ACHIEVEMENTS.length})</button>
        </div>
        ${bodyHtml}
      </aside>
    `;

    this.element.querySelector('[data-back="main"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-rtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.recordsTab = btn.dataset['rtab'] as 'profile' | 'achievements';
        this.callbacks.onUiCue('click');
        this.render();
      });
    });
  }

  private renderCredits(): void {
    this.element.innerHTML = `
      <aside class="hub-drawer" data-testid="credits-panel">
        <div class="drawer-head">
          <div>
            <div class="hub-kicker">${ENGINE_CONFIG.title} · v${ENGINE_CONFIG.version}</div>
            <h2 class="drawer-title">Credits</h2>
          </div>
          <button type="button" class="ui-btn" data-back="main" data-testid="hub-back-btn">Back</button>
        </div>
        <div class="credits-copy">
          <p><strong>ICEBOUND — Extreme Ice Racing</strong> is an original procedural WebGL2 alpine racing game built from the ground up with zero copyrighted assets.</p>
          <div class="panel-section">
            <div class="panel-heading">Core Technology</div>
            <div class="cap-list">
              <div class="cap-row"><span class="cap-key">Renderer</span><span class="cap-val">Three.js (WebGL2 + Custom GLSL)</span></div>
              <div class="cap-row"><span class="cap-key">Physics</span><span class="cap-val">Rapier 3D (DynamicRayCastVehicle)</span></div>
              <div class="cap-row"><span class="cap-key">Audio</span><span class="cap-val">Procedural Web Audio Synthesizer</span></div>
              <div class="cap-row"><span class="cap-key">Tooling</span><span class="cap-val">TypeScript · Vite · Vitest · Playwright</span></div>
            </div>
          </div>
        </div>
      </aside>
    `;
    this.element.querySelector('[data-back="main"]')?.addEventListener('click', () => {
      this.callbacks.onUiCue('transition');
      this.callbacks.onOpenScreen('main');
    });
  }
}

function statRow(label: string, val: number, readout?: string): string {
  return `<div class="stat-row"><span>${label}</span><div class="stat-track"><div class="stat-fill" style="width:${Math.max(5, Math.min(100, val))}%"></div></div><span class="stat-val">${readout ?? String(val)}</span></div>`;
}

function sliderRow(
  label: string,
  key: keyof GameSettings,
  value: number,
  min: number,
  max: number,
  step: number,
  suffix: string,
): string {
  return `
    <div class="control-row">
      <span>${label}</span>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-set-range="${key}" data-testid="set-range-${key}" />
      <span class="range-val" data-range-val="${key}">${value}${suffix}</span>
    </div>
  `;
}

function metricCard(label: string, value: string): string {
  return `<div class="rec-card"><div class="rec-label">${label}</div><div class="rec-val">${value}</div></div>`;
}

function fmtSec(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
