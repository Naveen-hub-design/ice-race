import type { GameSettings } from '@/config/settingsConfig';
import {
  sanitizeCustomization,
  type VehicleCustomization,
  type VehicleVariantId,
} from '@/config/vehiclesCatalog';
import {
  loadSave,
  persistSave,
  type SaveDataV1,
  type StorageLike,
} from '@/progression/SaveSystem';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { id: 'first-finish', title: 'First Finish', description: 'Complete any Quick Race or Time Trial.' },
  { id: 'first-victory', title: 'First Victory', description: 'Finish P1 in a Quick Race.' },
  { id: 'ice-drifter', title: 'Ice Drifter', description: 'Sustain 6 seconds of controlled drifting.' },
  { id: 'nitro-specialist', title: 'Nitro Specialist', description: 'Burn 8 seconds of nitro boost.' },
  { id: 'clean-racer', title: 'Clean Racer', description: 'Finish a race with 1 or fewer collisions.' },
  { id: 'lap-record', title: 'Lap Record', description: 'Set a personal best lap record.' },
];

export interface RaceCompletionPayload {
  eventId: string;
  mode: 'quick-race' | 'time-trial';
  playerPosition: number;
  bestLapSeconds: number | null;
  collisions: number;
}

/**
 * Persistent player progression, vehicle/livery unlock evaluator, and real
 * gameplay achievement manager backed by versioned SaveSystem.
 */
export class ProgressionManager {
  private readonly storage: StorageLike | null;
  private data: SaveDataV1;
  public readonly recoveredFromCorrupt: boolean;
  private recentUnlocks: string[] = [];

  constructor(storage?: StorageLike | null) {
    const loaded = loadSave(storage);
    this.storage = storage !== undefined ? storage : null;
    this.data = loaded.data;
    this.recoveredFromCorrupt = loaded.recoveredFromCorrupt;
  }

  public getData(): SaveDataV1 {
    return this.data;
  }

  public consumeRecentUnlocks(): string[] {
    if (this.recentUnlocks.length === 0) return [];
    const out = this.recentUnlocks;
    this.recentUnlocks = [];
    return out;
  }

  public selectVehicle(id: VehicleVariantId): boolean {
    if (!this.data.unlockedVehicles.includes(id)) return false;
    this.data.selectedVehicleId = id;
    this.save();
    return true;
  }

  public setCustomization(variantId: VehicleVariantId, custom: VehicleCustomization): VehicleCustomization {
    const clean = sanitizeCustomization(custom, variantId);
    // Keep locked liveries blocked from equipping via direct mutation.
    if (!this.data.unlockedLiveries.includes(clean.liveryId)) {
      clean.liveryId = this.data.customizationsByVehicle[variantId].liveryId;
    }
    this.data.customizationsByVehicle[variantId] = clean;
    this.save();
    return clean;
  }

  public updateSettings(settings: GameSettings): void {
    this.data.settings = { ...settings };
    this.save();
  }

  public recordDrivingTick(distanceMeters: number, isDrifting: boolean, isNitroActive: boolean, dtSeconds: number): void {
    if (distanceMeters > 0 && distanceMeters < 50) {
      this.data.profile.totalDistanceMeters += distanceMeters;
    }
    if (isDrifting) {
      this.data.profile.driftSeconds += dtSeconds;
      if (this.data.profile.driftSeconds >= 6) this.unlockAchievement('ice-drifter');
    }
    if (isNitroActive) {
      this.data.profile.nitroSeconds += dtSeconds;
      if (this.data.profile.nitroSeconds >= 8) this.unlockAchievement('nitro-specialist');
    }
  }

  public recordRaceCompleted(payload: RaceCompletionPayload): string[] {
    const before = this.data.achievements.length + this.data.unlockedVehicles.length + this.data.unlockedLiveries.length;
    const p = this.data.profile;

    if (payload.mode === 'quick-race') {
      p.totalRaces++;
      if (payload.playerPosition === 1) p.wins++;
      if (payload.playerPosition <= 3) p.podiums++;
    } else {
      p.timeTrialsCompleted++;
    }

    if (payload.collisions <= 1) {
      p.cleanRaces++;
      this.unlockAchievement('clean-racer');
    }

    this.unlockAchievement('first-finish');
    if (payload.mode === 'quick-race' && payload.playerPosition === 1) {
      this.unlockAchievement('first-victory');
    }

    if (payload.bestLapSeconds !== null && payload.bestLapSeconds > 0.2) {
      const prevBest = p.bestLapByEvent[payload.eventId];
      if (prevBest === undefined || payload.bestLapSeconds < prevBest) {
        p.bestLapByEvent[payload.eventId] = Math.round(payload.bestLapSeconds * 100) / 100;
        this.unlockAchievement('lap-record');
      }
      if (payload.mode === 'time-trial') {
        const prevTt = p.timeTrialBestByEvent[payload.eventId];
        if (prevTt === undefined || payload.bestLapSeconds < prevTt) {
          p.timeTrialBestByEvent[payload.eventId] = Math.round(payload.bestLapSeconds * 100) / 100;
        }
      }
    }

    this.evaluateUnlocks();
    this.save();
    const after = this.data.achievements.length + this.data.unlockedVehicles.length + this.data.unlockedLiveries.length;
    return after > before ? this.consumeRecentUnlocks() : [];
  }

  public save(): void {
    persistSave(this.data, this.storage ?? undefined);
  }

  public replaceSave(next: SaveDataV1): void {
    this.data = next;
    this.save();
  }

  private unlockAchievement(id: string): void {
    if (!this.data.achievements.includes(id)) {
      this.data.achievements.push(id);
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      this.recentUnlocks.push(def ? def.title : id);
    }
  }

  private evaluateUnlocks(): void {
    const p = this.data.profile;
    // Vehicle unlocks tied strictly to real progression milestones
    if ((p.wins >= 1 || p.totalRaces >= 2) && !this.data.unlockedVehicles.includes('frost-blade')) {
      this.data.unlockedVehicles.push('frost-blade');
      this.recentUnlocks.push('Unlocked: Frostblade GT-R');
    }
    if ((p.podiums >= 1 || p.timeTrialsCompleted >= 1) && !this.data.unlockedVehicles.includes('glacier-titan')) {
      this.data.unlockedVehicles.push('glacier-titan');
      this.recentUnlocks.push('Unlocked: Glacier Titan 6X');
    }
    // Livery unlocks
    if ((p.totalRaces >= 1 || p.timeTrialsCompleted >= 1) && !this.data.unlockedLiveries.includes('night-spec')) {
      this.data.unlockedLiveries.push('night-spec');
      this.recentUnlocks.push('Unlocked: Night Spec Livery');
    }
    if (p.wins >= 1 && !this.data.unlockedLiveries.includes('nordic-gold')) {
      this.data.unlockedLiveries.push('nordic-gold');
      this.recentUnlocks.push('Unlocked: Nordic Gold Livery');
    }
  }
}
