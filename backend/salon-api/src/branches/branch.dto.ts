import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsPhoneNumber, IsString, Length, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { PageDto } from '../common/api/pagination.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { CLOSING_TIME_PATTERN, TIME_PATTERN } from './opening-hours.js';

/** ARCHIVED is reached only through DELETE, and archived records are never returned. */
export const EDITABLE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

export class OpeningPeriodDto {
  @ApiProperty({ minimum: 1, maximum: 7, description: 'ISO weekday: 1 is Monday, 7 is Sunday' })
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME_PATTERN, { message: 'Enter a time such as 09:00' })
  opens!: string;

  @ApiProperty({ example: '18:00', description: '24:00 means the end of the day' })
  @Matches(CLOSING_TIME_PATTERN, { message: 'Enter a time such as 18:00' })
  closes!: string;
}

export class SaveBranchDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the branch name' })
  name!: string;

  @ApiProperty({ maxLength: 300 })
  @Trim()
  @IsString()
  @Length(1, 300, { message: 'Enter the address' })
  address!: string;

  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100, { message: 'Enter the city or town' })
  city!: string;

  @ApiProperty({ nullable: true, type: String, required: false })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone: string | null = null;

  @ApiProperty({ enum: EDITABLE_STATUSES, default: 'ACTIVE', required: false })
  @IsIn(EDITABLE_STATUSES)
  status: EditableStatus = 'ACTIVE';

  @ApiProperty({ type: [OpeningPeriodDto], description: 'Replaces all opening hours. Days left out are closed.' })
  @IsArray()
  @ArrayMaxSize(28)
  @ValidateNested({ each: true })
  @Type(() => OpeningPeriodDto)
  openingHours!: OpeningPeriodDto[];
}

export class BranchDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() address!: string;
  @ApiProperty() city!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ enum: EDITABLE_STATUSES }) status!: string;
  @ApiProperty({ type: [OpeningPeriodDto] }) openingHours!: OpeningPeriodDto[];
}

export class BranchPageDto extends PageDto {
  @ApiProperty({ type: [BranchDto] }) items!: BranchDto[];
}
