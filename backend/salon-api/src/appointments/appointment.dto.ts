import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsPhoneNumber, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { PageDto, PageQuery } from '../common/api/pagination.js';
import { LOCAL_DATE_PATTERN, LOCAL_TIME_PATTERN } from '../common/time/zoned-time.js';
import { ToPhone } from '../common/validation/phone.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';
import { AppointmentActor, AppointmentSource, AppointmentStatus, NotificationEvent, NotificationStatus } from '../generated/prisma/enums.js';
import { ACTIONS, type AppointmentAction } from './status.js';

const LOCAL_TIME = { example: '2026-01-31T09:00', description: "In the salon's time zone" } as const;
const NotNull = () => ValidateIf((_, value) => value !== null);

export class AvailabilityQuery {
  @ApiProperty({ example: '2026-01-31' })
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  date!: string;

  @ApiProperty({ required: false, format: 'uuid', description: 'Leave out for any available person' })
  @MayBeOmitted()
  @IsUUID()
  employeeId?: string;
}

export class NewAvailabilityQuery extends AvailabilityQuery {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  branchId!: string;

  @ApiProperty({ type: String, description: 'Service IDs, separated by commas' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',') : value))
  @ArrayMinSize(1)
  @ArrayMaxSize(10, { message: 'Choose at most 10 services' })
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  serviceIds!: string[];
}

export class AvailabilityDto {
  @ApiProperty({ example: '2026-01-31' }) date!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [String], example: ['2026-01-31T09:00'], description: 'Start times. Not a reservation.' })
  slots!: string[];
}

class BookingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  branchId!: string;

  @ApiProperty({ type: [String], format: 'uuid', description: 'Done one after another by the same person' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one service' })
  @ArrayMaxSize(10, { message: 'Choose at most 10 services' })
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  serviceIds!: string[];

  @ApiProperty({ nullable: true, type: String, format: 'uuid', required: false, description: 'Null for any available person' })
  @NotNull()
  @IsUUID()
  employeeId: string | null = null;

  @ApiProperty(LOCAL_TIME)
  @Matches(LOCAL_TIME_PATTERN, { message: 'Choose a time' })
  startsAt!: string;

  @ApiProperty({ format: 'uuid', description: 'A new random ID per booking. Sending it again does not book twice.' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the name' })
  fullName!: string;

  @ApiProperty({ nullable: true, type: String, required: false })
  @TrimToNull()
  @NotNull()
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email: string | null = null;

  @ApiProperty({ required: false, default: true, description: 'Whether to email a reminder' })
  @IsBoolean()
  sendReminder: boolean = true;
}

export class CreateBookingDto extends BookingDto {
  @ApiProperty({ example: 'glow-colombo' })
  @IsString()
  @MaxLength(60)
  salonSlug!: string;

  @ApiProperty()
  @ToPhone()
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone!: string;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 500 })
  @TrimToNull()
  @NotNull()
  @IsString()
  @MaxLength(500, { message: 'Use at most 500 characters' })
  note: string | null = null;
}

export class CreateAppointmentDto extends BookingDto {
  @ApiProperty({ nullable: true, type: String, required: false })
  @ToPhone()
  @NotNull()
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone: string | null = null;

  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 1000, description: 'Never shown to the customer' })
  @TrimToNull()
  @NotNull()
  @IsString()
  @MaxLength(1000, { message: 'Use at most 1000 characters' })
  staffNote: string | null = null;
}

export class ReasonDto {
  @ApiProperty({ nullable: true, type: String, required: false, maxLength: 300 })
  @TrimToNull()
  @NotNull()
  @IsString()
  @MaxLength(300, { message: 'Use at most 300 characters' })
  reason: string | null = null;
}

export class RescheduleDto {
  @ApiProperty(LOCAL_TIME)
  @Matches(LOCAL_TIME_PATTERN, { message: 'Choose a time' })
  startsAt!: string;

  @ApiProperty({ nullable: true, type: String, format: 'uuid', required: false, description: 'Null for any available person' })
  @NotNull()
  @IsUUID()
  employeeId: string | null = null;
}

export class StaffNoteDto {
  @ApiProperty({ nullable: true, type: String, maxLength: 1000 })
  @TrimToNull()
  @NotNull()
  @IsString()
  @MaxLength(1000, { message: 'Use at most 1000 characters' })
  staffNote: string | null = null;
}

export class AppointmentQuery extends PageQuery {
  @ApiProperty({ example: '2026-01-31', description: "First day, in the business's time zone" })
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  from!: string;

  @ApiProperty({ example: '2026-01-31', description: 'Last day, included. At most 42 days in all.' })
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  to!: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @MayBeOmitted()
  @IsUUID()
  branchId?: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @MayBeOmitted()
  @IsUUID()
  employeeId?: string;

  @ApiProperty({ required: false, enum: AppointmentStatus })
  @MayBeOmitted()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}

export class CustomerAppointmentQuery extends PageQuery {
  @ApiProperty({ required: false, enum: ['upcoming', 'past'], default: 'upcoming' })
  @IsIn(['upcoming', 'past'])
  when: 'upcoming' | 'past' = 'upcoming';
}

class NamedDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class AppointmentItemDto {
  @ApiProperty() name!: string;
  @ApiProperty() durationMinutes!: number;
  @ApiProperty({ example: '2500.00' }) price!: string;
}

class AppointmentCustomerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Null for employees' }) phone!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Null for employees' }) email!: string | null;
}

/** As the salon's staff see it. */
export class AppointmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() reference!: string;
  @ApiProperty({ enum: AppointmentStatus }) status!: AppointmentStatus;
  @ApiProperty({ enum: AppointmentSource }) source!: AppointmentSource;
  @ApiProperty(LOCAL_TIME) startsAt!: string;
  @ApiProperty(LOCAL_TIME) endsAt!: string;
  @ApiProperty({ type: NamedDto }) branch!: NamedDto;
  @ApiProperty({ type: NamedDto }) employee!: NamedDto;
  @ApiProperty({ type: AppointmentCustomerDto }) customer!: AppointmentCustomerDto;
  @ApiProperty({ type: [AppointmentItemDto] }) items!: AppointmentItemDto[];
  @ApiProperty({ example: '2500.00' }) totalPrice!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ nullable: true, type: String }) customerNote!: string | null;
  @ApiProperty({ nullable: true, type: String }) staffNote!: string | null;
  @ApiProperty({ enum: ACTIONS, isArray: true, description: 'What the caller may do now' }) actions!: AppointmentAction[];
}

export class AppointmentPageDto extends PageDto {
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [AppointmentDto] }) items!: AppointmentDto[];
}

class HistoryEntryDto {
  @ApiProperty({ nullable: true, enum: AppointmentStatus }) fromStatus!: AppointmentStatus | null;
  @ApiProperty({ enum: AppointmentStatus }) toStatus!: AppointmentStatus;
  @ApiProperty({ nullable: true, type: String, description: 'Set when the appointment was moved' }) previousStartsAt!: string | null;
  @ApiProperty({ enum: AppointmentActor }) actor!: AppointmentActor;
  @ApiProperty({ nullable: true, type: String }) actorName!: string | null;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ example: '2026-01-31T09:00' }) at!: string;
}

class MessageDto {
  @ApiProperty({ enum: NotificationEvent }) event!: NotificationEvent;
  @ApiProperty({ enum: NotificationStatus }) status!: NotificationStatus;
  @ApiProperty({ example: '2026-01-31T09:00', description: 'When it was sent, or will be tried' }) at!: string;
}

export class AppointmentDetailsDto extends AppointmentDto {
  @ApiProperty({ type: [MessageDto], description: 'Emails to the customer' }) messages!: MessageDto[];
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [HistoryEntryDto] }) history!: HistoryEntryDto[];
}

class BookingSalonDto {
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Null when the salon has no public page' }) slug!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
}
class BookingBranchDto {
  @ApiProperty() name!: string;
  @ApiProperty() address!: string;
  @ApiProperty() city!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
}

/** As the customer sees it. Staff notes must never be added here. */
export class CustomerBookingDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() reference!: string;
  @ApiProperty({ enum: AppointmentStatus }) status!: AppointmentStatus;
  @ApiProperty({ type: BookingSalonDto }) salon!: BookingSalonDto;
  @ApiProperty({ type: BookingBranchDto }) branch!: BookingBranchDto;
  @ApiProperty({ nullable: true, type: String, description: 'Null when the salon keeps this person private' })
  staffName!: string | null;
  @ApiProperty(LOCAL_TIME) startsAt!: string;
  @ApiProperty(LOCAL_TIME) endsAt!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [AppointmentItemDto] }) items!: AppointmentItemDto[];
  @ApiProperty({ example: '2500.00' }) totalPrice!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({ description: 'Whether the customer can still cancel or move it' }) canChange!: boolean;
  @ApiProperty({ ...LOCAL_TIME, description: 'Changes are possible until this time' }) changeUntil!: string;
}

export class CustomerBookingPageDto extends PageDto {
  @ApiProperty({ type: [CustomerBookingDto] }) items!: CustomerBookingDto[];
}

export class NewBookingDto extends CustomerBookingDto {
  @ApiProperty({ description: 'Secret. Opens this booking without signing in.' }) token!: string;
}

export class CustomerProfileDto {
  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter your name' })
  fullName!: string;

  @ApiProperty({ nullable: true, type: String })
  @ToPhone()
  @NotNull()
  @IsPhoneNumber('LK', { message: 'Enter a valid phone number' })
  phone: string | null = null;
}
