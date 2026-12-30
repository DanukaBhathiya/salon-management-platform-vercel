import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatWhen, STATUS_NAMES, timeOf, todayIn } from '../booking/format';
import { SlotPicker } from '../booking/SlotPicker';
import { Button, Field, FormError, linkClass, Page, Select, TextArea } from '../components/ui';
import { type AppointmentAction, type AppointmentDetails, canManage, type MessageEvent, type MessageStatus } from './api';
import { formatDuration, formatMoney } from './format';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

type SimpleAction = Exclude<AppointmentAction, 'cancel' | 'reschedule'>;
const ACTION_NAMES: Record<SimpleAction, string> = {
  confirm: 'Confirm',
  'check-in': 'Customer arrived',
  start: 'Start',
  complete: 'Complete',
  'no-show': 'Did not arrive',
};

export function AppointmentPage() {
  const id = useParams().id!;
  const { api, base } = useBusiness();
  const appointment = useBusinessQuery(['appointment', id], () => api.appointment(id));
  return (
    <Page wide title="Appointment">
      <QueryState query={appointment}>
        {(data) => (
          <>
            <p>
              <Link to={`${base}/appointments?date=${data.startsAt.slice(0, 10)}`} className={linkClass}>
                All appointments that day
              </Link>
            </p>
            <Summary appointment={data} />
            {data.actions.length > 0 && <Actions key={data.status + data.startsAt} appointment={data} />}
            <StaffNote appointment={data} />
            <Messages appointment={data} />
            <History appointment={data} />
          </>
        )}
      </QueryState>
    </Page>
  );
}

function Summary({ appointment: a }: { appointment: AppointmentDetails }) {
  const { base, roles } = useBusiness();
  const rows: [string, ReactNode][] = [
    ['Status', STATUS_NAMES[a.status]],
    ['When', `${formatWhen(a.startsAt)}–${timeOf(a.endsAt)}`],
    [
      'Customer',
      canManage(roles, 'staff') ? (
        <Link to={`${base}/customers/${a.customer.id}`} className={linkClass}>
          {a.customer.name}
        </Link>
      ) : (
        a.customer.name
      ),
    ],
    ...(a.customer.phone
      ? [
          [
            'Phone',
            <a key="phone" href={`tel:${a.customer.phone}`} className={linkClass}>
              {a.customer.phone}
            </a>,
          ] as [string, ReactNode],
        ]
      : []),
    ...(a.customer.email ? [['Email', a.customer.email] as [string, ReactNode]] : []),
    ['Services', a.items.map((i) => `${i.name} (${formatDuration(i.durationMinutes)})`).join(', ')],
    ['With', `${a.employee.name}, ${a.branch.name}`],
    ['Booking value', formatMoney(a.totalPrice, a.currency)],
    ...(a.customerNote ? [['Note from the customer', a.customerNote] as [string, ReactNode]] : []),
    ['Reference', `${a.reference} (${a.source === 'ONLINE' ? 'booked online' : 'added by staff'})`],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="break-words whitespace-pre-line text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Actions({ appointment }: { appointment: AppointmentDetails }) {
  const { api } = useBusiness();
  const { id, actions } = appointment;
  const [open, setOpen] = useState<'cancel' | 'reschedule' | null>(null);
  const act = useBusinessMutation((action: SimpleAction) => api.act(id, action));
  const simple = actions.filter((a): a is SimpleAction => a in ACTION_NAMES);
  return (
    <section aria-label="Actions" className="space-y-4">
      <FormError message={act.error?.message} />
      {!open && (
        <div className="flex flex-wrap gap-3">
          {simple.map((action, index) => (
            <Button key={action} secondary={index > 0} disabled={act.isPending} onClick={() => act.mutate(action)}>
              {ACTION_NAMES[action]}
            </Button>
          ))}
          {actions.includes('reschedule') && (
            <Button secondary onClick={() => setOpen('reschedule')}>
              Change the time
            </Button>
          )}
          {actions.includes('cancel') && (
            <Button secondary onClick={() => setOpen('cancel')}>
              Cancel appointment
            </Button>
          )}
        </div>
      )}
      {open === 'cancel' && <Cancel id={id} onClose={() => setOpen(null)} />}
      {open === 'reschedule' && <Reschedule appointment={appointment} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Cancel({ id, onClose }: { id: string; onClose: () => void }) {
  const { api } = useBusiness();
  const [reason, setReason] = useState('');
  const cancel = useBusinessMutation(() => api.act(id, 'cancel', { reason }));
  return (
    <div className="space-y-4 rounded-md border border-slate-500 p-4">
      <Field label="Reason (optional)" hint="Kept in the history. Not shown to the customer." maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      <FormError message={cancel.error?.message} />
      <div className="flex flex-wrap gap-3">
        <Button disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          Yes, cancel it
        </Button>
        <Button secondary onClick={onClose}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

function Reschedule({ appointment, onClose }: { appointment: AppointmentDetails; onClose: () => void }) {
  const { api } = useBusiness();
  const client = useQueryClient();
  const today = todayIn(appointment.timezone);
  const current = appointment.startsAt.slice(0, 10);
  const [date, setDate] = useState(current < today ? today : current);
  const [employeeId, setEmployeeId] = useState(appointment.employee.id);
  const [startsAt, setStartsAt] = useState('');
  const staff = useBusinessQuery(['employees', 'all'], api.allEmployees);
  const move = useBusinessMutation(() => api.reschedule(appointment.id, { startsAt, employeeId: employeeId || null }));
  return (
    <div className="space-y-5 rounded-md border border-slate-500 p-4">
      <Select
        label="Person"
        value={employeeId}
        onChange={(event) => {
          setEmployeeId(event.target.value);
          setStartsAt('');
        }}
      >
        <option value={appointment.employee.id}>{appointment.employee.name}</option>
        {staff.data
          ?.filter((p) => p.id !== appointment.employee.id && p.status === 'ACTIVE' && p.branchIds.includes(appointment.branch.id))
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        <option value="">Any available person</option>
      </Select>
      <SlotPicker
        queryKey={['appointment', appointment.id, employeeId]}
        load={(day) => api.rescheduleSlots(appointment.id, day, employeeId)}
        min={today}
        date={date}
        onDate={(next) => {
          setDate(next);
          setStartsAt('');
        }}
        value={startsAt}
        onChange={setStartsAt}
      />
      <FormError message={move.error?.message} />
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!startsAt || move.isPending}
          onClick={() =>
            move.mutate(undefined, {
              onError: () => {
                setStartsAt('');
                void client.invalidateQueries({ queryKey: ['slots'] });
              },
            })
          }
        >
          Move appointment
        </Button>
        <Button secondary onClick={onClose}>
          Keep the current time
        </Button>
      </div>
    </div>
  );
}

function StaffNote({ appointment }: { appointment: AppointmentDetails }) {
  const { api } = useBusiness();
  const [note, setNote] = useState(appointment.staffNote ?? '');
  const save = useBusinessMutation(() => api.saveStaffNote(appointment.id, note));
  return (
    <section aria-label="Staff note" className="space-y-3">
      <TextArea label="Staff note" hint="Only your team can see this." rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      <FormError message={save.error?.message} />
      <Button secondary disabled={save.isPending || note.trim() === (appointment.staffNote ?? '')} onClick={() => save.mutate()}>
        Save note
      </Button>
    </section>
  );
}

const MESSAGE_NAMES: Record<MessageEvent, string> = {
  BOOKED: 'Booking received',
  CONFIRMED: 'Confirmation',
  RESCHEDULED: 'New time',
  CANCELLED: 'Cancellation',
  REMINDER: 'Reminder',
};
const MESSAGE_STATUS: Record<MessageStatus, (at: string) => string> = {
  PENDING: (at) => `Planned for ${at}`,
  SENT: (at) => `Sent ${at}`,
  SKIPPED: () => 'Not sent, because it no longer applied',
  FAILED: () => 'Could not be sent. Contact the customer yourself.',
};

function Messages({ appointment }: { appointment: AppointmentDetails }) {
  if (appointment.messages.length === 0) return null;
  return (
    <section aria-labelledby="messages">
      <h2 id="messages" className="font-semibold text-slate-900">
        Emails to the customer
      </h2>
      <ul className="mt-2 divide-y divide-slate-300">
        {appointment.messages.map(({ event, status, at }, index) => (
          <li key={index} className="py-2">
            <p className="text-slate-900">{MESSAGE_NAMES[event]}</p>
            <p className={`text-sm ${status === 'FAILED' ? 'text-red-700' : ''}`}>{MESSAGE_STATUS[status](formatWhen(at))}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function History({ appointment }: { appointment: AppointmentDetails }) {
  return (
    <section aria-labelledby="history">
      <h2 id="history" className="font-semibold text-slate-900">
        History
      </h2>
      <ol className="mt-2 divide-y divide-slate-300">
        {appointment.history.map((h, index) => (
          <li key={index} className="py-2">
            <p className="text-slate-900">
              {h.previousStartsAt ? `Moved from ${formatWhen(h.previousStartsAt)}` : h.fromStatus ? STATUS_NAMES[h.toStatus] : 'Booked'}
            </p>
            <p className="text-sm break-words">
              {formatWhen(h.at)} by {h.actorName ?? 'the customer'}
              {h.actor === 'CUSTOMER' && h.actorName && ' (customer)'}
              {h.reason && `. Reason: ${h.reason}`}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
