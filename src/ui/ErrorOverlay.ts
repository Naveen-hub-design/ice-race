import type { EngineError } from '@/core/errors';

export class ErrorOverlay {
  public readonly element: HTMLElement;
  private readonly codeEl: HTMLElement;
  private readonly messageEl: HTMLElement;
  private readonly detailEl: HTMLElement;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'error-overlay';
    this.element.setAttribute('role', 'alert');
    this.element.setAttribute('data-testid', 'error-overlay');
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="error-card">
        <div class="error-code"></div>
        <h2 class="error-title">Graphics Engine Unavailable</h2>
        <p class="error-message"></p>
        <pre class="error-detail" hidden></pre>
        <button type="button" class="ui-btn is-primary" data-action="reload">Reload Application</button>
      </div>
    `;

    const codeEl = this.element.querySelector<HTMLElement>('.error-code');
    const messageEl = this.element.querySelector<HTMLElement>('.error-message');
    const detailEl = this.element.querySelector<HTMLElement>('.error-detail');
    const reloadBtn = this.element.querySelector<HTMLButtonElement>('[data-action="reload"]');
    if (!codeEl || !messageEl || !detailEl || !reloadBtn) {
      throw new Error('ErrorOverlay template missing required elements.');
    }

    this.codeEl = codeEl;
    this.messageEl = messageEl;
    this.detailEl = detailEl;
    reloadBtn.addEventListener('click', () => window.location.reload());
    parent.appendChild(this.element);
  }

  public show(error: EngineError): void {
    this.codeEl.textContent = error.code;
    this.messageEl.textContent = error.message;
    if (error.detail) {
      this.detailEl.textContent = error.detail;
      this.detailEl.hidden = false;
    } else {
      this.detailEl.hidden = true;
    }
    this.element.hidden = false;
  }

  public hide(): void {
    this.element.hidden = true;
  }

  public dispose(): void {
    this.element.remove();
  }
}
