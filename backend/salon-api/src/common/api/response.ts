import { applyDecorators, type CallHandler, type ExecutionContext, HttpStatus, Injectable, type NestInterceptor, SetMetadata, type Type } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiExtraModels, ApiProperty, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { map, type Observable } from 'rxjs';

const RAW_RESPONSE = 'raw-response';

/** Skips the standard response envelope, for example for health checks. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE, [context.getHandler(), context.getClass()])) {
      return next.handle();
    }
    return next.handle().pipe(
      map((data: unknown) => ({
        success: true,
        message: 'Operation completed successfully.',
        data: data ?? null,
        timestamp: new Date().toISOString(),
      })),
    );
  }
}

class FieldErrorDto {
  @ApiProperty() field!: string;
  @ApiProperty() message!: string;
}

export class ErrorResponseDto {
  @ApiProperty({ example: false }) success!: false;
  @ApiProperty({ description: 'Stable, machine-readable error code' }) code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: [FieldErrorDto] }) errors!: FieldErrorDto[];
  @ApiProperty() requestId!: string;
  @ApiProperty({ format: 'date-time' }) timestamp!: string;
}

const schemaOf = (model?: Type | [Type]) => {
  if (!model) return { type: 'object', nullable: true, example: null };
  return Array.isArray(model)
    ? { type: 'array', items: { $ref: getSchemaPath(model[0]) } }
    : { $ref: getSchemaPath(model) };
};

/** Documents the success envelope and the shared error shape. Use `[Model]` for a list. */
export function ApiEnvelope(model?: Type | [Type], status: HttpStatus = HttpStatus.OK) {
  return applyDecorators(
    ApiExtraModels(ErrorResponseDto, ...[model ?? []].flat()),
    ApiResponse({
      status,
      schema: {
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: schemaOf(model),
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
    }),
    ApiResponse({ status: '4XX', type: ErrorResponseDto }),
  );
}
