import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO4217CurrencyCode, IsString, IsTimeZone, Length } from 'class-validator';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';
import { TenantStatus } from '../generated/prisma/enums.js';

const Trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class UpdateTenantDto {
  @ApiProperty({ required: false, maxLength: 120 })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the business name' })
  name?: string;

  @ApiProperty({ required: false, example: 'Asia/Colombo', description: 'IANA time zone' })
  @MayBeOmitted()
  @IsTimeZone({ message: 'Choose a valid time zone' })
  timezone?: string;

  @ApiProperty({ required: false, example: 'LKR' })
  @MayBeOmitted()
  @IsISO4217CurrencyCode({ message: 'Choose a valid currency' })
  currency?: string;
}

export class CreateTenantDto extends UpdateTenantDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the business name' })
  declare name: string;
}

export class TenantDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: TenantStatus }) status!: TenantStatus;
  @ApiProperty() timezone!: string;
  @ApiProperty() currency!: string;
}
