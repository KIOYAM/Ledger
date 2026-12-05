export type PulseGraphErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'PROOF_REQUIRED'
  | 'ALREADY_BOOTSTRAPPED'
  | 'UI_TEMPLATE_MISSING'
  | 'INVALID_JSON'
  | 'IO_ERROR'
  | 'CONNECTOR_UNSAFE'
  | 'STATE_ERROR';

export class PulseGraphError extends Error {
  readonly code: PulseGraphErrorCode;
  readonly details?: unknown;

  constructor(code: PulseGraphErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'PulseGraphError';
    this.code = code;
    this.details = details;
  }
}

export function isPulseGraphError(error: unknown): error is PulseGraphError {
  return error instanceof PulseGraphError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
