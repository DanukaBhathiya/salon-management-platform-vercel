import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsPhoneNumber, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { OpeningPeriodDto } from '../branches/branch.dto.js';
import { PageDto, PageQuery } from '../common/api/pagination.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';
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

export class BookingSettingsDto {
  @ApiProperty({ minimum: 5, maximum: 120, description: 'Minutes between the start times offered' })
  @IsIn([5, 10, 15, 20, 30, 60, 120], { message: 'Choose one of the listed intervals' })
  slotMinutes!: number;

  @ApiProperty({ minimum: 0, maximum: 43_200 })
  @IsInt({ message: 'Enter a whole number' })
  @Min(0)
  @Max(43_200, { message: 'Use at most 30 days' })
  minNoticeMinutes!: number;

  @ApiProperty({ minimum: 1, maximum: 365 })
  @IsInt({ message: 'Enter a whole number of days' })
  @Min(1, { message: 'Use at least 1 day' })
  @Max(365, { message: 'Use at most 365 days' })
  maxAdvanceDays!: number;

  @ApiProperty({ minimum: 0, maximum: 43_200 })
  @IsInt({ message: 'Enter a whole number' })
  @Min(0)
  @Max(43_200, { message: 'Use at most 30 days' })
  changeNoticeMinutes!: number;

  @ApiProperty({ description: 'False leaves online bookings waiting for staff to confirm them' })
  @IsBoolean()
  autoConfirm!: boolean;

  @ApiProperty({ minimum: 0, maximum: 168, description: 'Hours before the start. 0 sends no reminders.' })
  @IsInt({ message: 'Enter a whole number of hours' })
  @Min(0, { message: 'Enter 0 or more' })
  @Max(168, { message: 'Use at most 168 hours (7 days)' })
  reminderHours!: number;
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

class PublicBookingRulesDto {
  @ApiProperty() maxAdvanceDays!: number;
  @ApiProperty() changeNoticeMinutes!: number;
  @ApiProperty({ description: 'False means that the salon confirms each booking itself' }) autoConfirm!: boolean;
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
  @ApiProperty({ type: PublicBookingRulesDto }) booking!: PublicBookingRulesDto;
  @ApiProperty({ type: [PublicBranchDto] }) branches!: PublicBranchDto[];
  @ApiProperty({ type: [PublicServiceDto] }) services!: PublicServiceDto[];
  @ApiProperty({ type: [PublicStaffDto] }) staff!: PublicStaffDto[];
  @ApiProperty({ nullable: true, type: String }) logoUrl!: string | null;
  @ApiProperty({ type: [String] }) galleryUrls!: string[];
}

export class SalonSearchQuery extends PageQuery {
  @ApiProperty({ required: false, maxLength: 80, description: 'Part of a salon or service name' })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiProperty({ required: false, maxLength: 80, description: 'Part of a city name' })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiProperty({ required: false, example: 'hair-salon' })
  @MayBeOmitted()
  @IsString()
  @MaxLength(60)
  category?: string;
}

export class SalonCardDto {
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ type: [String] }) categories!: string[];
  @ApiProperty({ type: [String] }) cities!: string[];
  @ApiProperty({ nullable: true, type: String }) logoUrl!: string | null;
}

export class SalonCardPageDto extends PageDto {
  @ApiProperty({ type: [SalonCardDto] }) items!: SalonCardDto[];
}
