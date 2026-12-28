import { NITRO_CONFIG, type NitroConfig } from '@/config/vfxConfig';
import { clamp } from '@/utils/math';

export interface NitroTelemetry {
  amount: number;
  maxCapacity: number;
  normalized: number;
  active: boolean;
  ignited: boolean;
  recharging: boolean;
  canActivate: boolean;
}

/**
 * Deterministic, physics-friendly nitro boost state machine.
 * Enforces minimum activation threshold, depletion, cooldown, and delayed recharge
 * so Shift spamming cannot yield infinite acceleration or bypass empty-meter gating.
 */
export class NitroSystem {
  private readonly cfg: NitroConfig;
  private amount: number;
  private active = false;
  private ignited = false;
  private rechargeDelay = 0;
  private reactivationCooldown = 0;

  constructor(config: NitroConfig = NITRO_CONFIG) {
    this.cfg = config;
    this.amount = config.maxCapacity;
  }

  public get isActive(): boolean {
    return this.active;
  }

  public get currentAmount(): number {
    return this.amount;
  }

  public setAmount(value: number): void {
    this.amount = clamp(value, 0, this.cfg.maxCapacity);
    if (this.amount <= 0) {
      this.active = false;
    }
  }

  public reset(): void {
    this.amount = this.cfg.maxCapacity;
    this.active = false;
    this.ignited = false;
    this.rechargeDelay = 0;
    this.reactivationCooldown = 0;
  }

  /**
   * Advances nitro consumption / recharge by fixed timestep.
   * `allowBoost` ensures boost only runs when moving forward or throttling (never in reverse).
   */
  public step(dtSeconds: number, requested: boolean, allowBoost: boolean): NitroTelemetry {
    const dt = Math.max(0, dtSeconds);
    const wasActive = this.active;
    this.ignited = false;

    if (this.reactivationCooldown > 0) {
      this.reactivationCooldown = Math.max(0, this.reactivationCooldown - dt);
    }

    const canStart =
      this.amount >= this.cfg.minActivationAmount &&
      this.reactivationCooldown <= 0 &&
      allowBoost;
    const canContinue = this.amount > 0.05 && allowBoost;

    if (requested && (wasActive ? canContinue : canStart)) {
      this.active = true;
      if (!wasActive) {
        this.ignited = true;
      }
      this.amount = Math.max(0, this.amount - this.cfg.burnRatePerSec * dt);
      this.rechargeDelay = this.cfg.rechargeDelaySec;

      if (this.amount <= 0.001) {
        this.amount = 0;
        this.active = false;
        this.reactivationCooldown = this.cfg.reactivationCooldownSec;
      }
    } else {
      if (wasActive) {
        this.reactivationCooldown = this.cfg.reactivationCooldownSec;
      }
      this.active = false;

      if (this.rechargeDelay > 0) {
        this.rechargeDelay = Math.max(0, this.rechargeDelay - dt);
      } else if (this.amount < this.cfg.maxCapacity) {
        this.amount = Math.min(this.cfg.maxCapacity, this.amount + this.cfg.rechargeRatePerSec * dt);
      }
    }

    return this.getTelemetry();
  }

  public getTelemetry(): NitroTelemetry {
    const recharging = !this.active && this.rechargeDelay <= 0 && this.amount < this.cfg.maxCapacity;
    return {
      amount: Math.round(this.amount * 10) / 10,
      maxCapacity: this.cfg.maxCapacity,
      normalized: this.amount / this.cfg.maxCapacity,
      active: this.active,
      ignited: this.ignited,
      recharging,
      canActivate: this.amount >= this.cfg.minActivationAmount && this.reactivationCooldown <= 0,
    };
  }
}
