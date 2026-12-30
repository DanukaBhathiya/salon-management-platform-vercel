import { Button } from '../components/ui';
import type { Branch, WorkingPeriod } from './api';
import { WEEKDAYS } from './format';
import { TimeInput } from './TimeInput';

interface Props {
  branches: Branch[];
  value: WorkingPeriod[];
  onChange: (value: WorkingPeriod[]) => void;
}

export function WorkingHoursEditor({ branches, value, onChange }: Props) {
  const change = (target: WorkingPeriod, patch: Partial<WorkingPeriod>) =>
    onChange(value.map((period) => (period === target ? { ...period, ...patch } : period)));
  const monday = value.filter((p) => p.weekday === 1);

  return (
    <div className="divide-y divide-slate-300 border-y border-slate-300">
      {WEEKDAYS.map((day, index) => {
        const weekday = index + 1;
        const periods = value.filter((p) => p.weekday === weekday);
        return (
          <div key={day} role="group" aria-label={day} className="space-y-3 py-4">
            <p className="font-medium text-slate-900">{day}</p>
            {periods.length === 0 && <p>Not working</p>}
            {periods.map((period, i) => {
              const suffix = i ? ` (${i + 1})` : '';
              return (
                <div key={i} className="space-y-2 rounded-md border border-slate-300 bg-white p-3">
                  {branches.length > 1 && (
                    <select
                      aria-label={`${day} branch${suffix}`}
                      value={period.branchId}
                      onChange={(e) => change(period, { branchId: e.target.value })}
                      className="block min-h-11 w-full max-w-xs rounded-md border border-slate-500 bg-white px-2 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                    >
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <TimeInput label={`${day} starts${suffix}`} value={period.starts} onChange={(starts) => change(period, { starts })} />
                    <span>to</span>
                    <TimeInput end label={`${day} ends${suffix}`} value={period.ends} onChange={(ends) => change(period, { ends })} />
                    <Button secondary aria-label={`Remove ${day} hours${suffix}`} onClick={() => onChange(value.filter((p) => p !== period))}>
                      Remove
                    </Button>
                  </div>
                  {period.breaks.map((pause, j) => {
                    const setBreak = (patch: Partial<typeof pause>) =>
                      change(period, { breaks: period.breaks.map((b) => (b === pause ? { ...b, ...patch } : b)) });
                    const name = `${day} break${j ? ` ${j + 1}` : ''}`;
                    return (
                      <div key={j} className="flex flex-wrap items-center gap-2">
                        <span className="w-full sm:w-12">Break</span>
                        <TimeInput label={`${name} starts${suffix}`} value={pause.starts} onChange={(starts) => setBreak({ starts })} />
                        <span>to</span>
                        <TimeInput end label={`${name} ends${suffix}`} value={pause.ends} onChange={(ends) => setBreak({ ends })} />
                        <Button
                          secondary
                          aria-label={`Remove ${name}${suffix}`}
                          onClick={() => change(period, { breaks: period.breaks.filter((b) => b !== pause) })}
                        >
                          Remove
                        </Button>
                      </div>
                    );
                  })}
                  {period.breaks.length < 6 && (
                    <Button
                      secondary
                      aria-label={`Add a break on ${day}${suffix}`}
                      onClick={() => change(period, { breaks: [...period.breaks, { starts: '', ends: '' }] })}
                    >
                      Add a break
                    </Button>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-3">
              {periods.length < 4 && (
                <Button
                  secondary
                  aria-label={`Add hours on ${day}`}
                  onClick={() => {
                    const last = periods.at(-1);
                    onChange([
                      ...value,
                      {
                        branchId: last?.branchId ?? branches[0]!.id,
                        weekday,
                        starts: last ? last.ends.replace('24:00', '') : '09:00',
                        ends: last ? '' : '17:00',
                        breaks: [],
                      },
                    ]);
                  }}
                >
                  {periods.length ? 'Add another period' : 'Add hours'}
                </Button>
              )}
              {weekday === 1 && monday.length > 0 && (
                <Button secondary onClick={() => onChange(WEEKDAYS.flatMap((_, i) => monday.map((p) => ({ ...p, weekday: i + 1 }))))}>
                  Copy to every day
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
