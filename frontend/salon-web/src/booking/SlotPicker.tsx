import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { Field, FieldGroup } from '../components/ui';
import { QueryState } from '../manage/QueryState';
import type { Availability } from './api';
import { formatDate, timeOf } from './format';

interface Props {
  /** Everything that changes which times are free, apart from the date. */
  queryKey: unknown[];
  load: (date: string) => Promise<Availability>;
  min: string;
  max?: string;
  date: string;
  onDate: (date: string) => void;
  value: string;
  onChange: (startsAt: string) => void;
}

/** Chooses a date, then one of the free times on it. */
export function SlotPicker({ queryKey, load, min, max, date, onDate, value, onChange }: Props) {
  const name = useId();
  const inRange = date >= min && (!max || date <= max);
  const slots = useQuery({
    queryKey: ['slots', ...queryKey, date],
    queryFn: () => load(date),
    enabled: inRange,
    // Someone else may have booked since, so never show an old list.
    gcTime: 0,
  });

  return (
    <div className="space-y-5">
      <Field
        label="Date"
        type="date"
        min={min}
        max={max}
        value={date}
        error={inRange ? undefined : 'Choose a date that can be booked'}
        onChange={(event) => onDate(event.target.value)}
      />
      {inRange && (
        <QueryState query={slots}>
          {({ slots: times }) =>
            times.length === 0 ? (
              <p role="status">No free times on {formatDate(date)}. Try another date.</p>
            ) : (
              <FieldGroup legend="Time">
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {times.map((slot) => (
                    <label
                      key={slot}
                      className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-slate-500 bg-white text-slate-900 tabular-nums has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-slate-900"
                    >
                      <input type="radio" name={name} className="sr-only" checked={value === slot} onChange={() => onChange(slot)} />
                      {timeOf(slot)}
                    </label>
                  ))}
                </div>
              </FieldGroup>
            )
          }
        </QueryState>
      )}
    </div>
  );
}
