import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageDto, PageQuery } from '../common/api/pagination.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';

export class CustomerQuery extends PageQuery {
  @ApiProperty({ required: false, maxLength: 80, description: 'Part of a name, phone number or email address' })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @MaxLength(80)
  q?: string;
}

export class CustomerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
}

export class CustomerPageDto extends PageDto {
  @ApiProperty({ type: [CustomerDto] }) items!: CustomerDto[];
}

export class CustomerDetailsDto extends CustomerDto {
  @ApiProperty({ nullable: true, type: String, description: 'Never shown to the customer' }) note!: string | null;
  @ApiProperty() completed!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() noShows!: number;
  @ApiProperty() upcoming!: number;
}

export class CustomerNoteDto {
  @ApiProperty({ nullable: true, type: String, maxLength: 2000 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000, { message: 'Use at most 2000 characters' })
  note: string | null = null;
}
