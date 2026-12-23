import { HttpStatus, type ValidationError, ValidationPipe } from '@nestjs/common';
import { ValidateIf } from 'class-validator';
import { ApiException, type FieldError } from '../exceptions/api.exception.js';

function flatten(errors: ValidationError[], prefix = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = `${prefix}${error.property}`;
    return [
      ...Object.values(error.constraints ?? {}).map((message) => ({ field, message })),
      ...flatten(error.children ?? [], `${field}.`),
    ];
  });
}

export const createValidationPipe = () =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Check the highlighted fields.', flatten(errors)),
  });

/** The field may be left out, but unlike `@IsOptional()` it may not be null. */
export const MayBeOmitted = () => ValidateIf((_, value) => value !== undefined);
