import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { PageDto } from '../common/api/pagination.js';
import type { Invoice, Plan } from '../generated/prisma/client.js';
import { BillingInterval, InvoiceStatus, PlanFeature } from '../generated/prisma/enums.js';
import { SUBSCRIPTION_STATES, type SubscriptionState } from './state.js';

const LIMIT = { nullable: true, type: Number, description: 'Null means no limit' } as const;

export class PlanDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ example: '2500.00' }) price!: string;
  @ApiProperty({ example: 'LKR' }) currency!: string;
  @ApiProperty({ enum: BillingInterval }) interval!: BillingInterval;
  @ApiProperty() trialDays!: number;
  @ApiProperty(LIMIT) branchLimit!: number | null;
  @ApiProperty(LIMIT) employeeLimit!: number | null;
  @ApiProperty(LIMIT) serviceLimit!: number | null;
  @ApiProperty({ enum: PlanFeature, isArray: true }) features!: PlanFeature[];
  @ApiProperty() isDefault!: boolean;
}

export class InvoiceDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'INV-000042' }) number!: string;
  @ApiProperty() planName!: string;
  @ApiProperty({ enum: BillingInterval }) interval!: BillingInterval;
  @ApiProperty({ example: '2500.00' }) amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ enum: InvoiceStatus }) status!: InvoiceStatus;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) periodStart!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) periodEnd!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class InvoicePageDto extends PageDto {
  @ApiProperty({ type: [InvoiceDto] }) items!: InvoiceDto[];
}

export class UsageDto {
  @ApiProperty() branches!: number;
  @ApiProperty() employees!: number;
  @ApiProperty() services!: number;
}

export class SubscriptionDto {
  @ApiProperty({ enum: SUBSCRIPTION_STATES }) state!: SubscriptionState;
  @ApiProperty({ type: PlanDto, description: 'The plan whose limits apply now' }) plan!: PlanDto;
  @ApiProperty({ description: 'Differs from the plan above after it has ended' }) chosenPlanName!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) endsAt!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: 'Paid plans keep working until then' }) graceEndsAt!: string | null;
  @ApiProperty() trialAvailable!: boolean;
  @ApiProperty({ type: UsageDto, description: 'Active records' }) usage!: UsageDto;
  @ApiProperty({ type: [PlanDto], description: 'Plans that can be chosen' }) plans!: PlanDto[];
  @ApiProperty({ nullable: true, type: InvoiceDto }) openInvoice!: InvoiceDto | null;
  @ApiProperty({ nullable: true, type: String, description: 'Null while paid plans cannot be ordered' }) paymentInstructions!: string | null;
}

export class ChoosePlanDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  planId!: string;
}

export const toPlanDto = ({ id, name, description, price, currency, interval, trialDays, branchLimit, employeeLimit, serviceLimit, features, isDefault }: Plan): PlanDto => ({
  id,
  name,
  description,
  price: price.toFixed(2),
  currency,
  interval,
  trialDays,
  branchLimit,
  employeeLimit,
  serviceLimit,
  features,
  isDefault,
});

export const toInvoiceDto = (row: Invoice): InvoiceDto => ({
  id: row.id,
  number: `INV-${String(row.number).padStart(6, '0')}`,
  planName: row.planName,
  interval: row.interval,
  amount: row.amount.toFixed(2),
  currency: row.currency,
  status: row.status,
  periodStart: row.periodStart?.toISOString() ?? null,
  periodEnd: row.periodEnd?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});
