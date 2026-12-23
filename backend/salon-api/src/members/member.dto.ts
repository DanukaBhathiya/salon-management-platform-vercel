import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEnum } from 'class-validator';
import { PageDto } from '../common/api/pagination.js';
import { TenantRole } from '../generated/prisma/enums.js';

export class UpdateRolesDto {
  @ApiProperty({ enum: TenantRole, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(TenantRole, { each: true })
  roles!: TenantRole[];
}

export class MemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: TenantRole, isArray: true }) roles!: TenantRole[];
}

export class MemberPageDto extends PageDto {
  @ApiProperty({ type: [MemberDto] }) items!: MemberDto[];
}
