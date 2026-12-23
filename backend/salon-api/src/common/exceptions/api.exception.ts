import { HttpException, HttpStatus } from '@nestjs/common';

export interface FieldError {
  field: string;
  message: string;
}

/** An expected failure with a stable code that clients can rely on. */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly errors: FieldError[] = [],
  ) {
    super(message, status);
  }
}
