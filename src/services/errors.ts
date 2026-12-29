import type { EngineErrorCode } from '@/types';

export class PaktoError extends Error {
  code: EngineErrorCode;
  status?: number;
  details?: string;

  constructor(code: EngineErrorCode, message: string, options?: { status?: number; details?: string }) {
    super(message);
    this.name = 'PaktoError';
    this.code = code;
    this.status = options?.status;
    this.details = options?.details;
  }
}

export function normalizeError(err: unknown, fallbackCode: EngineErrorCode = 'OPERATION_FAILED'): PaktoError {
  if (err instanceof PaktoError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('ENGINE_UNAVAILABLE')) return new PaktoError('ENGINE_UNAVAILABLE', 'Local Python engine is unavailable.', { details: msg });
  if (msg.includes('ENGINE_STARTUP_FAILED')) return new PaktoError('ENGINE_STARTUP_FAILED', 'Local Python engine failed to start.', { details: msg });
  if (msg.includes('PERMISSION_DENIED')) return new PaktoError('PERMISSION_DENIED', 'Permission denied for this operation.', { details: msg });
  if (msg.includes('CANCELLED')) return new PaktoError('OPERATION_CANCELLED', 'Operation was cancelled by the user.', { details: msg });
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('ECONNREFUSED')) {
    return new PaktoError('NETWORK_UNAVAILABLE', 'Unable to reach the server or local bridge.', { details: msg });
  }
  return new PaktoError(fallbackCode, msg || 'An unexpected error occurred.');
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
