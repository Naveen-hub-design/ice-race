import { ENGINE_CONFIG } from '@/config/engineConfig';
import {
  getGraphicsProfile,
  getLowerQualityTier,
  type GraphicsProfile,
  type QualityTier,
} from '@/config/graphicsProfiles';
import type { PerformanceSnapshot } from '@/core/PerformanceMonitor';
import type { QualityChangeEvent } from '@/rendering/types';

export interface QualityManagerListener {
  (profile: GraphicsProfile, event: QualityChangeEvent): void;
}

/**
 * Owns the active graphics quality tier, dynamic resolution multiplier,
 * and conservative performance-aware automatic downgrade governor.
 */
export class QualityManager {
  private activeTier: QualityTier;
  private dynamicScale = 1.0;
  private autoAdjustEnabled: boolean;
  private readonly listeners = new Set<QualityManagerListener>();

  private lastEvaluationTime = -Infinity;
  private lastAdjustmentTime = -Infinity;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;

  constructor(initialTier: QualityTier, autoAdjustEnabled = true) {
    this.activeTier = initialTier;
    this.autoAdjustEnabled = autoAdjustEnabled;
  }

  public getTier(): QualityTier {
    return this.activeTier;
  }

  public getProfile(): GraphicsProfile {
    return getGraphicsProfile(this.activeTier);
  }

  public getDynamicScale(): number {
    return this.dynamicScale;
  }

  public isAutoAdjustEnabled(): boolean {
    return this.autoAdjustEnabled;
  }

  public setAutoAdjustEnabled(enabled: boolean): void {
    this.autoAdjustEnabled = enabled;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
  }

  public subscribe(listener: QualityManagerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setTier(
    nextTier: QualityTier,
    reason: QualityChangeEvent['reason'] = 'manual',
    message?: string,
  ): void {
    const previousTier = this.activeTier;
    this.activeTier = nextTier;
    if (reason === 'manual') {
      this.dynamicScale = 1.0;
    }
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;

    const event: QualityChangeEvent = {
      previousTier,
      nextTier,
      dynamicScale: this.dynamicScale,
      reason,
      message: message ?? `Graphics profile set to ${nextTier}.`,
    };

    const profile = this.getProfile();
    for (const listener of this.listeners) {
      listener(profile, event);
    }
  }

  /**
   * Evaluates recent frame pacing and adjusts dynamic resolution scale or
   * drops a quality tier if sustained frame drops occur.
   */
  public evaluatePerformance(snapshot: PerformanceSnapshot): QualityChangeEvent | null {
    if (!this.autoAdjustEnabled) return null;

    const cfg = ENGINE_CONFIG.performance;
    if (snapshot.elapsedSeconds < cfg.adaptiveWarmupSeconds) return null;
    if (snapshot.sampleCount < 25) return null;
    if (snapshot.elapsedSeconds - this.lastEvaluationTime < cfg.adaptiveEvaluationIntervalSeconds) {
      return null;
    }

    this.lastEvaluationTime = snapshot.elapsedSeconds;

    if (snapshot.elapsedSeconds - this.lastAdjustmentTime < cfg.adaptiveCooldownSeconds) {
      return null;
    }

    const profile = this.getProfile();

    if (snapshot.fps < profile.minAcceptableFps) {
      this.lowFpsStreak++;
      this.highFpsStreak = 0;

      if (this.lowFpsStreak < cfg.downgradeStreakThreshold) {
        return null;
      }

      this.lowFpsStreak = 0;
      this.lastAdjustmentTime = snapshot.elapsedSeconds;

      if (this.dynamicScale > cfg.minDynamicScale + 0.001) {
        const nextScale = Math.max(
          cfg.minDynamicScale,
          Math.round((this.dynamicScale - cfg.dynamicScaleStep) * 100) / 100,
        );
        this.dynamicScale = nextScale;

        const event: QualityChangeEvent = {
          previousTier: this.activeTier,
          nextTier: this.activeTier,
          dynamicScale: this.dynamicScale,
          reason: 'adaptive-scale',
          message: `FPS (${snapshot.fps.toFixed(1)}) below ${profile.minAcceptableFps}; resolution scale lowered to ${Math.round(nextScale * 100)}%.`,
        };
        for (const listener of this.listeners) {
          listener(profile, event);
        }
        return event;
      }

      const lowerTier = getLowerQualityTier(this.activeTier);
      if (lowerTier) {
        this.dynamicScale = 1.0;
        const msg = `FPS (${snapshot.fps.toFixed(1)}) remained below ${profile.minAcceptableFps}; lowered quality ${this.activeTier} -> ${lowerTier}.`;
        this.setTier(lowerTier, 'adaptive-downgrade', msg);
        return {
          previousTier: profile.id,
          nextTier: lowerTier,
          dynamicScale: this.dynamicScale,
          reason: 'adaptive-downgrade',
          message: msg,
        };
      }
      return null;
    }

    if (this.dynamicScale < 1.0 && snapshot.fps >= profile.targetFps * 0.96) {
      this.highFpsStreak++;
      this.lowFpsStreak = 0;

      if (this.highFpsStreak >= cfg.upgradeStreakThreshold) {
        this.highFpsStreak = 0;
        this.lastAdjustmentTime = snapshot.elapsedSeconds;
        this.dynamicScale = Math.min(
          1.0,
          Math.round((this.dynamicScale + cfg.dynamicScaleStep) * 100) / 100,
        );

        const event: QualityChangeEvent = {
          previousTier: this.activeTier,
          nextTier: this.activeTier,
          dynamicScale: this.dynamicScale,
          reason: 'adaptive-scale',
          message: `Headroom restored (${snapshot.fps.toFixed(1)} FPS); resolution scale raised to ${Math.round(this.dynamicScale * 100)}%.`,
        };
        for (const listener of this.listeners) {
          listener(profile, event);
        }
        return event;
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }

    return null;
  }
}
