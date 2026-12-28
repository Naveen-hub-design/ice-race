import { ENGINE_CONFIG } from '@/config/engineConfig';
import type { QualityTier } from '@/config/graphicsProfiles';

export class GameShell {
  private readonly brandEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly tierEl: HTMLElement;

  constructor(parent: HTMLElement) {
    this.brandEl = document.createElement('header');
    this.brandEl.className = 'hud-brand';
    this.brandEl.innerHTML = `
      <div class="hud-brand-row">
        <span class="hud-brand-title">${ENGINE_CONFIG.title}</span>
        <span class="hud-milestone-tag">${ENGINE_CONFIG.milestone}</span>
      </div>
      <div class="hud-status-row">
        <span class="hud-fps" data-testid="hud-fps">-- FPS</span>
        <span data-testid="hud-tier">INIT</span>
        <span>WebGL2</span>
      </div>
    `;

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'hud-hint';
    this.hintEl.textContent = 'WASD/Arrows drive · Space drift · C cam · R reset · Esc pause · ` debug';

    const fpsEl = this.brandEl.querySelector<HTMLElement>('[data-testid="hud-fps"]');
    const tierEl = this.brandEl.querySelector<HTMLElement>('[data-testid="hud-tier"]');
    if (!fpsEl || !tierEl) {
      throw new Error('GameShell template missing required elements.');
    }

    this.fpsEl = fpsEl;
    this.tierEl = tierEl;

    parent.appendChild(this.brandEl);
    parent.appendChild(this.hintEl);
  }

  public update(fps: number, tier: QualityTier): void {
    this.fpsEl.textContent = `${Math.round(fps)} FPS`;
    this.tierEl.textContent = tier;
  }

  public setVisible(visible: boolean): void {
    this.brandEl.hidden = !visible;
    this.hintEl.hidden = !visible;
  }

  public dispose(): void {
    this.brandEl.remove();
    this.hintEl.remove();
  }
}
