import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsUUID, ValidateIf } from 'class-validator';
import { EmailDto } from '../auth/auth.dto.js';
import { TrimToNull } from '../common/validation/text.js';
import { TenantRole } from '../generated/prisma/enums.js';

/** Owners are not invited. An owner can promote a member after they join. */
export const INVITABLE_ROLES = ['SALON_MANAGER', 'EMPLOYEE'] as const;

export class CreateInvitationDto extends EmailDto {
  @ApiProperty({ enum: INVITABLE_ROLES })
  @IsIn(INVITABLE_ROLES)
  role!: (typeof INVITABLE_ROLES)[number];

  @ApiProperty({ nullable: true, type: String, format: 'uuid', required: false, description: 'Required for EMPLOYEE' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  employeeId: string | null = null;

  @ApiProperty({ required: false, default: false, description: 'For managers. Employees follow their staff profile.' })
  @IsBoolean()
  allBranches: boolean = false;

  @ApiProperty({ type: [String], format: 'uuid', required: false, description: 'For managers without all branches' })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  branchIds: string[] = [];
}

export class InvitationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: TenantRole }) role!: TenantRole;
  @ApiProperty() allBranches!: boolean;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) employeeId!: string | null;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
}

/** Shown to whoever holds the link, before they sign in. */
export class InvitationPreviewDto {
  @ApiProperty() businessName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: TenantRole }) role!: TenantRole;
}

export class AcceptedInvitationDto {
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
}
