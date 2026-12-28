import {
  AI_DIFFICULTY_PROFILES,
  RACE_EVENTS,
  type AIDifficultyId,
  type RaceConfig,
  type RaceModeId,
} from '@/config/raceConfig';
import type { RaceResultsSnapshot, RaceState } from '@/gameplay/RaceManager';

export interface RaceOverlaysCallbacks {
  onStartRace: (config: RaceConfig) => void;
  onRestartRace: () => void;
  onReturnToMenu: () => void;
  onResumeFreeDrive: () => void;
  onOpenMainMenu?: () => void;
}

/**
 * Polished M7 Race Menu (Quick Race / Time Trial / Difficulty / Opponents / Laps)
 * and final Race Results modal backed strictly by real race telemetry.
 */
export class RaceOverlays {
  public readonly menuOverlay: HTMLElement;
  public readonly resultsOverlay: HTMLElement;

  private selectedMode: RaceModeId = 'quick-race';
  private selectedDifficulty: AIDifficultyId = 'normal';
  private selectedAiCount = 3;
  private selectedLaps = 2;
  private readonly selectedEventId = RACE_EVENTS[0]!.id;

  private readonly aiRowEl: HTMLElement;
  private readonly resultsBodyEl: HTMLElement;
  private readonly resultsTitleEl: HTMLElement;
  private readonly resultsMetaEl: HTMLElement;
  private readonly resultsSummaryEl: HTMLElement;

  constructor(parent: HTMLElement, callbacks: RaceOverlaysCallbacks) {
    this.menuOverlay = document.createElement('div');
    this.menuOverlay.className = 'race-overlay';
    this.menuOverlay.setAttribute('data-testid', 'race-menu-overlay');
    this.menuOverlay.hidden = true;
    this.menuOverlay.innerHTML = `
      <div class="race-card">
        <div class="pause-kicker">RACE SETUP</div>
        <h2 class="race-title">ICEBOUND</h2>
        <div class="race-event-pill">${RACE_EVENTS[0]!.name} · ${RACE_EVENTS[0]!.trackLabel}</div>

        <div class="race-group">
          <div class="race-group-label">MODE</div>
          <div class="segmented-row cols-2">
            <button type="button" class="ui-btn is-active" data-mode="quick-race" data-testid="mode-btn-quick-race">Quick Race</button>
            <button type="button" class="ui-btn" data-mode="time-trial" data-testid="mode-btn-time-trial">Time Trial</button>
          </div>
        </div>

        <div class="race-group" data-group="ai">
          <div class="race-group-label">AI OPPONENTS</div>
          <div class="segmented-row cols-3">
            <button type="button" class="ui-btn" data-ai="1" data-testid="ai-count-1">1 AI</button>
            <button type="button" class="ui-btn is-active" data-ai="3" data-testid="ai-count-3">3 AI</button>
            <button type="button" class="ui-btn" data-ai="5" data-testid="ai-count-5">5 AI</button>
          </div>
        </div>

        <div class="race-group">
          <div class="race-group-label">DIFFICULTY</div>
          <div class="segmented-row cols-3">
            <button type="button" class="ui-btn" data-diff="easy" data-testid="diff-btn-easy">${AI_DIFFICULTY_PROFILES.easy.label}</button>
            <button type="button" class="ui-btn is-active" data-diff="normal" data-testid="diff-btn-normal">${AI_DIFFICULTY_PROFILES.normal.label}</button>
            <button type="button" class="ui-btn" data-diff="hard" data-testid="diff-btn-hard">${AI_DIFFICULTY_PROFILES.hard.label}</button>
          </div>
        </div>

        <div class="race-group">
          <div class="race-group-label">LAPS</div>
          <div class="segmented-row cols-3">
            <button type="button" class="ui-btn" data-laps="1" data-testid="laps-btn-1">1 Lap</button>
            <button type="button" class="ui-btn is-active" data-laps="2" data-testid="laps-btn-2">2 Laps</button>
            <button type="button" class="ui-btn" data-laps="3" data-testid="laps-btn-3">3 Laps</button>
          </div>
        </div>

        <div class="race-actions">
          <button type="button" class="ui-btn is-primary" data-action="start" data-testid="start-race-btn">Start Race</button>
          <button type="button" class="ui-btn" data-action="free" data-testid="close-menu-btn">Resume Driving</button>
        </div>
      </div>
    `;

    this.resultsOverlay = document.createElement('div');
    this.resultsOverlay.className = 'race-overlay';
    this.resultsOverlay.setAttribute('data-testid', 'race-results-overlay');
    this.resultsOverlay.hidden = true;
    this.resultsOverlay.innerHTML = `
      <div class="race-card results-card">
        <div class="pause-kicker" data-testid="results-meta">QUICK RACE · NORMAL</div>
        <h2 class="race-title" data-testid="results-title">FINISHED — P1</h2>
        <div class="results-summary" data-testid="results-summary"></div>
        <div class="results-table" data-testid="results-table"></div>
        <div class="race-actions">
          <button type="button" class="ui-btn is-primary" data-action="restart" data-testid="results-restart-btn">Rematch</button>
          <button type="button" class="ui-btn" data-action="menu" data-testid="results-menu-btn">Race Setup</button>
          <button type="button" class="ui-btn" data-action="hub" data-testid="results-hub-btn">Main Menu</button>
        </div>
      </div>
    `;

    this.aiRowEl = this.menuOverlay.querySelector('[data-group="ai"]')!;
    this.resultsBodyEl = this.resultsOverlay.querySelector('[data-testid="results-table"]')!;
    this.resultsTitleEl = this.resultsOverlay.querySelector('[data-testid="results-title"]')!;
    this.resultsMetaEl = this.resultsOverlay.querySelector('[data-testid="results-meta"]')!;
    this.resultsSummaryEl = this.resultsOverlay.querySelector('[data-testid="results-summary"]')!;

    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset['mode'] as RaceModeId;
        this.refreshSelections();
      });
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-ai]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedAiCount = Number(btn.dataset['ai']);
        this.refreshSelections();
      });
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset['diff'] as AIDifficultyId;
        this.refreshSelections();
      });
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedLaps = Number(btn.dataset['laps']);
        this.refreshSelections();
      });
    });

    this.menuOverlay.querySelector('[data-action="start"]')?.addEventListener('click', () => {
      callbacks.onStartRace({
        eventId: this.selectedEventId,
        mode: this.selectedMode,
        difficulty: this.selectedDifficulty,
        aiCount: this.selectedMode === 'time-trial' ? 0 : this.selectedAiCount,
        totalLaps: this.selectedLaps,
      });
    });
    this.menuOverlay.querySelector('[data-action="free"]')?.addEventListener('click', callbacks.onResumeFreeDrive);
    this.resultsOverlay.querySelector('[data-action="restart"]')?.addEventListener('click', callbacks.onRestartRace);
    this.resultsOverlay.querySelector('[data-action="menu"]')?.addEventListener('click', callbacks.onReturnToMenu);
    this.resultsOverlay.querySelector('[data-action="hub"]')?.addEventListener('click', () => {
      if (callbacks.onOpenMainMenu) callbacks.onOpenMainMenu();
      else callbacks.onReturnToMenu();
    });

    parent.append(this.menuOverlay, this.resultsOverlay);
  }

  public setPresetMode(mode: RaceModeId): void {
    this.selectedMode = mode;
    this.refreshSelections();
  }

  public update(state: RaceState, results: RaceResultsSnapshot | null, suppressed = false): void {
    this.menuOverlay.hidden = suppressed || state !== 'MENU';
    this.resultsOverlay.hidden = state !== 'RESULTS' || !results;

    if (state === 'RESULTS' && results) {
      const modeLabel = results.mode === 'time-trial' ? 'TIME TRIAL' : 'QUICK RACE';
      const lapWord = results.totalLaps === 1 ? 'LAP' : 'LAPS';
      this.resultsMetaEl.textContent = `${modeLabel} · ${results.difficulty.toUpperCase()} · ${results.totalLaps} ${lapWord}`;
      this.resultsTitleEl.textContent =
        results.mode === 'time-trial'
          ? 'TIME TRIAL COMPLETE'
          : `${results.won ? 'VICTORY' : 'FINISHED'} — P${results.playerPosition}`;
      this.resultsSummaryEl.textContent = `Total ${formatTime(results.playerTimeSeconds)}  ·  Best Lap ${results.playerBestLapSeconds !== null ? formatTime(results.playerBestLapSeconds) : '--:--.-'}`;

      this.resultsBodyEl.replaceChildren(
        ...results.standings.map((r) => {
          const row = document.createElement('div');
          row.className = `results-row${r.isPlayer ? ' is-player' : ''}`;
          const pos = document.createElement('span');
          pos.className = 'r-pos';
          pos.textContent = `P${r.position}`;
          const swatch = document.createElement('span');
          swatch.className = 'r-swatch';
          swatch.style.background = r.color;
          const name = document.createElement('span');
          name.className = 'r-name';
          name.textContent = r.isPlayer ? `${r.name} (YOU)` : r.name;
          const time = document.createElement('span');
          time.className = 'r-time';
          time.textContent = r.finished && r.totalRaceTimeSeconds !== null
            ? formatTime(r.totalRaceTimeSeconds)
            : `+${r.gapMeters}m`;
          row.append(pos, swatch, name, time);
          return row;
        }),
      );
    }
  }

  public dispose(): void {
    this.menuOverlay.remove();
    this.resultsOverlay.remove();
  }

  private refreshSelections(): void {
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset['mode'] === this.selectedMode);
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-ai]').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset['ai']) === this.selectedAiCount);
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset['diff'] === this.selectedDifficulty);
    });
    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset['laps']) === this.selectedLaps);
    });
    this.aiRowEl.hidden = this.selectedMode === 'time-trial';
  }
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
