import * as THREE from 'three';
import type { ResolvedAIDriverTuning } from '@/ai/AIDifficulty';
import type { AIRacingLine } from '@/ai/AIRacingLine';
import type { AIDriverIdentity } from '@/config/raceConfig';
import { clamp } from '@/utils/math';

export interface AIOpponentProximity {
  id: string;
  x: number;
  z: number;
  forwardX: number;
  forwardZ: number;
  speedMps: number;
  trackT: number;
  signedLateral: number;
}

export interface AIDecisionOutput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  targetSpeedMps: number;
  activeLaneOffset: number;
  recovering: boolean;
  overtaking: boolean;
}

/**
 * Individual autonomous AI driver decision module.
 * Uses curvature lookahead, surface-aware target speeds, overtaking lane selection,
 * collision avoidance against player + peer AI, and stuck recovery maneuvering.
 */
export class AIDriver {
  public readonly identity: AIDriverIdentity;
  public readonly tuning: ResolvedAIDriverTuning;

  private activeLaneOffset: number;
  private stuckTimer = 0;
  private recoveryTimer = 0;
  private decisionCooldown = 0;
  private lastDecision: AIDecisionOutput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    targetSpeedMps: 20,
    activeLaneOffset: 0,
    recovering: false,
    overtaking: false,
  };
  private readonly targetScratch = new THREE.Vector3();
  private readonly phaseOffset: number;

  constructor(identity: AIDriverIdentity, tuning: ResolvedAIDriverTuning, index: number) {
    this.identity = identity;
    this.tuning = tuning;
    this.activeLaneOffset = identity.preferredLineOffset * 4.5;
    this.phaseOffset = index * 0.87;
    // Stagger initial decision tick so all AI drivers do not evaluate on the exact same frame.
    this.decisionCooldown = (index % 5) * 0.016;
  }

  public reset(initialLateralOffset = 0): void {
    this.activeLaneOffset = initialLateralOffset;
    this.stuckTimer = 0;
    this.recoveryTimer = 0;
    this.decisionCooldown = 0;
    this.lastDecision = {
      throttle: 0,
      brake: 0,
      steer: 0,
      targetSpeedMps: 20,
      activeLaneOffset: initialLateralOffset,
      recovering: false,
      overtaking: false,
    };
  }

  public update(
    dtSeconds: number,
    elapsedSeconds: number,
    x: number,
    z: number,
    forwardX: number,
    forwardZ: number,
    speedMps: number,
    trackT: number,
    signedLateral: number,
    surfaceGripNormalized: number,
    racingLine: AIRacingLine,
    others: readonly AIOpponentProximity[],
    isDistant: boolean,
  ): AIDecisionOutput {
    this.decisionCooldown -= dtSeconds;
    if (this.decisionCooldown > 0) {
      return this.lastDecision;
    }

    // Throttled AI update frequency: ~12.5 Hz near player, ~6 Hz for far opponents.
    this.decisionCooldown = isDistant ? 0.16 : 0.08;

    // 1. Stuck / off-track recovery detection
    if (speedMps < 1.35) {
      this.stuckTimer += isDistant ? 0.16 : 0.08;
      if (this.stuckTimer >= this.tuning.recoveryDelaySec && this.recoveryTimer <= 0) {
        this.recoveryTimer = 0.85;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - 0.25);
    }

    if (this.recoveryTimer > 0) {
      this.recoveryTimer -= isDistant ? 0.16 : 0.08;
      const steerToCenter = clamp(signedLateral > 0 ? 0.65 : -0.65, -1, 1);
      this.lastDecision = {
        throttle: 0,
        brake: 0.75, // Reverses cleanly away from wall/obstacle
        steer: steerToCenter,
        targetSpeedMps: 6,
        activeLaneOffset: 0,
        recovering: true,
        overtaking: false,
      };
      return this.lastDecision;
    }

    // 2. Overtaking & collision avoidance against player + peer AI
    let desiredLane = this.identity.preferredLineOffset * 4.8;
    let avoidBrake = 0;
    let overtaking = false;
    const myNode = racingLine.sampleAt(trackT, 0, this.targetScratch);

    for (const other of others) {
      if (other.id === this.identity.id) continue;
      const dx = other.x - x;
      const dz = other.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist > 22 || dist < 0.1) continue;

      const along = dx * forwardX + dz * forwardZ;
      if (along < -1.5 || along > 20) continue;

      const latDelta = other.signedLateral - signedLateral;
      if (Math.abs(latDelta) < 3.4) {
        // Obstacle ahead in our lane -> pick wider open lane side & modulate speed if close!
        overtaking = true;
        const chooseRight = other.signedLateral > 0;
        const shiftDir = chooseRight ? -1 : 1;
        desiredLane = clamp(
          other.signedLateral + shiftDir * (3.8 + this.tuning.overtakeAggression * 1.4),
          -myNode.halfUsableWidth,
          myNode.halfUsableWidth,
        );
        if (along < 9.5 && speedMps > other.speedMps + 1.0) {
          avoidBrake = clamp((9.5 - along) / 8.0, 0, 0.7) * (1.15 - this.tuning.overtakeAggression * 0.45);
        }
      }
    }

    this.activeLaneOffset += (desiredLane - this.activeLaneOffset) * (isDistant ? 0.45 : 0.25);

    // 3. Lookahead target steering along curved racing line
    const lookaheadMeters = clamp(12 + speedMps * 0.52, 13, 30);
    const lookT = trackT + lookaheadMeters / racingLine.totalLength;
    racingLine.sampleAt(lookT, this.activeLaneOffset, this.targetScratch);

    const toTx = this.targetScratch.x - x;
    const toTz = this.targetScratch.z - z;
    // Left vector in RH Y-up (+Y x forward = left? Wait: forward(+Z) x up(+Y) = -X(right), so right=(-fz, fx) -> left=(fz, -fx))
    const rightX = -forwardZ;
    const rightZ = forwardX;
    const dotFwd = toTx * forwardX + toTz * forwardZ;
    const dotRight = toTx * rightX + toTz * rightZ;
    const angleErr = Math.atan2(-dotRight, Math.max(0.5, dotFwd)); // +angle = target is LEFT (+steer)
    const steer = clamp(angleErr * 2.1, -1, 1);

    // 4. Difficulty-, curvature-, and surface-aware target speed calculation
    const brakeLookahead = clamp((18 + speedMps * 1.05) * this.tuning.brakingAnticipation, 18, 62);
    const upcomingCornerSpeed = racingLine.getUpcomingMinSpeed(trackT, brakeLookahead);
    const paceWave = 1.0 + Math.sin(elapsedSeconds * 0.35 + this.phaseOffset) * this.tuning.consistencyVariance;
    const gripFactor = clamp(0.68 + 0.32 * surfaceGripNormalized, 0.65, 1.02);
    const targetSpeed =
      upcomingCornerSpeed *
      this.tuning.targetSpeedScale *
      this.tuning.cornerSpeedFactor *
      gripFactor *
      paceWave;

    let throttle = 0;
    let brake = avoidBrake;

    if (speedMps < targetSpeed - 0.8) {
      throttle = clamp((targetSpeed - speedMps) / 8.5, 0.32, 1.0) * (1 - avoidBrake * 0.7);
    } else if (speedMps > targetSpeed + 2.2) {
      brake = Math.max(brake, clamp((speedMps - targetSpeed) / 10.0, 0.15, 0.88));
    } else {
      throttle = 0.25 * (1 - avoidBrake);
    }

    // Gentle throttle lift on sharp steering angle over slippery ice
    if (Math.abs(steer) > 0.65 && surfaceGripNormalized < 0.7) {
      throttle *= 0.68;
    }

    this.lastDecision = {
      throttle: clamp(throttle, 0, 1),
      brake: clamp(brake, 0, 1),
      steer,
      targetSpeedMps: targetSpeed,
      activeLaneOffset: this.activeLaneOffset,
      recovering: false,
      overtaking,
    };
    return this.lastDecision;
  }
}
