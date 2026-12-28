import { DEFAULT_GAME_SETTINGS, sanitizeSettings, type GameSettings } from '@/config/settingsConfig';
import {
  VEHICLE_VARIANTS,
  getDefaultCustomization,
  sanitizeCustomization,
  type VehicleCustomization,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';

export const SAVE_STORAGE_KEY = 'icebound_save_v1';
export const SAVE_SCHEMA_VERSION = 1;

export interface PlayerStatsRecord {
  driverName: string;
  totalRaces: number;
  wins: number;
  podiums: number;
  timeTrialsCompleted: number;
  totalDistanceMeters: number;
  driftSeconds: number;
  nitroSeconds: number;
  cleanRaces: number;
  bestLapByEvent: Record<string, number>;
  timeTrialBestByEvent: Record<string, number>;
}

export interface SaveDataV1 {
  schemaVersion: 1;
  profile: PlayerStatsRecord;
  unlockedVehicles: VehicleVariantId[];
  unlockedLiveries: string[];
  achievements: string[];
  selectedVehicleId: VehicleVariantId;
  customizationsByVehicle: Record<VehicleVariantId, VehicleCustomization>;
  settings: GameSettings;
  updatedAtIso: string;
}

export interface SaveLoadResult {
  data: SaveDataV1;
  recoveredFromCorrupt: boolean;
  migratedFromVersion: number | null;
}

const VALID_VEHICLE_IDS = new Set<string>(VEHICLE_VARIANTS.map((v) => v.id));

export function createDefaultSave(): SaveDataV1 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      driverName: 'APEX-X',
      totalRaces: 0,
      wins: 0,
      podiums: 0,
      timeTrialsCompleted: 0,
      totalDistanceMeters: 0,
      driftSeconds: 0,
      nitroSeconds: 0,
      cleanRaces: 0,
      bestLapByEvent: {},
      timeTrialBestByEvent: {},
    },
    unlockedVehicles: ['apex-x'],
    unlockedLiveries: ['summit-classic', 'apex-twin'],
    achievements: [],
    selectedVehicleId: 'apex-x',
    customizationsByVehicle: {
      'apex-x': getDefaultCustomization('apex-x'),
      'frost-blade': getDefaultCustomization('frost-blade'),
      'glacier-titan': getDefaultCustomization('glacier-titan'),
    },
    settings: { ...DEFAULT_GAME_SETTINGS },
    updatedAtIso: new Date().toISOString(),
  };
}

function finitePositive(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

function sanitizeRecordMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 36000) {
      out[k] = Math.round(v * 100) / 100;
    }
  }
  return out;
}

/**
 * Validates and migrates arbitrary parsed JSON into a strictly safe SaveDataV1.
 * Supports future schema upgrades cleanly from v0/legacy structures.
 */
export function migrateAndValidateSave(raw: unknown): { data: SaveDataV1; migratedFrom: number | null } {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') {
    throw new Error('Save root is not an object.');
  }

  const obj = raw as Record<string, unknown>;
  const ver = typeof obj['schemaVersion'] === 'number' ? obj['schemaVersion'] : 0;
  const migratedFrom = ver < SAVE_SCHEMA_VERSION ? ver : null;

  // Merge legacy v0 flat fields gracefully if present.
  const profRaw = (obj['profile'] && typeof obj['profile'] === 'object'
    ? (obj['profile'] as Record<string, unknown>)
    : obj) as Record<string, unknown>;

  const unlockedVehicles: VehicleVariantId[] = Array.isArray(obj['unlockedVehicles'])
    ? Array.from(
        new Set<VehicleVariantId>([
          'apex-x',
          ...obj['unlockedVehicles'].filter((x): x is VehicleVariantId =>
            VALID_VEHICLE_IDS.has(String(x)),
          ),
        ]),
      )
    : def.unlockedVehicles;

  const unlockedLiveries = Array.isArray(obj['unlockedLiveries'])
    ? Array.from(new Set(['summit-classic', 'apex-twin', ...obj['unlockedLiveries'].filter((x): x is string => typeof x === 'string')]))
    : def.unlockedLiveries;

  const achievements = Array.isArray(obj['achievements'])
    ? Array.from(new Set(obj['achievements'].filter((x): x is string => typeof x === 'string')))
    : [];

  const rawSelected = String(obj['selectedVehicleId'] ?? 'apex-x');
  const selectedVehicleId: VehicleVariantId =
    VALID_VEHICLE_IDS.has(rawSelected) && unlockedVehicles.includes(rawSelected as VehicleVariantId)
      ? (rawSelected as VehicleVariantId)
      : 'apex-x';

  const customRaw = (obj['customizationsByVehicle'] && typeof obj['customizationsByVehicle'] === 'object'
    ? (obj['customizationsByVehicle'] as Record<string, Partial<VehicleCustomization>>)
    : {});

  const data: SaveDataV1 = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      driverName:
        typeof profRaw['driverName'] === 'string' && profRaw['driverName'].trim().length > 0
          ? profRaw['driverName'].trim().slice(0, 18)
          : def.profile.driverName,
      totalRaces: Math.floor(finitePositive(profRaw['totalRaces'])),
      wins: Math.floor(finitePositive(profRaw['wins'])),
      podiums: Math.floor(finitePositive(profRaw['podiums'])),
      timeTrialsCompleted: Math.floor(finitePositive(profRaw['timeTrialsCompleted'])),
      totalDistanceMeters: finitePositive(profRaw['totalDistanceMeters']),
      driftSeconds: finitePositive(profRaw['driftSeconds']),
      nitroSeconds: finitePositive(profRaw['nitroSeconds']),
      cleanRaces: Math.floor(finitePositive(profRaw['cleanRaces'])),
      bestLapByEvent: sanitizeRecordMap(profRaw['bestLapByEvent']),
      timeTrialBestByEvent: sanitizeRecordMap(profRaw['timeTrialBestByEvent']),
    },
    unlockedVehicles,
    unlockedLiveries,
    achievements,
    selectedVehicleId,
    customizationsByVehicle: {
      'apex-x': sanitizeCustomization(customRaw['apex-x'], 'apex-x'),
      'frost-blade': sanitizeCustomization(customRaw['frost-blade'], 'frost-blade'),
      'glacier-titan': sanitizeCustomization(customRaw['glacier-titan'], 'glacier-titan'),
    },
    settings: sanitizeSettings(obj['settings'] as Partial<GameSettings> | undefined),
    updatedAtIso: new Date().toISOString(),
  };

  return { data, migratedFrom };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSave(storage: StorageLike | null = getDefaultStorage()): SaveLoadResult {
  if (!storage) {
    return { data: createDefaultSave(), recoveredFromCorrupt: false, migratedFromVersion: null };
  }
  const rawStr = storage.getItem(SAVE_STORAGE_KEY);
  if (!rawStr) {
    return { data: createDefaultSave(), recoveredFromCorrupt: false, migratedFromVersion: null };
  }
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    const { data, migratedFrom } = migrateAndValidateSave(parsed);
    if (migratedFrom !== null) {
      persistSave(data, storage);
    }
    return { data, recoveredFromCorrupt: false, migratedFromVersion: migratedFrom };
  } catch {
    const fresh = createDefaultSave();
    persistSave(fresh, storage);
    return { data: fresh, recoveredFromCorrupt: true, migratedFromVersion: null };
  }
}

export function persistSave(data: SaveDataV1, storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  try {
    data.updatedAtIso = new Date().toISOString();
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function exportSaveJson(data: SaveDataV1): string {
  return JSON.stringify(data, null, 2);
}

export function importSaveJson(jsonStr: string): SaveDataV1 | null {
  try {
    const parsed = JSON.parse(jsonStr) as unknown;
    return migrateAndValidateSave(parsed).data;
  } catch {
    return null;
  }
}
