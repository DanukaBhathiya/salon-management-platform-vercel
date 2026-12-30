import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { LOCAL_DATE_PATTERN } from '../common/time/zoned-time.js';
import { MayBeOmitted } from '../common/validation/validation.pipe.js';

export const GROUPINGS = ['day', 'week', 'month'] as const;
export type Grouping = (typeof GROUPINGS)[number];

export class BranchQuery {
  @ApiProperty({ required: false, format: 'uuid' })
  @MayBeOmitted()
  @IsUUID()
  branchId?: string;
}

export class ReportQuery extends BranchQuery {
  @ApiProperty({ example: '2026-01-01', description: "First day, in the business's time zone" })
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  from!: string;

  @ApiProperty({ example: '2026-01-31', description: 'Last day, included. At most 366 days in all.' })
  @Matches(LOCAL_DATE_PATTERN, { message: 'Enter a date' })
  to!: string;

  @ApiProperty({ required: false, enum: GROUPINGS, default: 'day', description: 'Weeks start on Monday' })
  @IsIn(GROUPINGS)
  groupBy: Grouping = 'day';
}

export class SummaryDto {
  @ApiProperty({ example: '2026-01-31' }) today!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ description: 'Today, without cancelled appointments' }) todayTotal!: number;
  @ApiProperty() todayCompleted!: number;
  @ApiProperty() todayRemaining!: number;
  @ApiProperty() todayNoShows!: number;
  @ApiProperty({ example: '12500.00', description: "Value of today's appointments. Not money received." }) todayBookedValue!: string;
  @ApiProperty({ description: 'Upcoming bookings that wait for confirmation' }) waiting!: number;
  @ApiProperty({ description: 'Later than today, in the next 7 days' }) nextSevenDays!: number;
}

export class PeriodCountsDto {
  @ApiProperty({ example: '2026-01-31', description: 'First day of the period' }) period!: string;
  @ApiProperty() upcoming!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() noShow!: number;
}
class ServiceUseDto {
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Without cancelled appointments and no-shows' }) booked!: number;
}
class EmployeeWorkDto {
  @ApiProperty() name!: string;
  @ApiProperty() completed!: number;
  @ApiProperty() noShow!: number;
  @ApiProperty({ example: '12500.00' }) completedValue!: string;
}
class RetentionDto {
  @ApiProperty({ description: 'People with a completed appointment in the period' }) customers!: number;
  @ApiProperty({ description: 'Of these, people who had completed one before the period too' }) returning!: number;
}

export class AppointmentReportDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: [PeriodCountsDto] }) periods!: PeriodCountsDto[];
  @ApiProperty({ type: [ServiceUseDto], description: 'At most 20' }) services!: ServiceUseDto[];
  @ApiProperty({ type: [EmployeeWorkDto] }) employees!: EmployeeWorkDto[];
  @ApiProperty({ type: RetentionDto }) retention!: RetentionDto;
}

export class PeriodValueDto {
  @ApiProperty({ example: '2026-01-31' }) period!: string;
  @ApiProperty({ example: '12500.00', description: 'All appointments except cancelled ones and no-shows' }) booked!: string;
  @ApiProperty({ example: '10000.00', description: 'Completed appointments only' }) completed!: string;
}

/** Booking values. Payments are not recorded, so this never says what was collected. */
export class RevenueReportDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: [PeriodValueDto] }) periods!: PeriodValueDto[];
  @ApiProperty({ type: PeriodValueDto, description: 'The same for the whole range' }) total!: PeriodValueDto;
}
