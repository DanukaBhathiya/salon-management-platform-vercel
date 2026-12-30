import { Checkbox, FieldGroup, Select } from '../components/ui';
import { formatDuration, formatMoney } from '../manage/format';
import type { Availability, PublicSalon } from './api';
import { SlotPicker } from './SlotPicker';

export interface Choices {
  branchId: string;
  serviceIds: string[];
  /** Empty for any available person. */
  employeeId: string;
  date: string;
  startsAt: string;
}

interface Props {
  salon: Pick<PublicSalon, 'currency'> & {
    branches: Pick<PublicSalon['branches'][number], 'id' | 'name' | 'city'>[];
    services: Pick<PublicSalon['services'][number], 'id' | 'name' | 'durationMinutes' | 'price' | 'branchIds'>[];
    staff: Pick<PublicSalon['staff'][number], 'id' | 'name' | 'branchIds' | 'serviceIds'>[];
  };
  min: string;
  max?: string;
  value: Choices;
  onChange: (value: Choices) => void;
  loadSlots: (query: URLSearchParams) => Promise<Availability>;
}

export const firstChoices = (branches: { id: string }[], date: string): Choices => ({
  branchId: branches.length === 1 ? branches[0]!.id : '',
  serviceIds: [],
  employeeId: '',
  date,
  startsAt: '',
});

/** Branch, services, person and time. Each choice limits the next ones. */
export function BookingChoices({ salon, min, max, value, onChange, loadSlots }: Props) {
  const { branchId, serviceIds, employeeId, date } = value;
  const services = salon.services.filter((s) => s.branchIds.includes(branchId));
  const chosen = services.filter((s) => serviceIds.includes(s.id));
  const canDo = (services: string[]) =>
    salon.staff.filter((p) => p.branchIds.includes(branchId) && services.every((id) => p.serviceIds.includes(id)));
  const staff = canDo(serviceIds);

  const chooseServices = (serviceIds: string[]) => {
    const stillPossible = canDo(serviceIds).some((p) => p.id === employeeId);
    onChange({ ...value, serviceIds, employeeId: stillPossible ? employeeId : '', startsAt: '' });
  };

  return (
    <div className="space-y-5">
      {salon.branches.length > 1 && (
        <Select
          label="Branch"
          value={branchId}
          onChange={(event) => onChange({ ...value, branchId: event.target.value, serviceIds: [], employeeId: '', startsAt: '' })}
        >
          <option value="">Choose a branch</option>
          {salon.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name === b.city ? b.name : `${b.name}, ${b.city}`}
            </option>
          ))}
        </Select>
      )}
      {branchId && (
        <FieldGroup legend="Services">
          {services.length === 0 && <p>This branch has no services to book.</p>}
          {services.map((s) => (
            <Checkbox
              key={s.id}
              label={`${s.name} (${formatDuration(s.durationMinutes)}, ${formatMoney(s.price, salon.currency)})`}
              checked={serviceIds.includes(s.id)}
              disabled={serviceIds.length >= 10 && !serviceIds.includes(s.id)}
              onChange={(event) => chooseServices(event.target.checked ? [...serviceIds, s.id] : serviceIds.filter((id) => id !== s.id))}
            />
          ))}
        </FieldGroup>
      )}
      {chosen.length > 0 && (
        <>
          <p className="text-slate-900">
            Total: {formatDuration(chosen.reduce((sum, s) => sum + s.durationMinutes, 0))},{' '}
            {formatMoney(String(chosen.reduce((sum, s) => sum + Number(s.price), 0)), salon.currency)}
          </p>
          <Select label="Person" value={employeeId} onChange={(event) => onChange({ ...value, employeeId: event.target.value, startsAt: '' })}>
            <option value="">Any available person</option>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <SlotPicker
            queryKey={[branchId, [...serviceIds].sort(), employeeId]}
            load={(day) =>
              loadSlots(new URLSearchParams({ branchId, serviceIds: serviceIds.join(','), date: day, ...(employeeId ? { employeeId } : {}) }))
            }
            min={min}
            max={max}
            date={date}
            onDate={(date) => onChange({ ...value, date, startsAt: '' })}
            value={value.startsAt}
            onChange={(startsAt) => onChange({ ...value, startsAt })}
          />
        </>
      )}
    </div>
  );
}
