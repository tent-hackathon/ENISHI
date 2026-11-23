import type { ErrorCode, ErrorResponse } from '../shared/contracts';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    public readonly details?: Omit<ErrorResponse['error'], 'code'>,
  ) {
    super(code);
  }
}
