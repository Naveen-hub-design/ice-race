import type { Disposable } from '@/core/Disposable';
import { EngineError } from '@/core/errors';
import type { Logger } from '@/core/Logger';

export interface PhysicsStatus {
  initialized: boolean;
  gravityY: number;
  bodyCount: number;
}

/**
 * Lazy-initialized Rapier 3D physics context prepared for M2 vehicle dynamics.
 * In M1 the WASM runtime is not eagerly booted at startup so initial render stays fast,
 * while the real `@dimforge/rapier3d-compat` integration is wired and ready to initialize.
 */
export class PhysicsEngine implements Disposable {
  private readonly logger: Logger;
  private rapier: typeof import('@dimforge/rapier3d-compat') | null = null;
  private world: import('@dimforge/rapier3d-compat').World | null = null;
  private gravityY: number;

  constructor(logger: Logger, gravityY = -9.81) {
    this.logger = logger;
    this.gravityY = gravityY;
  }

  public get isInitialized(): boolean {
    return this.world !== null;
  }

  public async initialize(): Promise<void> {
    if (this.world) return;
    try {
      const module = await import('@dimforge/rapier3d-compat');
      await module.init();
      this.rapier = module;
      this.world = new module.World({ x: 0, y: this.gravityY, z: 0 });
      this.logger.info('PhysicsEngine', 'Rapier 3D WASM world initialized.', {
        gravityY: this.gravityY,
      });
    } catch (error) {
      throw new EngineError(
        'PHYSICS_INIT_FAILED',
        'Failed to initialize Rapier 3D physics runtime.',
        { cause: error, detail: error instanceof Error ? error.message : String(error) },
      );
    }
  }

  public step(fixedDeltaSeconds: number): void {
    if (!this.world) return;
    this.world.timestep = fixedDeltaSeconds;
    this.world.step();
  }

  public getWorld(): import('@dimforge/rapier3d-compat').World | null {
    return this.world;
  }

  public getRapier(): typeof import('@dimforge/rapier3d-compat') | null {
    return this.rapier;
  }

  public getStatus(): PhysicsStatus {
    return {
      initialized: this.world !== null,
      gravityY: this.gravityY,
      bodyCount: this.world ? this.world.bodies.len() : 0,
    };
  }

  public dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
      this.rapier = null;
      this.logger.info('PhysicsEngine', 'Rapier 3D world disposed.');
    }
  }
}
