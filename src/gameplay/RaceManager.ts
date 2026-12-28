import {
  COUNTDOWN_CONFIG,
  DEFAULT_RACE_CONFIG,
  type AIDifficultyId,
  type RaceConfig,
  type RaceModeId,
} from '@/config/raceConfig';

export type RaceState =
  | 'MENU'
  | 'LOADING'
  | 'GRID'
  | 'COUNTDOWN'
  | 'RACING'
  | 'PAUSED'
  | 'FINISHED'
  | 'RESULTS';

const VALID_TRANSITIONS: Readonly<Record<RaceState, ReadonlySet<RaceState>>> = {
  MENU: new Set(['LOADING', 'GRID', 'RACING']),
  LOADING: new Set(['MENU', 'GRID', 'RACING']),
  GRID: new Set(['COUNTDOWN', 'MENU', 'PAUSED', 'RACING']),
  COUNTDOWN: new Set(['RACING', 'PAUSED', 'MENU', 'GRID']),
  RACING: new Set(['PAUSED', 'FINISHED', 'MENU', 'GRID']),
  PAUSED: new Set(['RACING', 'COUNTDOWN', 'GRID', 'MENU', 'RESULTS']),
  FINISHED: new Set(['RESULTS', 'GRID', 'MENU']),
  RESULTS: new Set(['GRID', 'MENU', 'COUNTDOWN', 'RACING']),
};

export interface RacerStandingInput {
  id: string;
  name: string;
  isPlayer: boolean;
  color: string;
  lapsCompleted: number;
  checkpointsPassed: number;
  totalCheckpoints: number;
  progress: number; // 0..1 spline progress within current lap
  bestLapSeconds: number | null;
  totalRaceTimeSeconds: number | null;
  finished: boolean;
  finishOrder: number | null;
}

export interface RankedRacer extends RacerStandingInput {
  position: number;
  gapMeters: number;
  score: number;
}

export interface RaceResultsSnapshot {
  mode: RaceModeId;
  difficulty: AIDifficultyId;
  totalLaps: number;
  playerPosition: number;
  playerTimeSeconds: number;
  playerBestLapSeconds: number | null;
  standings: readonly RankedRacer[];
  won: boolean;
}

export interface RaceCueEvent {
  type: 'countdown-tick' | 'go' | 'lap-complete' | 'final-lap' | 'overtake' | 'finish';
  countdownValue?: number;
  position?: number;
  won?: boolean;
}

export interface RaceTelemetry {
  state: RaceState;
  mode: RaceModeId;
  difficulty: AIDifficultyId;
  aiCount: number;
  totalLaps: number;
  countdownRemainingSec: number;
  countdownLabel: string;
  countdownStep: number; // 3, 2, 1, 0 (GO)
  goBannerTimerSec: number;
  raceTimeSeconds: number;
  controlsLocked: boolean;
  position: number;
  totalRacers: number;
  wrongWay: boolean;
  standings: readonly RankedRacer[];
  results: RaceResultsSnapshot | null;
}

/**
 * Deterministic 8-state race lifecycle manager separated from rendering & physics.
 * Prevents invalid transitions, double-starts, false starts during countdown,
 * and computes live rankings strictly from laps, checkpoints, and spline progress.
 */
export class RaceManager {
  private state: RaceState = 'LOADING';
  private previousNonPausedState: RaceState = 'RACING';
  private config: RaceConfig = { ...DEFAULT_RACE_CONFIG };

  private countdownRemaining = 0;
  private lastCountdownStep = 4;
  private goBannerTimer = 0;
  private raceTimeSeconds = 0;
  private finishDelayTimer = 0;
  private nextFinishOrder = 1;
  private finishOrderById = new Map<string, number>();
  private finishTimeById = new Map<string, number>();
  private lastPlayerPosition = 1;
  private standings: RankedRacer[] = [];
  private results: RaceResultsSnapshot | null = null;
  private wrongWay = false;
  private pendingCues: RaceCueEvent[] = [];

  public getState(): RaceState {
    return this.state;
  }

  public getConfig(): RaceConfig {
    return { ...this.config };
  }

  public isControlsLocked(): boolean {
    return (
      this.state === 'MENU' ||
      this.state === 'LOADING' ||
      this.state === 'GRID' ||
      this.state === 'COUNTDOWN' ||
      this.state === 'PAUSED' ||
      this.state === 'FINISHED' ||
      this.state === 'RESULTS'
    );
  }

  public isSimulationRunning(): boolean {
    return this.state === 'RACING' || this.state === 'FINISHED';
  }

  public consumeCues(): RaceCueEvent[] {
    if (this.pendingCues.length === 0) return [];
    const copy = this.pendingCues;
    this.pendingCues = [];
    return copy;
  }

  public transitionTo(next: RaceState): boolean {
    if (next === this.state) return false;
    const allowed = VALID_TRANSITIONS[this.state];
    if (!allowed || !allowed.has(next)) {
      return false;
    }

    if (next === 'PAUSED') {
      this.previousNonPausedState = this.state;
    }

    this.state = next;
    return true;
  }

  public openMenu(): boolean {
    this.goBannerTimer = 0;
    this.countdownRemaining = 0;
    return this.transitionTo('MENU');
  }

  public enterFreeRunTimeTrial(): void {
    this.config = {
      ...this.config,
      mode: 'time-trial',
      aiCount: 0,
      totalLaps: 2,
    };
    this.resetRunCounters();
    this.state = 'RACING';
  }

  public prepareRace(config: Partial<RaceConfig>): boolean {
    if (this.state === 'COUNTDOWN' || this.state === 'RACING') {
      // Prevent starting twice while an active race is already underway.
      return false;
    }

    const mode: RaceModeId = config.mode ?? this.config.mode;
    const aiCount =
      mode === 'time-trial'
        ? 0
        : Math.max(1, Math.min(5, Math.round(config.aiCount ?? this.config.aiCount)));
    const totalLaps = Math.max(1, Math.min(5, Math.round(config.totalLaps ?? this.config.totalLaps)));
    this.config = {
      eventId: config.eventId ?? this.config.eventId,
      mode,
      difficulty: config.difficulty ?? this.config.difficulty,
      aiCount,
      totalLaps,
    };
    this.resetRunCounters();
    return this.transitionTo('GRID');
  }

  public beginCountdown(): boolean {
    if (this.state !== 'GRID' && this.state !== 'RESULTS') return false;
    if (!this.transitionTo('COUNTDOWN')) return false;
    this.countdownRemaining = COUNTDOWN_CONFIG.totalDurationSec;
    this.lastCountdownStep = 4;
    this.goBannerTimer = 0;
    return true;
  }

  public restartRace(): boolean {
    this.resetRunCounters();
    this.state = 'GRID';
    return this.beginCountdown();
  }

  public togglePause(): boolean {
    if (this.state === 'PAUSED') {
      return this.transitionTo(this.previousNonPausedState);
    }
    if (this.state === 'RACING' || this.state === 'COUNTDOWN' || this.state === 'GRID') {
      return this.transitionTo('PAUSED');
    }
    return false;
  }

  public step(dtSeconds: number, trackTotalLengthMeters: number, racers: readonly RacerStandingInput[], playerWrongWay: boolean): void {
    const dt = Math.max(0, dtSeconds);
    this.wrongWay = playerWrongWay && this.state === 'RACING';

    if (this.state === 'COUNTDOWN') {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
      const stepVal = this.countdownRemaining > 2.6 ? 3 : this.countdownRemaining > 1.6 ? 2 : this.countdownRemaining > 0.6 ? 1 : 0;
      if (stepVal < this.lastCountdownStep) {
        this.lastCountdownStep = stepVal;
        if (stepVal > 0) {
          this.pendingCues.push({ type: 'countdown-tick', countdownValue: stepVal });
        } else {
          this.pendingCues.push({ type: 'go' });
          this.goBannerTimer = COUNTDOWN_CONFIG.goDisplayDurationSec;
          this.transitionTo('RACING');
        }
      }
    } else if (this.state === 'RACING') {
      this.raceTimeSeconds += dt;
      if (this.goBannerTimer > 0) {
        this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
      }
    } else if (this.state === 'FINISHED') {
      this.raceTimeSeconds += dt;
      this.finishDelayTimer += dt;
      if (this.finishDelayTimer >= 1.6) {
        this.transitionTo('RESULTS');
      }
    }

    // Track actual finish times & handle simultaneous / near-simultaneous finishes deterministically.
    if (this.state === 'RACING' || this.state === 'FINISHED') {
      for (const r of racers) {
        if (r.lapsCompleted >= this.config.totalLaps && !this.finishOrderById.has(r.id)) {
          this.finishOrderById.set(r.id, this.nextFinishOrder++);
          this.finishTimeById.set(r.id, this.raceTimeSeconds);
        }
      }
    }

    // Compute progress-based race standings (never raw Euclidean distance).
    const enriched = racers.map((r) => {
      const fOrder = this.finishOrderById.get(r.id) ?? null;
      const fTime = this.finishTimeById.get(r.id) ?? r.totalRaceTimeSeconds;
      const finished = fOrder !== null;
      // Score: full laps + checkpoint fraction + spline progress (wrapped cleanly behind finish line).
      const wrappedProgress = r.checkpointsPassed === 0 && r.progress > 0.85 ? r.progress - 1 : r.progress;
      const score = r.lapsCompleted + wrappedProgress;
      return {
        ...r,
        finished,
        finishOrder: fOrder,
        totalRaceTimeSeconds: fTime,
        score,
      };
    });

    enriched.sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishOrder ?? 999) - (b.finishOrder ?? 999);
      }
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (Math.abs(b.score - a.score) > 0.0001) return b.score - a.score;
      return a.isPlayer ? -1 : 1;
    });

    const leaderScore = enriched[0]?.score ?? 0;
    this.standings = enriched.map((entry, idx) => ({
      ...entry,
      position: idx + 1,
      gapMeters: Math.max(0, Math.round((leaderScore - entry.score) * trackTotalLengthMeters)),
    }));

    const playerEntry = this.standings.find((s) => s.isPlayer);
    if (playerEntry && this.state === 'RACING') {
      if (playerEntry.position < this.lastPlayerPosition && this.raceTimeSeconds > 1.5) {
        this.pendingCues.push({ type: 'overtake', position: playerEntry.position });
      }
      this.lastPlayerPosition = playerEntry.position;

      // Player completed all laps -> finish Quick Race or Time Trial cleanly!
      if (playerEntry.finished && this.config.mode === 'quick-race') {
        this.results = this.buildResults(playerEntry);
        this.finishDelayTimer = 0;
        this.pendingCues.push({
          type: 'finish',
          position: playerEntry.position,
          won: playerEntry.position === 1,
        });
        this.transitionTo('FINISHED');
      } else if (playerEntry.finished && this.config.mode === 'time-trial') {
        this.results = this.buildResults(playerEntry);
        this.finishDelayTimer = 0;
        this.pendingCues.push({
          type: 'finish',
          position: 1,
          won: true,
        });
        this.transitionTo('FINISHED');
      }
    }
  }

  public notifyLapCompleted(completedLapCount: number, isPlayer: boolean): void {
    if (!isPlayer || this.state !== 'RACING') return;
    if (completedLapCount < this.config.totalLaps) {
      this.pendingCues.push({
        type: completedLapCount === this.config.totalLaps - 1 ? 'final-lap' : 'lap-complete',
      });
    }
  }

  public openResults(): boolean {
    if (this.standings.length > 0 && !this.results) {
      const p = this.standings.find((s) => s.isPlayer) ?? this.standings[0]!;
      this.results = this.buildResults(p);
    }
    return this.transitionTo('RESULTS');
  }

  public getTelemetry(): RaceTelemetry {
    const player = this.standings.find((s) => s.isPlayer);
    let label = '';
    if (this.state === 'COUNTDOWN') {
      label = this.lastCountdownStep > 0 && this.lastCountdownStep <= 3 ? String(this.lastCountdownStep) : '3';
    } else if (this.goBannerTimer > 0 && this.state === 'RACING') {
      label = 'GO!';
    }

    return {
      state: this.state,
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      aiCount: this.config.aiCount,
      totalLaps: this.config.totalLaps,
      countdownRemainingSec: Math.round(this.countdownRemaining * 100) / 100,
      countdownLabel: label,
      countdownStep: this.state === 'COUNTDOWN' ? Math.min(3, Math.max(1, this.lastCountdownStep)) : 0,
      goBannerTimerSec: this.goBannerTimer,
      raceTimeSeconds: this.raceTimeSeconds,
      controlsLocked: this.isControlsLocked(),
      position: player?.position ?? 1,
      totalRacers: Math.max(1, this.standings.length),
      wrongWay: this.wrongWay,
      standings: this.standings,
      results: this.results,
    };
  }

  private buildResults(playerEntry: RankedRacer): RaceResultsSnapshot {
    return {
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      totalLaps: this.config.totalLaps,
      playerPosition: playerEntry.position,
      playerTimeSeconds: playerEntry.totalRaceTimeSeconds ?? this.raceTimeSeconds,
      playerBestLapSeconds: playerEntry.bestLapSeconds,
      standings: this.standings.map((s) => ({ ...s })),
      won: playerEntry.position === 1,
    };
  }

  private resetRunCounters(): void {
    this.countdownRemaining = 0;
    this.lastCountdownStep = 4;
    this.goBannerTimer = 0;
    this.raceTimeSeconds = 0;
    this.finishDelayTimer = 0;
    this.nextFinishOrder = 1;
    this.finishOrderById.clear();
    this.finishTimeById.clear();
    this.lastPlayerPosition = 1;
    this.results = null;
    this.wrongWay = false;
    this.pendingCues = [];
  }
}
