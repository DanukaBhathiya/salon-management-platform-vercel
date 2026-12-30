import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEnum, IsUUID } from 'class-validator';
import { PageDto } from '../common/api/pagination.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';
import { TenantRole } from '../generated/prisma/enums.js';

export class UpdateRolesDto {
  @ApiProperty({ enum: TenantRole, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(TenantRole, { each: true })
  roles!: TenantRole[];

  @ApiProperty({ required: false, description: 'Whether a manager may work with every branch. Omit both to keep the current limits.' })
  @MayBeOmitted()
  @IsBoolean()
  allBranches?: boolean;

  @ApiProperty({ type: [String], format: 'uuid', required: false, description: 'Used when allBranches is false' })
  @MayBeOmitted()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  branchIds?: string[];
}

export class MemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: TenantRole, isArray: true }) roles!: TenantRole[];
  @ApiProperty({ description: 'Applies to managers. Owners always have every branch.' }) allBranches!: boolean;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
  @ApiProperty({ nullable: true, type: String, format: 'uuid', description: 'Their staff profile' }) employeeId!: string | null;
}

export class MemberPageDto extends PageDto {
  @ApiProperty({ type: [MemberDto] }) items!: MemberDto[];
}
