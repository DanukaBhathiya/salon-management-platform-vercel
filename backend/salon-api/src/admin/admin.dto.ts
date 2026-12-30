import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsISO4217CurrencyCode, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PageDto, PageQuery } from '../common/api/pagination.js';
import { LOCAL_DATE_PATTERN } from '../common/time/zoned-time.js';
import { Trim, TrimToNull } from '../common/validation/text.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';
import { BillingInterval, InvoiceStatus, PlanFeature, TenantStatus } from '../generated/prisma/enums.js';
import { SUBSCRIPTION_STATES, type SubscriptionState } from '../subscriptions/state.js';
import { InvoiceDto, PlanDto, UsageDto } from '../subscriptions/subscription.dto.js';

export class TenantQuery extends PageQuery {
  @ApiProperty({ required: false, maxLength: 120, description: "Part of the business's name or an owner's email address" })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiProperty({ required: false, enum: TenantStatus })
  @MayBeOmitted()
  @IsEnum(TenantStatus)
  status?: TenantStatus;
}

export class AdminTenantDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: TenantStatus }) status!: TenantStatus;
  @ApiProperty({ description: 'The chosen plan' }) planName!: string;
  @ApiProperty({ enum: SUBSCRIPTION_STATES }) subscriptionState!: SubscriptionState;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) endsAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class AdminTenantPageDto extends PageDto {
  @ApiProperty({ type: [AdminTenantDto] }) items!: AdminTenantDto[];
}
class OwnerDto {
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
}
/** Totals only. A salon's customers and appointments are never shown here. */
export class AdminTenantDetailsDto extends AdminTenantDto {
  @ApiProperty({ format: 'uuid' }) planId!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [OwnerDto] }) owners!: OwnerDto[];
  @ApiProperty({ type: UsageDto }) usage!: UsageDto;
  @ApiProperty({ description: 'Made in the last 30 days' }) recentAppointments!: number;
  @ApiProperty({ type: [InvoiceDto], description: 'The latest 20' }) invoices!: InvoiceDto[];
}

export class RequiredReasonDto {
  @ApiProperty({ maxLength: 500, description: 'Kept in the audit log' })
  @Trim()
  @IsString()
  @Length(3, 500, { message: 'Enter a reason' })
  reason!: string;
}

export class SetSubscriptionDto extends RequiredReasonDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  planId!: string;

  @ApiProperty({ nullable: true, type: String, example: '2026-12-31', description: 'The last day, included. Null for no end.' })
  @ValidateIf((_, value) => value !== null)
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  lastDay!: string | null;
}

const Limit = () => (target: object, key: string) => {
  ApiProperty({ nullable: true, type: Number, minimum: 1, description: 'Null means no limit' })(target, key);
  ValidateIf((_, value) => value !== null)(target, key);
  IsInt({ message: 'Enter a whole number, or nothing for no limit' })(target, key);
  Min(1, { message: 'Use at least 1' })(target, key);
  Max(100_000, { message: 'Use at most 100000' })(target, key);
};

export class SavePlanDto {
  @ApiProperty({ maxLength: 60 })
  @Trim()
  @IsString()
  @Length(1, 60, { message: 'Enter a name' })
  name!: string;

  @ApiProperty({ nullable: true, type: String, maxLength: 500 })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'Use at most 500 characters' })
  description: string | null = null;

  @ApiProperty({ example: '2500.00', description: 'A string, so that no precision is lost' })
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Enter an amount such as 2500 or 2500.50' })
  price!: string;

  @ApiProperty({ example: 'LKR' })
  @IsISO4217CurrencyCode({ message: 'Choose a valid currency' })
  currency!: string;

  @ApiProperty({ enum: BillingInterval })
  @IsEnum(BillingInterval)
  interval!: BillingInterval;

  @ApiProperty({ minimum: 0, maximum: 365, description: '0 offers no trial' })
  @IsInt({ message: 'Enter a whole number of days' })
  @Min(0, { message: 'Enter 0 or more' })
  @Max(365, { message: 'Use at most 365 days' })
  trialDays!: number;

  @Limit() branchLimit!: number | null;
  @Limit() employeeLimit!: number | null;
  @Limit() serviceLimit!: number | null;

  @ApiProperty({ enum: PlanFeature, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsEnum(PlanFeature, { each: true })
  features!: PlanFeature[];

  @ApiProperty({ description: 'Businesses can choose it' })
  @IsBoolean()
  isActive!: boolean;

  @ApiProperty({ minimum: 0, maximum: 1000 })
  @IsInt({ message: 'Enter a whole number' })
  @Min(0, { message: 'Enter 0 or more' })
  @Max(1000, { message: 'Use at most 1000' })
  sortOrder!: number;
}

export class AdminPlanDto extends PlanDto {
  @ApiProperty() isActive!: boolean;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ description: 'Businesses that chose it' }) businesses!: number;
}

export class PaymentQuery extends PageQuery {
  @ApiProperty({ required: false, enum: InvoiceStatus })
  @MayBeOmitted()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;
}
export class AdminInvoiceDto extends InvoiceDto {
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty() tenantName!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Of the payment' }) reference!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) paidAt!: string | null;
}
export class AdminInvoicePageDto extends PageDto {
  @ApiProperty({ type: [AdminInvoiceDto] }) items!: AdminInvoiceDto[];
}
export class RecordPaymentDto {
  @ApiProperty({ maxLength: 100, description: "The bank's reference. Never card or account numbers." })
  @Trim()
  @IsString()
  @Length(1, 100, { message: "Enter the bank's reference" })
  reference!: string;
}

export class SettingsDto {
  @ApiProperty({ minimum: 0, maximum: 90, description: 'Days that a paid plan keeps working after it ends' })
  @IsInt({ message: 'Enter a whole number of days' })
  @Min(0, { message: 'Enter 0 or more' })
  @Max(90, { message: 'Use at most 90 days' })
  graceDays!: number;

  @ApiProperty({ nullable: true, type: String, maxLength: 1000, description: 'Shown to owners with an open invoice. Without it, paid plans cannot be ordered.' })
  @TrimToNull()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000, { message: 'Use at most 1000 characters' })
  paymentInstructions: string | null = null;
}

class PlanCountDto {
  @ApiProperty() name!: string;
  @ApiProperty() businesses!: number;
}
class MoneyDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ example: '2500.00' }) amount!: string;
}
export class DashboardDto {
  @ApiProperty() active!: number;
  @ApiProperty() suspended!: number;
  @ApiProperty() deactivated!: number;
  @ApiProperty({ description: 'Last 30 days' }) newBusinesses!: number;
  @ApiProperty({ description: 'Made in the last 30 days' }) appointments!: number;
  @ApiProperty() openInvoices!: number;
  @ApiProperty({ type: [MoneyDto], description: 'Payments recorded in the last 30 days' }) received!: MoneyDto[];
  @ApiProperty({ type: [PlanCountDto] }) plans!: PlanCountDto[];
}

export class AdminAuditQuery extends PageQuery {
  @ApiProperty({ required: false, format: 'uuid' })
  @MayBeOmitted()
  @IsUUID()
  tenantId?: string;
}
export class AdminAuditEntryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() action!: string;
  @ApiProperty({ nullable: true, type: String }) actorName!: string | null;
  @ApiProperty({ nullable: true, type: String }) tenantName!: string | null;
  @ApiProperty() targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty({ nullable: true, type: Object }) metadata!: unknown;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class AdminAuditPageDto extends PageDto {
  @ApiProperty({ type: [AdminAuditEntryDto] }) items!: AdminAuditEntryDto[];
}
