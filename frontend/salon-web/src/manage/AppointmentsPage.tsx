import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { formatDate, STATUS_NAMES, timeOf, todayIn } from '../booking/format';
import { Button, ButtonLink, Field, linkClass, Page, Select } from '../components/ui';
import { canManage } from './api';
import { Pager, QueryState } from './QueryState';
import { addDays } from './schedule';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function AppointmentsPage() {
  const { api, roles } = useBusiness();
  const manages = canManage(roles, 'staff');
  const tenant = useBusinessQuery(['tenant'], api.tenant);
  return (
    <Page wide title="Appointments">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {manages && <ButtonLink to="new">Add an appointment</ButtonLink>}
        {canManage(roles, 'business') && (
          <Link to="settings" className={linkClass}>
            Booking settings
          </Link>
        )}
      </div>
      <QueryState query={tenant}>{({ timezone }) => <Day today={todayIn(timezone)} manages={manages} />}</QueryState>
    </Page>
  );
}

function Day({ today, manages }: { today: string; manages: boolean }) {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const show = (day: string) => setParams({ date: day });
  const [filter, setFilter] = useState({ branchId: '', employeeId: '' });

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Button secondary onClick={() => show(addDays(date, -1))}>
          Previous day
        </Button>
        <Button secondary disabled={date === today} onClick={() => show(today)}>
          Today
        </Button>
        <Button secondary onClick={() => show(addDays(date, 1))}>
          Next day
        </Button>
        <Field label="Date" type="date" value={date} onChange={(event) => event.target.value && show(event.target.value)} />
      </div>
      {manages && <Filters value={filter} onChange={setFilter} />}
      <h2 className="font-semibold text-slate-900">{formatDate(date)}</h2>
      <DayList key={`${date} ${filter.branchId} ${filter.employeeId}`} date={date} {...filter} />
    </>
  );
}

interface Filter {
  branchId: string;
  employeeId: string;
}

function Filters({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  const { api } = useBusiness();
  const branches = useBusinessQuery(['branches', 'all'], api.allBranches);
  const staff = useBusinessQuery(['employees', 'all'], api.allEmployees);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(branches.data?.length ?? 0) > 1 && (
        <Select label="Branch" value={value.branchId} onChange={(event) => onChange({ ...value, branchId: event.target.value })}>
          <option value="">All branches</option>
          {branches.data?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      )}
      {(staff.data?.length ?? 0) > 1 && (
        <Select label="Person" value={value.employeeId} onChange={(event) => onChange({ ...value, employeeId: event.target.value })}>
          <option value="">Everyone</option>
          {staff.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}

function DayList({ date, branchId, employeeId }: Filter & { date: string }) {
  const { api, base } = useBusiness();
  const [page, setPage] = useState(1);
  const appointments = useBusinessQuery(['appointments', date, branchId, employeeId, page], () =>
    api.appointments({ from: date, to: date, branchId, employeeId, page }),
  );
  return (
    <QueryState query={appointments}>
      {(data) => (
        <>
          {data.items.length === 0 && <p>No appointments on this day.</p>}
          <ul className="divide-y divide-slate-300">
            {data.items.map((a) => (
              <li key={a.id} className={`flex gap-4 py-3 ${a.status === 'CANCELLED' || a.status === 'NO_SHOW' ? 'text-slate-500' : ''}`}>
                <p className="w-24 shrink-0 text-slate-900 tabular-nums">
                  {timeOf(a.startsAt)}–{timeOf(a.endsAt)}
                </p>
                <div className="min-w-0">
                  <Link to={`${base}/appointments/${a.id}`} className={`${linkClass} break-words`}>
                    {a.customer.name}
                  </Link>
                  <p className="break-words">{a.items.map((i) => i.name).join(', ')}</p>
                  <p className="text-sm break-words">
                    {a.employee.name} · {a.branch.name} · {STATUS_NAMES[a.status]}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <Pager {...data} onPage={setPage} />
        </>
      )}
    </QueryState>
  );
}
