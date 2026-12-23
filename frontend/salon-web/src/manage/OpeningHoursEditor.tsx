import { Button, FieldGroup } from '../components/ui';
import type { OpeningPeriod } from './api';
import { WEEKDAYS } from './format';

interface Props {
  value: OpeningPeriod[];
  onChange: (value: OpeningPeriod[]) => void;
  error?: string;
}

const inputClass =
  'min-h-11 rounded-md border border-slate-500 bg-white px-2 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';

export function OpeningHoursEditor({ value, onChange, error }: Props) {
  const change = (target: OpeningPeriod, patch: Partial<OpeningPeriod>) =>
    onChange(value.map((period) => (period === target ? { ...period, ...patch } : period)));
  const monday = value.filter((p) => p.weekday === 1);

  return (
    <FieldGroup legend="Opening hours" hint="For midnight at the end of the day, enter 00:00 as the closing time." error={error}>
      <div className="mt-2 divide-y divide-slate-300 border-y border-slate-300">
        {WEEKDAYS.map((day, index) => {
          const weekday = index + 1;
          const periods = value.filter((p) => p.weekday === weekday);
          return (
            <div key={day} role="group" aria-label={day} className="py-3 sm:flex sm:gap-4">
              <p className="w-28 shrink-0 font-medium text-slate-900 sm:pt-2">{day}</p>
              <div className="space-y-2">
                {periods.length === 0 && <p className="sm:pt-2">Closed</p>}
                {periods.map((period, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input
                      type="time"
                      aria-label={`${day} opens${i ? ` (${i + 1})` : ''}`}
                      value={period.opens}
                      onChange={(e) => change(period, { opens: e.target.value })}
                      className={inputClass}
                    />
                    <span>to</span>
                    <input
                      type="time"
                      aria-label={`${day} closes${i ? ` (${i + 1})` : ''}`}
                      // Time inputs cannot show 24:00, which is how the API writes the end of the day.
                      value={period.closes === '24:00' ? '00:00' : period.closes}
                      onChange={(e) => change(period, { closes: e.target.value === '00:00' ? '24:00' : e.target.value })}
                      className={inputClass}
                    />
                    <Button
                      secondary
                      aria-label={`Remove ${day} ${period.opens} to ${period.closes}`}
                      onClick={() => onChange(value.filter((p) => p !== period))}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                {periods.length < 4 && (
                  <Button
                    secondary
                    aria-label={`Add hours on ${day}`}
                    onClick={() =>
                      onChange([...value, { weekday, opens: periods.at(-1)?.closes.replace('24:00', '') ?? '09:00', closes: periods.length ? '' : '18:00' }])
                    }
                  >
                    {periods.length ? 'Add another period' : 'Add hours'}
                  </Button>
                )}
                {weekday === 1 && monday.length > 0 && (
                  <Button
                    secondary
                    className="sm:ml-2"
                    onClick={() => onChange(WEEKDAYS.flatMap((_, i) => monday.map((p) => ({ ...p, weekday: i + 1 }))))}
                  >
                    Copy to every day
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </FieldGroup>
  );
}
