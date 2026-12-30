import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { Button, ButtonLink, Checkbox, ConfirmButton, Field, FormError, linkClass, Page } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { type Branch, type Schedule } from './api';
import { QueryState } from './QueryState';
import { addDays, findScheduleProblem, formatLeave } from './schedule';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';
import { WorkingHoursEditor } from './WorkingHoursEditor';

export function StaffSchedulePage() {
  const id = useParams().id!;
  const { api, base } = useBusiness();
  const data = useBusinessQuery(['schedule', id], async () => {
    const [schedule, branches, employee] = await Promise.all([api.schedule(id), api.allBranches(), api.employee(id)]);
    return { schedule, branches: branches.filter((b) => employee.branchIds.includes(b.id)) };
  });
  return (
    <Page wide title="Working hours and leave">
      <QueryState query={data}>
        {({ schedule, branches }) => (
          <>
            <p>
              <Link to={`${base}/staff/${id}`} className={`${linkClass} break-words`}>
                {schedule.fullName}
              </Link>
            </p>
            {branches.length === 0 ? (
              <p>Choose a branch in the staff details before adding working hours.</p>
            ) : (
              <WorkingHours key={id} id={id} schedule={schedule} branches={branches} />
            )}
            <Leave id={id} schedule={schedule} />
            <ButtonLink secondary to={`${base}/staff`}>
              Back to staff
            </ButtonLink>
          </>
        )}
      </QueryState>
    </Page>
  );
}

function WorkingHours({ id, schedule, branches }: { id: string; schedule: Schedule; branches: Branch[] }) {
  const { api } = useBusiness();
  const [hours, setHours] = useState(schedule.workingHours);
  const [problem, setProblem] = useState<string | null>(null);
  const save = useBusinessMutation(() => api.saveSchedule(id, hours));
  return (
    <section aria-labelledby="hours" className="space-y-4">
      <h2 id="hours" className="text-lg font-semibold text-slate-900">
        Weekly working hours
      </h2>
      <p>Times are in the {schedule.timezone} time zone. For midnight at the end of the day, enter 00:00.</p>
      <WorkingHoursEditor
        branches={branches}
        value={hours}
        onChange={(value) => {
          setHours(value);
          setProblem(null);
          save.reset();
        }}
      />
      <FormError message={problem ?? save.error?.message} />
      <div className="flex items-center gap-4">
        <Button
          disabled={save.isPending}
          onClick={() => {
            const found = findScheduleProblem(hours);
            setProblem(found);
            if (!found) save.mutate();
          }}
        >
          {save.isPending ? 'Please wait…' : 'Save working hours'}
        </Button>
        <span role="status" className="text-green-800">
          {save.isSuccess && 'Saved'}
        </span>
      </div>
    </section>
  );
}

const leaveSchema = z
  .object({
    from: z.string().min(1, 'Enter the first day'),
    to: z.string().min(1, 'Enter the last day'),
    allDay: z.boolean(),
    fromTime: z.string(),
    toTime: z.string(),
    reason: z.string().trim().max(200, 'Use at most 200 characters'),
  })
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'The last day must not be before the first day' })
  .refine((v) => v.allDay || (v.fromTime && v.toTime), { path: ['toTime'], message: 'Enter both times' })
  .refine((v) => v.allDay || !v.toTime || v.from !== v.to || v.fromTime < v.toTime, {
    path: ['toTime'],
    message: 'The end must be after the start',
  });
const NO_LEAVE = { from: '', to: '', allDay: true, fromTime: '', toTime: '', reason: '' };

function Leave({ id, schedule }: { id: string; schedule: Schedule }) {
  const { api } = useBusiness();
  const add = useBusinessMutation((body: Parameters<typeof api.addLeave>[1]) => api.addLeave(id, body));
  const remove = useBusinessMutation((leaveId: string) => api.removeLeave(id, leaveId));
  const { form, formProps, formError, field, submitting } = useApiForm({
    schema: leaveSchema,
    defaultValues: NO_LEAVE,
    onSubmit: async ({ from, to, allDay, fromTime, toTime, reason }) => {
      await add.mutateAsync({
        startsAt: `${from}T${allDay ? '00:00' : fromTime}`,
        // Whole days end at the midnight after the last day.
        endsAt: allDay ? `${addDays(to, 1)}T00:00` : `${to}T${toTime}`,
        reason,
      });
      form.reset(NO_LEAVE);
    },
  });
  const allDay = useWatch({ control: form.control, name: 'allDay' });

  return (
    <section aria-labelledby="leave" className="space-y-4 border-t border-slate-300 pt-6">
      <h2 id="leave" className="text-lg font-semibold text-slate-900">
        Leave and time away
      </h2>
      {schedule.leave.length === 0 ? (
        <p>No upcoming leave.</p>
      ) : (
        <ul className="divide-y divide-slate-300">
          {schedule.leave.map((leave) => (
            <li key={leave.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-slate-900">{formatLeave(leave)}</p>
                {leave.reason && <p className="text-sm break-words">{leave.reason}</p>}
              </div>
              <ConfirmButton
                label="Remove"
                name={`Remove leave on ${formatLeave(leave)}`}
                question={`Remove leave on ${formatLeave(leave)}?`}
                confirmLabel="Yes, remove"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(leave.id)}
              />
            </li>
          ))}
        </ul>
      )}
      <FormError message={remove.error?.message} />
      <form {...formProps} aria-label="Add leave" className="space-y-4">
        <FormError message={formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First day" type="date" {...field('from')} />
          <Field label="Last day" type="date" {...field('to')} />
        </div>
        <Checkbox label="Whole days" {...form.register('allDay')} />
        {!allDay && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start time" type="time" {...field('fromTime')} />
            <Field label="End time" type="time" {...field('toTime')} />
          </div>
        )}
        <Field label="Reason (optional)" hint="Seen by this person and by those who manage staff." {...field('reason')} />
        <Button type="submit" secondary disabled={submitting}>
          {submitting ? 'Please wait…' : 'Add leave'}
        </Button>
      </form>
    </section>
  );
}
