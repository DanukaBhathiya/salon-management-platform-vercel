import { Page } from '../components/ui';
import { WEEKDAYS } from './format';
import { QueryState } from './QueryState';
import { formatLeave } from './schedule';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function MySchedulePage() {
  const { api } = useBusiness();
  const data = useBusinessQuery(['my-schedule'], async () => {
    const [schedule, branches] = await Promise.all([api.mySchedule(), api.allBranches()]);
    return { schedule, branchNames: new Map(branches.map((b) => [b.id, b.name])) };
  });
  return (
    <Page wide title="My schedule">
      <QueryState query={data}>
        {({ schedule, branchNames }) => (
          <>
            <dl className="divide-y divide-slate-300 border-y border-slate-300">
              {WEEKDAYS.map((day, index) => {
                const periods = schedule.workingHours.filter((h) => h.weekday === index + 1);
                return (
                  <div key={day} className="flex gap-4 py-3">
                    <dt className="w-28 shrink-0 font-medium text-slate-900">{day}</dt>
                    <dd className="min-w-0 space-y-2">
                      {periods.length === 0 && 'Not working'}
                      {periods.map((p) => (
                        <div key={p.starts}>
                          <p className="text-slate-900 tabular-nums">
                            {p.starts}–{p.ends}
                          </p>
                          {branchNames.size > 1 && <p className="text-sm break-words">{branchNames.get(p.branchId)}</p>}
                          {p.breaks.length > 0 && (
                            <p className="text-sm tabular-nums">Break {p.breaks.map((b) => `${b.starts}–${b.ends}`).join(', ')}</p>
                          )}
                        </div>
                      ))}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <section aria-labelledby="my-leave">
              <h2 id="my-leave" className="font-semibold text-slate-900">
                Leave and time away
              </h2>
              {schedule.leave.length === 0 && <p>No upcoming leave.</p>}
              <ul className="space-y-2">
                {schedule.leave.map((leave) => (
                  <li key={leave.id} className="break-words">
                    {[formatLeave(leave), leave.reason].filter(Boolean).join(' · ')}
                  </li>
                ))}
              </ul>
            </section>
            <p className="text-sm">Times are in the {schedule.timezone} time zone.</p>
          </>
        )}
      </QueryState>
    </Page>
  );
}
