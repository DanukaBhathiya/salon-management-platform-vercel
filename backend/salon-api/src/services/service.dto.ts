import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { EDITABLE_STATUSES, type EditableStatus } from '../branches/branch.dto.js';
import { PageDto } from '../common/api/pagination.js';
import { Trim, TrimToNull } from '../common/validation/text.js';

export class SaveServiceCategoryDto {
  @ApiProperty({ maxLength: 80 })
  @Trim()
  @IsString()
  @Length(1, 80, { message: 'Enter the category name' })
  name!: string;
}

export class ServiceCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class SaveServiceDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the service name' })
  name!: string;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 1000 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  description: string | null = null;

  @ApiProperty({ nullable: true, type: String, required: false, format: 'uuid' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  categoryId: string | null = null;

  @ApiProperty({ minimum: 5, maximum: 720 })
  @IsInt({ message: 'Enter a whole number of minutes' })
  @Min(5, { message: 'Use at least 5 minutes' })
  @Max(720, { message: 'Use at most 720 minutes' })
  durationMinutes!: number;

  @ApiProperty({ required: false, default: 0, minimum: 0, maximum: 240 })
  @IsInt({ message: 'Enter a whole number of minutes' })
  @Min(0)
  @Max(240, { message: 'Use at most 240 minutes' })
  bufferBeforeMinutes: number = 0;

  @ApiProperty({ required: false, default: 0, minimum: 0, maximum: 240 })
  @IsInt({ message: 'Enter a whole number of minutes' })
  @Min(0)
  @Max(240, { message: 'Use at most 240 minutes' })
  bufferAfterMinutes: number = 0;

  @ApiProperty({ example: '2500.00', description: 'A string, so that no precision is lost' })
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Enter an amount such as 2500 or 2500.50' })
  price!: string;

  @ApiProperty({ enum: EDITABLE_STATUSES, required: false, default: 'ACTIVE' })
  @IsIn(EDITABLE_STATUSES)
  status: EditableStatus = 'ACTIVE';

  @ApiProperty({ required: false, default: true, description: 'Whether customers can see it' })
  @IsBoolean()
  isPublic: boolean = true;

  @ApiProperty({ type: [String], format: 'uuid', description: 'Branches that offer the service' })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  branchIds!: string[];
}

export class ServiceDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: ServiceCategoryDto }) category!: ServiceCategoryDto | null;
  @ApiProperty() durationMinutes!: number;
  @ApiProperty() bufferBeforeMinutes!: number;
  @ApiProperty() bufferAfterMinutes!: number;
  @ApiProperty({ example: '2500.00' }) price!: string;
  @ApiProperty({ example: 'LKR' }) currency!: string;
  @ApiProperty({ enum: EDITABLE_STATUSES }) status!: string;
  @ApiProperty() isPublic!: boolean;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
}

export class ServicePageDto extends PageDto {
  @ApiProperty({ type: [ServiceDto] }) items!: ServiceDto[];
}
