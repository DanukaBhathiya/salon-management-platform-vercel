import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { invalidField } from '../common/exceptions/api.exception.js';
import { addDays, startOfDate, toLocalTime } from '../common/time/zoned-time.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertFeature } from '../subscriptions/entitlements.js';
import type { AppointmentReportDto, PeriodCountsDto, PeriodValueDto, ReportQuery, RevenueReportDto, SummaryDto } from './report.dto.js';

const MAX_DAYS = 366;
const ACTIVE = Prisma.sql`('PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS')`;
const LOST = Prisma.sql`('CANCELLED', 'NO_SHOW')`;
const money = (value: Prisma.Decimal | null) => (value ?? new Prisma.Decimal(0)).toFixed(2);

/** Every query starts from "scope", which holds the tenant and branch limits. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(tenant: TenantContext, branchId?: string): Promise<SummaryDto> {
    const { timezone, currency } = await this.settings(tenant);
    const scope = this.scope(tenant, branchId);
    const today = toLocalTime(new Date(), timezone).slice(0, 10);
    const [start, end, weekEnd] = [today, addDays(today, 1), addDays(today, 8)].map((d) => startOfDate(d, timezone)!);
    const [row] = await this.prisma.$queryRaw<
      { total: number; completed: number; remaining: number; no_shows: number; value: Prisma.Decimal | null; waiting: number; next: number }[]
    >`
      SELECT
        count(*) FILTER (WHERE a.starts_at < ${end} AND a.status <> 'CANCELLED')::int AS total,
        count(*) FILTER (WHERE a.starts_at < ${end} AND a.status = 'COMPLETED')::int AS completed,
        count(*) FILTER (WHERE a.starts_at < ${end} AND a.status IN ${ACTIVE})::int AS remaining,
        count(*) FILTER (WHERE a.starts_at < ${end} AND a.status = 'NO_SHOW')::int AS no_shows,
        sum(a.total_price) FILTER (WHERE a.starts_at < ${end} AND a.status NOT IN ${LOST}) AS value,
        count(*) FILTER (WHERE a.starts_at >= now() AND a.status = 'PENDING')::int AS waiting,
        count(*) FILTER (WHERE a.starts_at >= ${end} AND a.starts_at < ${weekEnd} AND a.status IN ${ACTIVE})::int AS next
      FROM appointments a
      WHERE ${scope} AND a.starts_at >= ${start}`;
    return {
      today,
      currency,
      todayTotal: row!.total,
      todayCompleted: row!.completed,
      todayRemaining: row!.remaining,
      todayNoShows: row!.no_shows,
      todayBookedValue: money(row!.value),
      waiting: row!.waiting,
      nextSevenDays: row!.next,
    };
  }

  async appointments(tenant: TenantContext, query: ReportQuery): Promise<AppointmentReportDto> {
    const { currency, period, inRange, scope, from } = await this.prepare(tenant, query);
    const [periods, services, employees, [retention]] = await Promise.all([
      this.prisma.$queryRaw<PeriodCountsDto[]>`
        SELECT ${period} AS period,
          count(*) FILTER (WHERE a.status IN ${ACTIVE})::int AS upcoming,
          count(*) FILTER (WHERE a.status = 'COMPLETED')::int AS completed,
          count(*) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled,
          count(*) FILTER (WHERE a.status = 'NO_SHOW')::int AS "noShow"
        FROM appointments a WHERE ${inRange} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<{ name: string; booked: number }[]>`
        SELECT s.name, count(*)::int AS booked
        FROM appointments a
        JOIN appointment_items i ON i.tenant_id = a.tenant_id AND i.appointment_id = a.id
        JOIN services s ON s.tenant_id = i.tenant_id AND s.id = i.service_id
        WHERE ${inRange} AND a.status NOT IN ${LOST}
        GROUP BY s.id, s.name ORDER BY booked DESC, s.name LIMIT 20`,
      this.prisma.$queryRaw<{ name: string; completed: number; noShow: number; value: Prisma.Decimal | null }[]>`
        SELECT e.full_name AS name,
          count(*) FILTER (WHERE a.status = 'COMPLETED')::int AS completed,
          count(*) FILTER (WHERE a.status = 'NO_SHOW')::int AS "noShow",
          sum(a.total_price) FILTER (WHERE a.status = 'COMPLETED') AS value
        FROM appointments a JOIN employees e ON e.tenant_id = a.tenant_id AND e.id = a.employee_id
        WHERE ${inRange} GROUP BY e.id, e.full_name ORDER BY completed DESC, e.full_name`,
      this.prisma.$queryRaw<{ customers: number; returning: number }[]>`
        WITH served AS (SELECT DISTINCT a.customer_id FROM appointments a WHERE ${inRange} AND a.status = 'COMPLETED')
        SELECT count(*)::int AS customers,
          count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM appointments a
            WHERE ${scope} AND a.customer_id = served.customer_id AND a.status = 'COMPLETED' AND a.starts_at < ${from}
          ))::int AS returning
        FROM served`,
    ]);
    return {
      currency,
      periods,
      services,
      employees: employees.map(({ value, ...e }) => ({ ...e, completedValue: money(value) })),
      retention: retention!,
    };
  }

  async revenue(tenant: TenantContext, query: ReportQuery): Promise<RevenueReportDto> {
    const { currency, period, inRange } = await this.prepare(tenant, query);
    const rows = await this.prisma.$queryRaw<{ period: string; booked: Prisma.Decimal | null; completed: Prisma.Decimal | null }[]>`
      SELECT ${period} AS period,
        sum(a.total_price) FILTER (WHERE a.status NOT IN ${LOST}) AS booked,
        sum(a.total_price) FILTER (WHERE a.status = 'COMPLETED') AS completed
      FROM appointments a WHERE ${inRange} GROUP BY 1 ORDER BY 1`;
    const sum = (key: 'booked' | 'completed') => money(rows.reduce((total, row) => total.add(row[key] ?? 0), new Prisma.Decimal(0)));
    const periods: PeriodValueDto[] = rows.map((r) => ({ period: r.period, booked: money(r.booked), completed: money(r.completed) }));
    return { currency, periods, total: { period: query.from, booked: sum('booked'), completed: sum('completed') } };
  }

  private async prepare(tenant: TenantContext, query: ReportQuery) {
    await assertFeature(this.prisma, tenant.tenantId, 'ADVANCED_REPORTS', 'Reports are not included in your plan. The owner can change the plan.');
    const { timezone, currency } = await this.settings(tenant);
    const from = startOfDate(query.from, timezone);
    const to = startOfDate(query.to, timezone) && startOfDate(addDays(query.to, 1), timezone);
    if (!from) throw invalidField('from', 'Enter a valid date');
    if (!to || query.to < query.from) throw invalidField('to', 'Enter a date that is not before the first day');
    if (query.to >= addDays(query.from, MAX_DAYS)) throw invalidField('to', `Choose at most ${MAX_DAYS} days`);
    const scope = this.scope(tenant, query.branchId);
    return {
      currency,
      from,
      scope,
      inRange: Prisma.sql`${scope} AND a.starts_at >= ${from} AND a.starts_at < ${to}`,
      period: Prisma.sql`to_char(date_trunc(${query.groupBy}::text, a.starts_at AT TIME ZONE ${timezone}::text), 'YYYY-MM-DD')`,
    };
  }

  private scope({ tenantId, branchIds }: TenantContext, branchId?: string): Prisma.Sql {
    const parts = [Prisma.sql`a.tenant_id = ${tenantId}::uuid`];
    if (branchIds) parts.push(Prisma.sql`a.branch_id = ANY(${branchIds}::uuid[])`);
    if (branchId) parts.push(Prisma.sql`a.branch_id = ${branchId}::uuid`);
    return Prisma.join(parts, ' AND ');
  }

  private settings({ tenantId }: TenantContext) {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true, currency: true } });
  }
}
