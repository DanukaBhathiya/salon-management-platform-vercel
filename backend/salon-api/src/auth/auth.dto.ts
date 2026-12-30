import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength, MinLength } from 'class-validator';
import { normalizeEmail } from '../common/validation/email.js';
import { Trim } from '../common/validation/text.js';
import { PlatformRole, TenantRole, TenantStatus } from '../generated/prisma/enums.js';

export class EmailDto {
  @ApiProperty({ format: 'email' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalizeEmail(value) : value))
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email!: string;
}

export class LoginDto extends EmailDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  password!: string;
}

export class RegisterDto extends EmailDto {
  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10, { message: 'Use at least 10 characters' })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter your name' })
  fullName!: string;
}

export class TokenDto {
  @ApiProperty()
  @IsString()
  @Length(20, 100)
  token!: string;
}

export class ResetPasswordDto extends TokenDto {
  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10, { message: 'Use at least 10 characters' })
  @MaxLength(128)
  password!: string;
}

export class DeleteAccountDto {
  @ApiProperty({ description: 'The current password' })
  @IsString()
  @MaxLength(128)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10, { message: 'Use at least 10 characters' })
  @MaxLength(128)
  newPassword!: string;
}

export class MembershipSummaryDto {
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty() tenantName!: string;
  @ApiProperty({ enum: TenantStatus }) tenantStatus!: TenantStatus;
  @ApiProperty({ enum: TenantRole, isArray: true }) roles!: TenantRole[];
}

export class CurrentUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty({ enum: PlatformRole, nullable: true, type: String }) platformRole!: PlatformRole | null;
  @ApiProperty({ type: [MembershipSummaryDto] }) memberships!: MembershipSummaryDto[];
}

export class AuthResultDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ description: 'Access token lifetime in seconds' }) expiresIn!: number;
  @ApiProperty({ type: CurrentUserDto }) user!: CurrentUserDto;
}
