export interface Disposable {
  dispose(): void;
}

export class DisposableRegistry implements Disposable {
  private readonly disposables: Array<() => void> = [];
  private disposed = false;

  public add(target: Disposable | (() => void)): void {
    const fn = typeof target === 'function' ? target : () => target.dispose();
    if (this.disposed) {
      fn();
      return;
    }
    this.disposables.push(fn);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = this.disposables.length - 1; i >= 0; i--) {
      const fn = this.disposables[i];
      if (fn) fn();
    }
    this.disposables.length = 0;
  }

  public get isDisposed(): boolean {
    return this.disposed;
  }
}
