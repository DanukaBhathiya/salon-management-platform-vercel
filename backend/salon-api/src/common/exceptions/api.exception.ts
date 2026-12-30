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

/** For checks that need the database, reported like any other invalid field. */
export const invalidField = (field: string, message: string): ApiException =>
  new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Check the highlighted fields.', [{ field, message }]);
