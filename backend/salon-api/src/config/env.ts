import { plainToInstance, Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsString, Matches, Max, Min, validateSync } from 'class-validator';

export class Env {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(65535)
  PORT: number = 3000;

  @Matches(/^postgres(ql)?:\/\//, { message: 'DATABASE_URL must be a PostgreSQL URL' })
  DATABASE_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  DATABASE_POOL_MAX: number = 5;

  @Matches(/^rediss?:\/\//, { message: 'REDIS_URL must be a Redis URL' })
  REDIS_URL!: string;

  /** Comma-separated list of browser origins allowed to call the API. */
  @IsString()
  @IsNotEmpty()
  FRONTEND_ORIGIN: string = 'http://localhost:5173';

  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  SWAGGER_ENABLED: boolean = false;
}

/** Fails startup on bad configuration. Never includes values, which may be secrets. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return env;
}
