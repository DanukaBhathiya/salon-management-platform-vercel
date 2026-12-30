import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { linkedToVisibleBranch } from '../access/branch-scope.js';
import { AuditService } from '../audit/audit.service.js';
import { toMinutes, toTime } from '../branches/opening-hours.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import { toInstant, toLocalTime } from '../common/time/zoned-time.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { CreateLeaveDto, SaveScheduleDto, ScheduleDto } from './employee.dto.js';
import { employeeNotFound, findEditableEmployee } from './employees.service.js';
import { findWorkingHoursProblem } from './working-hours.js';

/** Safety limit that lets a schedule be returned in one response. */
const MAX_LEAVES = 100;
const MAX_LEAVE_MS = 366 * 86_400_000;

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  get(tenant: TenantContext, employeeId: string): Promise<ScheduleDto> {
    return this.load(this.prisma, { id: employeeId, tenantId: tenant.tenantId, ...linkedToVisibleBranch(tenant) });
  }

  /** The signed-in person's own schedule. */
  getOwn({ tenantId, membershipId }: TenantContext): Promise<ScheduleDto> {
    return this.load(this.prisma, { tenantId, membershipId });
  }

  save(tenant: TenantContext, actorUserId: string, employeeId: string, { workingHours }: SaveScheduleDto): Promise<ScheduleDto> {
    const problem = findWorkingHoursProblem(workingHours);
    if (problem) throw invalidField('workingHours', problem);
    const { tenantId } = tenant;
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      const { branches } = await findEditableEmployee(tx, tenant, employeeId);
      if (workingHours.some((h) => !branches.some((b) => b.branchId === h.branchId))) {
        throw invalidField('workingHours', 'Choose a branch this person is assigned to');
      }
      const rows = workingHours.map((hours) => ({ ...hours, id: randomUUID() }));
      await tx.employeeWorkingHours.deleteMany({ where: { tenantId, employeeId } });
      await tx.employeeWorkingHours.createMany({
        data: rows.map(({ id, branchId, weekday, starts, ends }) => ({
          id,
          tenantId,
          employeeId,
          branchId,
          weekday,
          startsAt: toMinutes(starts),
          endsAt: toMinutes(ends),
        })),
      });
      await tx.employeeBreak.createMany({
        data: rows.flatMap(({ id, breaks }) =>
          breaks.map((b) => ({ tenantId, workingHoursId: id, startsAt: toMinutes(b.starts), endsAt: toMinutes(b.ends) })),
        ),
      });
      await this.record(tx, 'employee.schedule_updated', tenantId, actorUserId, employeeId);
      return this.load(tx, { id: employeeId, tenantId });
    });
  }

  addLeave(tenant: TenantContext, actorUserId: string, employeeId: string, dto: CreateLeaveDto): Promise<ScheduleDto> {
    const { tenantId } = tenant;
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      await findEditableEmployee(tx, tenant, employeeId);
      const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } });
      const startsAt = toInstant(dto.startsAt, timezone);
      const endsAt = toInstant(dto.endsAt, timezone);
      if (!startsAt) throw invalidField('startsAt', 'Enter a valid date and time');
      if (!endsAt) throw invalidField('endsAt', 'Enter a valid date and time');
      if (endsAt <= startsAt) throw invalidField('endsAt', 'The end must be after the start');
      if (endsAt <= new Date()) throw invalidField('endsAt', 'The end must be in the future');
      if (endsAt.getTime() - startsAt.getTime() > MAX_LEAVE_MS) throw invalidField('endsAt', 'Use at most one year');

      const upcoming = await tx.employeeLeave.findMany({
        where: { tenantId, employeeId, endsAt: { gt: new Date() } },
        select: { startsAt: true, endsAt: true },
      });
      if (upcoming.some((l) => l.startsAt < endsAt && l.endsAt > startsAt)) {
        throw new ApiException(HttpStatus.CONFLICT, 'LEAVE_OVERLAP', 'This overlaps leave that is already recorded.');
      }
      if (upcoming.length >= MAX_LEAVES) {
        throw new ApiException(HttpStatus.CONFLICT, 'TOO_MANY_LEAVES', `You can record up to ${MAX_LEAVES} upcoming periods.`);
      }
      await tx.employeeLeave.create({ data: { tenantId, employeeId, startsAt, endsAt, reason: dto.reason } });
      // Without the reason, which may be sensitive.
      await this.record(tx, 'employee.leave_added', tenantId, actorUserId, employeeId);
      return this.load(tx, { id: employeeId, tenantId });
    });
  }

  removeLeave(tenant: TenantContext, actorUserId: string, employeeId: string, leaveId: string): Promise<ScheduleDto> {
    const { tenantId } = tenant;
    return this.prisma.$transaction(async (tx) => {
      await findEditableEmployee(tx, tenant, employeeId);
      const { count } = await tx.employeeLeave.deleteMany({ where: { id: leaveId, tenantId, employeeId } });
      if (count === 0) throw new ApiException(HttpStatus.NOT_FOUND, 'LEAVE_NOT_FOUND', 'The leave was not found.');
      await this.record(tx, 'employee.leave_removed', tenantId, actorUserId, employeeId);
      return this.load(tx, { id: employeeId, tenantId });
    });
  }

  private async load(
    db: Prisma.TransactionClient,
    where: Prisma.EmployeeWhereInput & { tenantId: string },
  ): Promise<ScheduleDto> {
    const employee = await db.employee.findFirst({
      where: { ...where, status: { not: 'ARCHIVED' } },
      include: {
        tenant: { select: { timezone: true } },
        branches: { include: { workingHours: { include: { breaks: { orderBy: { startsAt: 'asc' } } } } } },
        leaves: { where: { endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } },
      },
    });
    if (!employee) throw employeeNotFound();
    const { timezone } = employee.tenant;
    return {
      fullName: employee.fullName,
      timezone,
      workingHours: employee.branches
        .flatMap((b) => b.workingHours)
        .sort((a, b) => a.weekday - b.weekday || a.startsAt - b.startsAt)
        .map((h) => ({
          branchId: h.branchId,
          weekday: h.weekday,
          starts: toTime(h.startsAt),
          ends: toTime(h.endsAt),
          breaks: h.breaks.map((b) => ({ starts: toTime(b.startsAt), ends: toTime(b.endsAt) })),
        })),
      leave: employee.leaves.map((l) => ({
        id: l.id,
        startsAt: toLocalTime(l.startsAt, timezone),
        endsAt: toLocalTime(l.endsAt, timezone),
        reason: l.reason,
      })),
    };
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, targetId: string) {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'employee', targetId });
  }
}
