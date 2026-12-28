import {
  AI_DIFFICULTY_PROFILES,
  type AIDifficultyId,
  type AIDifficultyProfile,
  type AIDriverIdentity,
} from '@/config/raceConfig';

export interface ResolvedAIDriverTuning {
  difficultyId: AIDifficultyId;
  targetSpeedScale: number;
  brakingAnticipation: number;
  cornerSpeedFactor: number;
  overtakeAggression: number;
  recoveryDelaySec: number;
  consistencyVariance: number;
  accelerationScale: number;
}

export function resolveAIDriverTuning(
  difficultyId: AIDifficultyId,
  identity: AIDriverIdentity,
): ResolvedAIDriverTuning {
  const base: AIDifficultyProfile = AI_DIFFICULTY_PROFILES[difficultyId];
  return {
    difficultyId,
    targetSpeedScale: Math.max(0.58, Math.min(1.12, base.speedScale + identity.skillBias)),
    brakingAnticipation: base.brakingAnticipation * identity.brakingBias,
    cornerSpeedFactor: Math.max(0.65, Math.min(1.12, base.cornerSpeedFactor * identity.cornerBias)),
    overtakeAggression: base.overtakeAggression,
    recoveryDelaySec: Math.max(0.75, base.recoveryDelaySec / Math.max(0.75, identity.recoveryBias)),
    consistencyVariance: base.consistencyVariance,
    accelerationScale: Math.max(0.65, Math.min(1.15, base.accelerationScale + identity.skillBias * 0.6)),
  };
}
