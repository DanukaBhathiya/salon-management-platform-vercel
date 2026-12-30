import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsEmail, IsPhoneNumber, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { OpeningPeriodDto } from '../branches/branch.dto.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { ImageDto } from '../media/media.dto.js';
import { SLUG_PATTERN } from './slug.js';

export const ONBOARDING_STEPS = ['PROFILE', 'CATEGORY', 'BRANCH', 'SERVICE', 'STAFF'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export class UpdateSalonDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the business name' })
  name!: string;

  @ApiProperty({ example: 'glow-colombo', description: 'Part of the public web address' })
  @Trim()
  @IsString()
  @Length(3, 60, { message: 'Use 3 to 60 characters' })
  @Matches(SLUG_PATTERN, { message: 'Use small letters, numbers and single hyphens' })
  slug!: string;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 2000 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000, { message: 'Use at most 2000 characters' })
  description: string | null = null;

  @ApiProperty({ nullable: true, type: String, required: false, description: 'Shown publicly' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone: string | null = null;

  @ApiProperty({ nullable: true, type: String, required: false, description: 'Shown publicly' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email: string | null = null;

  @ApiProperty({ type: [String], example: ['hair-salon'] })
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsString({ each: true })
  categories!: string[];
}

export class SalonCategoryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

export class OnboardingStepDto {
  @ApiProperty({ enum: ONBOARDING_STEPS }) step!: OnboardingStep;
  @ApiProperty() done!: boolean;
}

export class SalonProfileDto {
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ type: [String] }) categories!: string[];
  @ApiProperty({ nullable: true, type: ImageDto }) logo!: ImageDto | null;
  @ApiProperty({ type: [ImageDto] }) gallery!: ImageDto[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) publishedAt!: string | null;
  @ApiProperty({ type: [OnboardingStepDto], description: 'All must be done before publishing' })
  onboarding!: OnboardingStepDto[];
}

class PublicBranchDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() address!: string;
  @ApiProperty() city!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ type: [OpeningPeriodDto] }) openingHours!: OpeningPeriodDto[];
}

class PublicServiceDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String }) category!: string | null;
  @ApiProperty() durationMinutes!: number;
  @ApiProperty({ example: '2500.00' }) price!: string;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
}

class PublicStaffDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) jobTitle!: string | null;
  @ApiProperty({ nullable: true, type: String }) photoUrl!: string | null;
  @ApiProperty({ type: [String], format: 'uuid' }) branchIds!: string[];
  @ApiProperty({ type: [String], format: 'uuid' }) serviceIds!: string[];
}

/** Everything the public may see. Internal fields must never be added here. */
export class PublicSalonDto {
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ type: [String] }) categories!: string[];
  @ApiProperty() timezone!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: [PublicBranchDto] }) branches!: PublicBranchDto[];
  @ApiProperty({ type: [PublicServiceDto] }) services!: PublicServiceDto[];
  @ApiProperty({ type: [PublicStaffDto] }) staff!: PublicStaffDto[];
  @ApiProperty({ nullable: true, type: String }) logoUrl!: string | null;
  @ApiProperty({ type: [String] }) galleryUrls!: string[];
}
