export type EngineErrorCode =
  | 'WEBGL2_UNSUPPORTED'
  | 'RENDERER_INIT_FAILED'
  | 'CONTEXT_LOST'
  | 'SHADER_COMPILE_FAILED'
  | 'VIEWPORT_MISSING'
  | 'ASSET_LOAD_FAILED'
  | 'PHYSICS_INIT_FAILED'
  | 'UNKNOWN_FATAL';

export class EngineError extends Error {
  public readonly code: EngineErrorCode;
  public readonly recoverable: boolean;
  public readonly detail?: string;

  constructor(
    code: EngineErrorCode,
    message: string,
    options?: { recoverable?: boolean; detail?: string; cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'EngineError';
    this.code = code;
    this.recoverable = options?.recoverable ?? false;
    this.detail = options?.detail;
  }
}

export function normalizeError(error: unknown, fallbackCode: EngineErrorCode = 'UNKNOWN_FATAL'): EngineError {
  if (error instanceof EngineError) return error;
  if (error instanceof Error) {
    return new EngineError(fallbackCode, error.message, {
      detail: error.stack,
      cause: error,
    });
  }
  return new EngineError(fallbackCode, String(error));
}
