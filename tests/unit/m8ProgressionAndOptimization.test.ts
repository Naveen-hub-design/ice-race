import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_SETTINGS, sanitizeSettings } from '@/config/settingsConfig';
import {
  VEHICLE_VARIANTS,
  getDefaultCustomization,
  resolveCustomizationToLivery,
  sanitizeCustomization,
} from '@/config/vehiclesCatalog';
import { ACHIEVEMENTS, ProgressionManager } from '@/progression/ProgressionManager';
import {
  SAVE_STORAGE_KEY,
  createDefaultSave,
  exportSaveJson,
  importSaveJson,
  loadSave,
  migrateAndValidateSave,
  persistSave,
  type StorageLike,
} from '@/progression/SaveSystem';
import { RallyTruckModel } from '@/vehicles/RallyTruckModel';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const HEADLIGHT_SPEC = {
  color: '#eaf4ff',
  intensity: 24,
  distance: 75,
  angleRad: 0.44,
  penumbra: 0.45,
  nitroBloomThresholdHint: 0.92,
};

function countMeshes(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) count++;
  });
  return count;
}

describe('M8 SaveSystem, Progression, Customization & Render Optimization', () => {
  it('creates safe default profile and recovers cleanly from corrupted save JSON', () => {
    const emptyStore = createMemoryStorage();
    const fresh = loadSave(emptyStore);
    expect(fresh.recoveredFromCorrupt).toBe(false);
    expect(fresh.data.schemaVersion).toBe(1);
    expect(fresh.data.selectedVehicleId).toBe('apex-x');
    expect(fresh.data.unlockedVehicles).toEqual(['apex-x']);
    expect(fresh.data.achievements).toEqual([]);

    const corruptStore = createMemoryStorage({ [SAVE_STORAGE_KEY]: '{not-valid-json' });
    const recovered = loadSave(corruptStore);
    expect(recovered.recoveredFromCorrupt).toBe(true);
    expect(recovered.data.selectedVehicleId).toBe('apex-x');
    expect(corruptStore.getItem(SAVE_STORAGE_KEY)).toContain('"schemaVersion":1');
  });

  it('migrates legacy v0 flat profiles and rejects invalid/locked selections', () => {
    const legacy = {
      driverName: 'NordicAce',
      totalRaces: 3,
      wins: 1,
      selectedVehicleId: 'nonexistent-hypercar',
      unlockedVehicles: ['bogus-id'],
      bestLapByEvent: { 'alpine-valley-circuit': 44.123, bad: -5 },
      settings: { masterVolume: 9, renderScale: 0.1, qualityTier: 'EXTREME', snowIntensity: 5 },
    };
    const { data, migratedFrom } = migrateAndValidateSave(legacy);
    expect(migratedFrom).toBe(0);
    expect(data.schemaVersion).toBe(1);
    expect(data.profile.driverName).toBe('NordicAce');
    expect(data.profile.totalRaces).toBe(3);
    expect(data.profile.wins).toBe(1);
    expect(data.profile.bestLapByEvent['alpine-valley-circuit']).toBe(44.12);
    expect(data.profile.bestLapByEvent['bad']).toBeUndefined();
    expect(data.selectedVehicleId).toBe('apex-x');
    expect(data.unlockedVehicles).toEqual(['apex-x']);
    expect(data.settings.masterVolume).toBe(1);
    expect(data.settings.renderScale).toBe(0.5);
    expect(data.settings.qualityTier).toBe(DEFAULT_GAME_SETTINGS.qualityTier);
    expect(data.settings.snowIntensity).toBe(1.5);
  });

  it('supports JSON export/import roundtrip and rejects malformed import strings', () => {
    const save = createDefaultSave();
    save.profile.totalRaces = 4;
    save.profile.wins = 2;
    save.unlockedVehicles.push('frost-blade');
    save.selectedVehicleId = 'frost-blade';
    const json = exportSaveJson(save);
    const parsed = importSaveJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed?.selectedVehicleId).toBe('frost-blade');
    expect(parsed?.profile.wins).toBe(2);
    expect(importSaveJson('{"broken"')).toBeNull();
  });

  it('persists customization, blocks locked vehicles/liveries, and sanitizes options', () => {
    const store = createMemoryStorage();
    const pm = new ProgressionManager(store);

    // Locked vehicle cannot be equipped before earning unlock condition
    expect(pm.selectVehicle('frost-blade')).toBe(false);
    expect(pm.getData().selectedVehicleId).toBe('apex-x');

    // Customization persists and blocks locked livery ('nordic-gold')
    const saved = pm.setCustomization('apex-x', {
      bodyPaintId: 'alpine-crimson',
      liveryId: 'nordic-gold',
      wheelFinishId: 'forged-bronze',
      rimColorId: 'rally-amber',
      accentColorId: 'ice-cyan',
      headlightColorId: 'polar-cyan',
    });
    expect(saved.bodyPaintId).toBe('alpine-crimson');
    expect(saved.liveryId).toBe('summit-classic'); // blocked until unlocked

    const bad = sanitizeCustomization({ bodyPaintId: 'unknown', rimColorId: 'fake' }, 'apex-x');
    expect(bad).toEqual(getDefaultCustomization('apex-x'));

    const reloaded = new ProgressionManager(store);
    expect(reloaded.getData().customizationsByVehicle['apex-x'].bodyPaintId).toBe('alpine-crimson');
    expect(reloaded.getData().customizationsByVehicle['apex-x'].wheelFinishId).toBe('forged-bronze');
  });

  it('unlocks all 6 achievements, records, vehicles & liveries strictly from gameplay events', () => {
    const store = createMemoryStorage();
    const pm = new ProgressionManager(store);

    pm.recordDrivingTick(120, true, true, 6.5);
    pm.recordDrivingTick(80, false, true, 2.0);
    const midUnlocks = pm.consumeRecentUnlocks();
    expect(midUnlocks).toContain('Ice Drifter');
    expect(midUnlocks).toContain('Nitro Specialist');

    const raceUnlocks = pm.recordRaceCompleted({
      eventId: 'alpine-valley-circuit',
      mode: 'quick-race',
      playerPosition: 1,
      bestLapSeconds: 41.25,
      collisions: 0,
    });
    expect(raceUnlocks.length).toBeGreaterThanOrEqual(4);
    expect(pm.getData().achievements.sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
    expect(pm.getData().unlockedVehicles).toContain('frost-blade');
    expect(pm.getData().unlockedVehicles).toContain('glacier-titan');
    expect(pm.getData().unlockedLiveries).toContain('night-spec');
    expect(pm.getData().unlockedLiveries).toContain('nordic-gold');

    // Time Trial record persists separately from Quick Race best lap
    pm.recordRaceCompleted({
      eventId: 'alpine-valley-circuit',
      mode: 'time-trial',
      playerPosition: 1,
      bestLapSeconds: 39.8,
      collisions: 2,
    });
    expect(pm.getData().profile.timeTrialBestByEvent['alpine-valley-circuit']).toBe(39.8);
    expect(pm.getData().profile.bestLapByEvent['alpine-valley-circuit']).toBe(39.8);

    // Reload verifies persistence
    persistSave(pm.getData(), store);
    const reloaded = new ProgressionManager(store);
    expect(reloaded.getData().profile.wins).toBe(1);
    expect(reloaded.getData().profile.timeTrialsCompleted).toBe(1);
    expect(reloaded.selectVehicle('frost-blade')).toBe(true);
    expect(reloaded.getData().selectedVehicleId).toBe('frost-blade');
  });

  it('validates settings persistence and safe bounds', () => {
    const clean = sanitizeSettings({
      masterVolume: 0.45,
      engineVolume: -1,
      effectsVolume: 2.5,
      qualityTier: 'ULTRA',
      resolutionPreset: '1080p',
      renderScale: 0.85,
      motionEffects: false,
      snowIntensity: 1.2,
    });
    expect(clean.masterVolume).toBe(0.45);
    expect(clean.engineVolume).toBe(0);
    expect(clean.effectsVolume).toBe(1);
    expect(clean.qualityTier).toBe('ULTRA');
    expect(clean.resolutionPreset).toBe('1080p');
    expect(clean.renderScale).toBe(0.85);
    expect(clean.motionEffects).toBe(false);
    expect(clean.snowIntensity).toBe(1.2);
  });

  it('merges static vehicle meshes dramatically and isolates customization across vehicles', () => {
    const models = VEHICLE_VARIANTS.map(
      (v) => new RallyTruckModel(HEADLIGHT_SPEC, undefined, undefined, { isAI: true, variantId: v.id }),
    );
    for (const m of models) {
      const meshes = countMeshes(m.root);
      // Previously ~118 unmerged meshes per vehicle; M8 merged model must stay <= 42 meshes
      expect(meshes).toBeLessThanOrEqual(42);
      expect(m.wheels.length).toBe(4);
    }

    // Verify customizing one vehicle does not leak onto another vehicle's paint material
    const a = new RallyTruckModel(HEADLIGHT_SPEC, undefined, undefined, { variantId: 'apex-x' });
    const b = new RallyTruckModel(HEADLIGHT_SPEC, undefined, undefined, { variantId: 'apex-x' });
    const customA = {
      ...getDefaultCustomization('apex-x'),
      bodyPaintId: 'alpine-crimson',
    };
    const resolvedA = resolveCustomizationToLivery(customA);
    a.applyCustomization(customA);

    const meshColor = (m: RallyTruckModel): string => {
      let hex = '';
      m.bodyGroup.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material && (mesh.material as THREE.Material).name.startsWith('Paint_')) {
          hex = `#${(mesh.material as THREE.MeshPhysicalMaterial).color.getHexString()}`;
        }
      });
      return hex;
    };

    expect(meshColor(a).toLowerCase()).toBe(resolvedA.livery.bodyColor.toLowerCase());
    expect(meshColor(b).toLowerCase()).not.toBe(resolvedA.livery.bodyColor.toLowerCase());

    // Verify distance LOD hides suspension arms & struts beyond 95m
    models[0]!.setDistanceLod(130);
    expect(models[0]!.wheels[0]!.suspensionArm.visible).toBe(false);
    expect(models[0]!.wheels[0]!.strutShaft.visible).toBe(false);
    models[0]!.setDistanceLod(40);
    expect(models[0]!.wheels[0]!.suspensionArm.visible).toBe(true);

    // Safe disposal without corrupting cached shared geometries
    for (const m of [...models, a, b]) m.dispose();
    const freshAfterDispose = new RallyTruckModel(HEADLIGHT_SPEC, undefined, undefined, { isAI: true, variantId: 'apex-x' });
    expect(countMeshes(freshAfterDispose.root)).toBeGreaterThan(20);
    freshAfterDispose.dispose();
  });
});
