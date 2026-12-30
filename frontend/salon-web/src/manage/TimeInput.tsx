interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Time inputs cannot show 24:00, which is how the API writes the end of the day. */
  end?: boolean;
}

export function TimeInput({ label, value, onChange, end }: Props) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value === '24:00' ? '00:00' : value}
      onChange={(e) => onChange(end && e.target.value === '00:00' ? '24:00' : e.target.value)}
      className="min-h-11 rounded-md border border-slate-500 bg-white px-2 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
    />
  );
}
