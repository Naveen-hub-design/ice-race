import type { TrackSpline } from '@/track/TrackSpline';

export interface LapTelemetry {
  currentLap: number;
  nextCheckpoint: number;
  checkpointsPassed: number;
  totalCheckpoints: number;
  lapTimeSeconds: number;
  bestLapSeconds: number | null;
  lastLapSeconds: number | null;
  lapsCompleted: number;
  progress: number;
}

/**
 * Sequential checkpoint & lap timer tracking vehicle progress around the
 * closed-loop alpine circuit.
 */
export class LapTracker {
  private readonly track: TrackSpline;
  private currentLap = 1;
  private nextCheckpoint = 1;
  private checkpointsPassed = 0;
  private lapTimeSeconds = 0;
  private bestLapSeconds: number | null = null;
  private lastLapSeconds: number | null = null;
  private lapsCompleted = 0;
  private lastProgress = 0;
  private wrongWayTimer = 0;
  private wrongWay = false;
  private lapCompletedThisTick = false;

  constructor(track: TrackSpline) {
    this.track = track;
  }

  public reset(preserveBest = false): void {
    this.currentLap = 1;
    this.nextCheckpoint = 1 % this.track.checkpoints.length;
    this.checkpointsPassed = 0;
    this.lapTimeSeconds = 0;
    this.lastProgress = 0;
    this.wrongWayTimer = 0;
    this.wrongWay = false;
    this.lapCompletedThisTick = false;
    if (!preserveBest) {
      this.lapsCompleted = 0;
      this.lastLapSeconds = null;
    } else {
      this.lapsCompleted = 0;
    }
  }

  public wasLapCompletedThisTick(): boolean {
    return this.lapCompletedThisTick;
  }

  public isWrongWay(): boolean {
    return this.wrongWay;
  }

  public update(
    x: number,
    z: number,
    dtSeconds: number,
    timerActive: boolean,
    forwardX?: number,
    forwardZ?: number,
    speedMps = 0,
  ): LapTelemetry {
    this.lapCompletedThisTick = false;
    if (timerActive) {
      this.lapTimeSeconds += Math.max(0, dtSeconds);
    }

    const closest = this.track.queryClosestXZ(x, z);
    if (closest) {
      this.lastProgress = closest.sample.t;
      if (forwardX !== undefined && forwardZ !== undefined && speedMps > 2.4) {
        const dot = forwardX * closest.sample.tangent.x + forwardZ * closest.sample.tangent.z;
        if (dot < -0.45) {
          this.wrongWayTimer += Math.max(0, dtSeconds);
          this.wrongWay = this.wrongWayTimer > 0.55;
        } else {
          this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dtSeconds * 2);
          if (this.wrongWayTimer <= 0.05) this.wrongWay = false;
        }
      } else {
        this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dtSeconds);
        if (this.wrongWayTimer <= 0.05) this.wrongWay = false;
      }
    }

    const cp = this.track.checkpoints[this.nextCheckpoint];
    if (cp) {
      const dist = Math.hypot(x - cp.position.x, z - cp.position.z);
      if (dist <= cp.width * 0.85) {
        if (cp.isStartFinish && this.checkpointsPassed >= this.track.checkpoints.length - 1) {
          this.lastLapSeconds = this.lapTimeSeconds;
          if (this.bestLapSeconds === null || this.lapTimeSeconds < this.bestLapSeconds) {
            this.bestLapSeconds = this.lapTimeSeconds;
          }
          this.lapsCompleted++;
          this.currentLap++;
          this.lapTimeSeconds = 0;
          this.checkpointsPassed = 0;
          this.nextCheckpoint = 1 % this.track.checkpoints.length;
          this.lapCompletedThisTick = true;
        } else {
          this.checkpointsPassed++;
          this.nextCheckpoint = (this.nextCheckpoint + 1) % this.track.checkpoints.length;
        }
      }
    }

    return this.getTelemetry();
  }

  public getTelemetry(): LapTelemetry {
    return {
      currentLap: this.currentLap,
      nextCheckpoint: this.nextCheckpoint,
      checkpointsPassed: this.checkpointsPassed,
      totalCheckpoints: this.track.checkpoints.length,
      lapTimeSeconds: this.lapTimeSeconds,
      bestLapSeconds: this.bestLapSeconds,
      lastLapSeconds: this.lastLapSeconds,
      lapsCompleted: this.lapsCompleted,
      progress: this.lastProgress,
    };
  }
}
