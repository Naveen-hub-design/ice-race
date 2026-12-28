import { ENGINE_CONFIG } from '@/config/engineConfig';

export class LoadingScreen {
  public readonly element: HTMLElement;
  private readonly barFill: HTMLElement;
  private readonly stageLabel: HTMLElement;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'loading-overlay';
    this.element.setAttribute('data-testid', 'loading-screen');
    this.element.innerHTML = `
      <div class="loading-card">
        <div class="loading-kicker">${ENGINE_CONFIG.milestone} · Foundation Engine</div>
        <h1 class="loading-title">${ENGINE_CONFIG.title}</h1>
        <div class="loading-subtitle">${ENGINE_CONFIG.subtitle}</div>
        <div class="loading-bar-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="loading-bar-fill"></div>
        </div>
        <div class="loading-stage">Starting engine…</div>
      </div>
    `;

    const fill = this.element.querySelector<HTMLElement>('.loading-bar-fill');
    const stage = this.element.querySelector<HTMLElement>('.loading-stage');
    if (!fill || !stage) {
      throw new Error('LoadingScreen template missing required elements.');
    }

    this.barFill = fill;
    this.stageLabel = stage;
    parent.appendChild(this.element);
  }

  public setProgress(percent: number, stage: string): void {
    const clamped = Math.max(0, Math.min(100, percent));
    this.barFill.style.width = `${clamped}%`;
    this.barFill.parentElement?.setAttribute('aria-valuenow', String(Math.round(clamped)));
    this.stageLabel.textContent = stage;
  }

  public hide(): void {
    this.element.classList.add('is-hidden');
  }

  public dispose(): void {
    this.element.remove();
  }
}
