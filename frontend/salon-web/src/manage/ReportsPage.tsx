import { type ReactNode, useState } from 'react';
import { formatDate, todayIn } from '../booking/format';
import { Facts, Field, FormError, Page, Select } from '../components/ui';
import { formatMoney } from './format';
import { QueryState } from './QueryState';
import { addDays } from './schedule';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function ReportsPage() {
  const { api } = useBusiness();
  const setup = useBusinessQuery(['reports-setup'], () => Promise.all([api.tenant(), api.allBranches()]));
  return (
    <Page wide title="Reports">
      <QueryState query={setup}>{([{ timezone }, branches]) => <Reports today={todayIn(timezone)} branches={branches} />}</QueryState>
    </Page>
  );
}

const MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const periodName = (period: string, groupBy: string) =>
  groupBy === 'month' ? MONTH.format(new Date(period)) : `${groupBy === 'week' ? 'Week of ' : ''}${formatDate(period).replace(/^\w+, /, '')}`;

function Reports({ today, branches }: { today: string; branches: { id: string; name: string }[] }) {
  const [choice, setChoice] = useState({ from: addDays(today, -29), to: today, groupBy: 'day', branchId: '' });
  const set = (key: keyof typeof choice) => (event: { target: { value: string } }) => setChoice({ ...choice, [key]: event.target.value });
  const { from, to } = choice;
  const problem =
    !from || !to ? 'Choose both days.' : to < from ? 'The last day must not be before the first day.' : to >= addDays(from, 366) ? 'Choose at most 366 days.' : null;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First day" type="date" required value={choice.from} onChange={set('from')} />
        <Field label="Last day" type="date" required value={choice.to} onChange={set('to')} />
        <Select label="Group by" value={choice.groupBy} onChange={set('groupBy')}>
          <option value="day">Day</option>
          <option value="week">Week</option>
          <option value="month">Month</option>
        </Select>
        {branches.length > 1 && (
          <Select label="Branch" value={choice.branchId} onChange={set('branchId')}>
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {problem ? <FormError message={problem} /> : <Report choice={choice} />}
    </>
  );
}

function Report({ choice }: { choice: { groupBy: string } & Record<string, string> }) {
  const { api } = useBusiness();
  const query = new URLSearchParams(Object.entries(choice).filter(([, value]) => value));
  const report = useBusinessQuery(['reports', query.toString()], () => Promise.all([api.appointmentReport(query), api.revenueReport(query)]));
  return (
      <QueryState query={report}>
        {([appointments, revenue]) => {
          const money = (amount: string) => formatMoney(amount, revenue.currency);
          const { customers, returning } = appointments.retention;
          const values = new Map(revenue.periods.map((p) => [p.period, p]));
          if (appointments.periods.length === 0) return <p>No appointments in this period.</p>;
          return (
            <>
              <Facts
                rows={[
                  ['Booked value', money(revenue.total.booked)],
                  ['Value of completed work', money(revenue.total.completed)],
                  ['Customers served', customers],
                  ['Came back', customers ? `${returning} (${Math.round((returning / customers) * 100)}%)` : '–'],
                ]}
              />
              <p className="text-sm">
                These are the prices of appointments, not money received. Payments are not recorded here. Booked value leaves out cancelled
                appointments and customers who did not arrive.
              </p>
              <Table
                title="Appointments"
                head={['Period', 'Upcoming', 'Completed', 'Cancelled', 'Did not arrive', 'Booked value']}
                rows={appointments.periods.map((p) => [
                  periodName(p.period, choice.groupBy),
                  p.upcoming,
                  p.completed,
                  p.cancelled,
                  p.noShow,
                  money(values.get(p.period)?.booked ?? '0'),
                ])}
              />
              <Table title="Popular services" head={['Service', 'Times booked']} rows={appointments.services.map((s) => [s.name, s.booked])} />
              <Table
                title="Staff"
                head={['Person', 'Completed', 'Did not arrive', 'Value of completed work']}
                rows={appointments.employees.map((e) => [e.name, e.completed, e.noShow, money(e.completedValue)])}
              />
            </>
          );
        }}
      </QueryState>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return null;
  return (
    // Wide tables scroll by themselves, so the page never does. It must be focusable for the keyboard.
    <div role="region" aria-label={title} tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-slate-900">
      <table className="w-full text-left text-sm">
        <caption className="pb-2 text-left text-base font-semibold text-slate-900">{title}</caption>
        <thead>
          <tr className="border-b border-slate-500 text-slate-900">
            {head.map((name, index) => (
              <th key={name} scope="col" className={`py-2 font-medium ${index ? 'pl-4 text-right' : ''}`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {rows.map((cells, row) => (
            <tr key={row}>
              {cells.map((cell, index) =>
                index ? (
                  <td key={index} className="py-2 pl-4 text-right whitespace-nowrap tabular-nums">
                    {cell}
                  </td>
                ) : (
                  <th key={index} scope="row" className="min-w-32 py-2 font-normal text-slate-900">
                    {cell}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
