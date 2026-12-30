import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BookingChoices, firstChoices } from '../booking/BookingChoices';
import { formatWhen, todayIn } from '../booking/format';
import { Button, Checkbox, Field, FormError, Page, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { ApiError } from '../lib/api';
import type { Branch, Employee, Service, Tenant } from './api';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter the name').max(120, 'Use at most 120 characters'),
  phone: z.string().trim(),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  staffNote: z.string().max(1000, 'Use at most 1000 characters'),
  sendReminder: z.boolean(),
});

export function NewAppointmentPage() {
  const { api } = useBusiness();
  const data = useBusinessQuery(['new-appointment'], () =>
    Promise.all([api.tenant(), api.allBranches(), api.allServices(), api.allEmployees()]),
  );
  return (
    <Page title="Add an appointment">
      <QueryState query={data}>
        {([tenant, branches, services, staff]) => <NewAppointment {...{ tenant, branches, services, staff }} />}
      </QueryState>
    </Page>
  );
}

function NewAppointment({ tenant, branches, services, staff }: {
  tenant: Tenant;
  branches: Branch[];
  services: Service[];
  staff: Employee[];
}) {
  const { api, base } = useBusiness();
  const navigate = useNavigate();
  const client = useQueryClient();
  const active = <T extends { status: string }>(rows: T[]) => rows.filter((r) => r.status === 'ACTIVE');
  const today = todayIn(tenant.timezone);
  const [choices, setChoices] = useState(() => firstChoices(active(branches), today));
  const [requestId] = useState(() => crypto.randomUUID());
  const { form, formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { fullName: '', phone: '', email: '', staffNote: '', sendReminder: true },
    onSubmit: async (values) => {
      const { branchId, serviceIds, employeeId, startsAt } = choices;
      try {
        const { id } = await api.createAppointment({ branchId, serviceIds, employeeId: employeeId || null, startsAt, requestId, ...values });
        await navigate(`${base}/appointments/${id}`);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'APPOINTMENT_SLOT_UNAVAILABLE') {
          setChoices({ ...choices, startsAt: '' });
          await client.invalidateQueries({ queryKey: ['slots'] });
        }
        throw error;
      }
    },
  });

  return (
    <form {...formProps} className="space-y-5">
      <BookingChoices
        salon={{
          currency: tenant.currency,
          branches: active(branches),
          services: active(services),
          staff: active(staff).map((p) => ({ ...p, name: p.fullName })),
        }}
        min={today}
        value={choices}
        onChange={setChoices}
        loadSlots={api.slots}
      />
      <Field label="Customer name" autoComplete="off" {...field('fullName')} />
      <Field label="Phone number (optional)" type="tel" autoComplete="off" {...field('phone')} />
      <Field label="Email (optional)" type="email" autoComplete="off" hint="We email the confirmation and any changes." {...field('email')} />
      <Checkbox label="Email a reminder too" {...form.register('sendReminder')} />
      <TextArea label="Staff note (optional)" hint="Only your team can see this." rows={3} {...field('staffNote')} />
      <FormError message={formError} />
      {choices.startsAt ? <p className="text-slate-900">{formatWhen(choices.startsAt)}</p> : <p>Choose a service and time first.</p>}
      <Button type="submit" disabled={submitting || !choices.startsAt}>
        Add appointment
      </Button>
    </form>
  );
}
