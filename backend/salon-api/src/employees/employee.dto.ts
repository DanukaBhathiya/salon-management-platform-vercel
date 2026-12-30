import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsPhoneNumber, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { EDITABLE_STATUSES, type EditableStatus } from '../branches/branch.dto.js';
import { CLOSING_TIME_PATTERN, TIME_PATTERN } from '../branches/opening-hours.js';
import { PageDto } from '../common/api/pagination.js';
import { LOCAL_TIME_PATTERN } from '../common/time/zoned-time.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { TenantRole } from '../generated/prisma/enums.js';
import { ImageDto } from '../media/media.dto.js';

export class SaveEmployeeDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the name' })
  fullName!: string;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 80 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  jobTitle: string | null = null;

  @ApiProperty({ nullable: true, type: String, required: false, description: 'Internal; never shown publicly' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone: string | null = null;

  @ApiProperty({ enum: EDITABLE_STATUSES, required: false, default: 'ACTIVE' })
  @IsIn(EDITABLE_STATUSES)
  status: EditableStatus = 'ACTIVE';

  @ApiProperty({ required: false, default: true, description: 'Whether customers can see this person' })
  @IsBoolean()
  isPublic: boolean = true;

  @ApiProperty({ type: [String], format: 'uuid', description: 'Leaving a branch removes the working hours there' })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  branchIds!: string[];

  @ApiProperty({ type: [String], format: 'uuid', description: 'Services this person can perform' })
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  serviceIds!: string[];
}

class EmployeeAccountDto {
  @ApiProperty() email!: string;
  @ApiProperty({ enum: TenantRole, isArray: true }) roles!: TenantRole[];
}

export class EmployeeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ nullable: true, type: String }) jobTitle!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ enum: EDITABLE_STATUSES }) status!: string;
  @ApiProperty() isPublic!: boolean;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
  @ApiProperty({ type: [String], format: 'uuid' }) serviceIds!: string[];
  @ApiProperty({ nullable: true, type: ImageDto }) photo!: ImageDto | null;
  @ApiProperty({ nullable: true, type: EmployeeAccountDto, description: 'The login, if there is one' })
  account!: EmployeeAccountDto | null;
}

export class EmployeePageDto extends PageDto {
  @ApiProperty({ type: [EmployeeDto] }) items!: EmployeeDto[];
}

export class PeriodDto {
  @ApiProperty({ example: '13:00' })
  @Matches(TIME_PATTERN, { message: 'Enter a time such as 09:00' })
  starts!: string;

  @ApiProperty({ example: '14:00', description: '24:00 means the end of the day' })
  @Matches(CLOSING_TIME_PATTERN, { message: 'Enter a time such as 18:00' })
  ends!: string;
}

export class WorkingPeriodDto extends PeriodDto {
  @ApiProperty({ format: 'uuid', description: 'A branch this person is assigned to' })
  @IsUUID()
  branchId!: string;

  @ApiProperty({ minimum: 1, maximum: 7, description: 'ISO weekday: 1 is Monday, 7 is Sunday' })
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @ApiProperty({ type: [PeriodDto] })
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => PeriodDto)
  breaks!: PeriodDto[];
}

export class SaveScheduleDto {
  @ApiProperty({ type: [WorkingPeriodDto], description: 'Replaces all working hours' })
  @IsArray()
  @ArrayMaxSize(42)
  @ValidateNested({ each: true })
  @Type(() => WorkingPeriodDto)
  workingHours!: WorkingPeriodDto[];
}

export class CreateLeaveDto {
  @ApiProperty({ example: '2026-01-31T00:00', description: "In the business's time zone" })
  @Matches(LOCAL_TIME_PATTERN, { message: 'Enter a date and time' })
  startsAt!: string;

  @ApiProperty({ example: '2026-02-01T00:00', description: "In the business's time zone. Not included in the leave." })
  @Matches(LOCAL_TIME_PATTERN, { message: 'Enter a date and time' })
  endsAt!: string;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 200 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  reason: string | null = null;
}

export class LeaveDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: '2026-01-31T00:00' }) startsAt!: string;
  @ApiProperty({ example: '2026-02-01T00:00' }) endsAt!: string;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
}

export class ScheduleDto {
  @ApiProperty() fullName!: string;
  @ApiProperty({ description: 'All times are in this time zone' }) timezone!: string;
  @ApiProperty({ type: [WorkingPeriodDto] }) workingHours!: WorkingPeriodDto[];
  @ApiProperty({ type: [LeaveDto], description: 'Current and future leave' }) leave!: LeaveDto[];
}
