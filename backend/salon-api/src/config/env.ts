import { plainToInstance, Transform, Type, type ClassConstructor } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsString, Matches, Max, Min, MinLength, ValidateIf, validateSync } from 'class-validator';

/** Settings shared by the API and the worker. */
export class BaseEnv {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Matches(/^postgres(ql)?:\/\//, { message: 'DATABASE_URL must be a PostgreSQL URL' })
  DATABASE_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  DATABASE_POOL_MAX: number = 5;

  @Matches(/^rediss?:\/\//, { message: 'REDIS_URL must be a Redis URL' })
  REDIS_URL!: string;

  /** The Supabase Storage API, such as https://project.supabase.co/storage/v1 */
  @Matches(/^https?:\/\/.+[^/]$/, { message: 'STORAGE_URL must be a URL without a trailing slash' })
  STORAGE_URL!: string;

  /** The same API as browsers reach it, if that differs. May be a path on the web app's own address. */
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^(https?:\/\/|\/).*[^/]$/, { message: 'STORAGE_BROWSER_URL must be a URL or path without a trailing slash' })
  STORAGE_BROWSER_URL?: string;

  @IsString({ message: 'STORAGE_SECRET_KEY is required' })
  @IsNotEmpty({ message: 'STORAGE_SECRET_KEY is required' })
  STORAGE_SECRET_KEY!: string;

  @Matches(/^[a-z0-9-]+$/, { message: 'STORAGE_PUBLIC_BUCKET must use small letters, numbers and hyphens' })
  STORAGE_PUBLIC_BUCKET: string = 'public-media';

  @Matches(/^[a-z0-9-]+$/, { message: 'STORAGE_PRIVATE_BUCKET must use small letters, numbers and hyphens' })
  STORAGE_PRIVATE_BUCKET: string = 'private-uploads';

  /** Makes the secret links to guest bookings. Changing it stops earlier links from working. */
  @IsString({ message: 'BOOKING_LINK_SECRET is required' })
  @MinLength(32, { message: 'BOOKING_LINK_SECRET must have at least 32 characters' })
  BOOKING_LINK_SECRET!: string;
}

export class ApiEnv extends BaseEnv {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(65535)
  PORT: number = 3000;

  /** Comma-separated list of browser origins allowed to call the API. */
  @IsString()
  @IsNotEmpty()
  FRONTEND_ORIGIN: string = 'http://localhost:5173';

  @IsString({ message: 'JWT_ACCESS_SECRET is required' })
  @MinLength(32, { message: 'JWT_ACCESS_SECRET must have at least 32 characters' })
  JWT_ACCESS_SECRET!: string;

  /** Number of trusted reverse proxies in front of the API. Used to find the client IP. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY_HOPS: number = 0;

  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  SWAGGER_ENABLED: boolean = false;
}

export class WorkerEnv extends BaseEnv {
  @Matches(/^smtps?:\/\//, { message: 'SMTP_URL must be an SMTP URL' })
  SMTP_URL!: string;

  @IsString({ message: 'MAIL_FROM is required' })
  @IsNotEmpty()
  MAIL_FROM!: string;

  /** Public web app address used in email links. */
  @Matches(/^https?:\/\/[^/]+$/, { message: 'WEB_APP_URL must be an origin without a trailing slash' })
  WEB_APP_URL: string = 'http://localhost:5173';
}

/** Fails startup on bad configuration. Never includes values, which may be secrets. */
export function validateEnv<T extends BaseEnv>(schema: ClassConstructor<T>, raw: Record<string, unknown>): T {
  const env = plainToInstance(schema, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return env;
}
