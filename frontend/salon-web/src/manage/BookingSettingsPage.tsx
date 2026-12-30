import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Button, Checkbox, Field, FormError, Page, Select } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import type { BookingSettings } from './api';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

const hours = z.number('Enter a number of hours').min(0, 'Enter 0 or more').max(720, 'Use at most 720 hours (30 days)');
const schema = z.object({
  slotMinutes: z.number(),
  minNoticeHours: hours,
  maxAdvanceDays: z.number('Enter a number of days').int('Enter whole days').min(1, 'Use at least 1 day').max(365, 'Use at most 365 days'),
  changeNoticeHours: hours,
  autoConfirm: z.boolean(),
  reminderHours: z.number('Enter a number of hours').int('Enter whole hours').min(0, 'Enter 0 or more').max(168, 'Use at most 168 hours (7 days)'),
});

export function BookingSettingsPage() {
  const { api } = useBusiness();
  const settings = useBusinessQuery(['booking-settings'], api.bookingSettings);
  return (
    <Page title="Booking settings">
      <p>The time rules are for customers who book online. Your team can book at any free time.</p>
      <QueryState query={settings}>{(data) => <SettingsForm settings={data} />}</QueryState>
    </Page>
  );
}

function SettingsForm({ settings }: { settings: BookingSettings }) {
  const { api, base } = useBusiness();
  const navigate = useNavigate();
  const { form, formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: {
      slotMinutes: settings.slotMinutes,
      minNoticeHours: settings.minNoticeMinutes / 60,
      maxAdvanceDays: settings.maxAdvanceDays,
      changeNoticeHours: settings.changeNoticeMinutes / 60,
      autoConfirm: settings.autoConfirm,
      reminderHours: settings.reminderHours,
    },
    onSubmit: async ({ minNoticeHours, changeNoticeHours, ...rest }) => {
      await api.saveBookingSettings({
        ...rest,
        minNoticeMinutes: Math.round(minNoticeHours * 60),
        changeNoticeMinutes: Math.round(changeNoticeHours * 60),
      });
      await navigate(`${base}/appointments`);
    },
  });
  const number = { type: 'number', step: 'any', min: 0 } as const;
  return (
    <form {...formProps} className="space-y-5">
      <Select label="Offer a start time every" {...field('slotMinutes', { valueAsNumber: true })}>
        {[5, 10, 15, 20, 30, 60, 120].map((minutes) => (
          <option key={minutes} value={minutes}>
            {minutes} minutes
          </option>
        ))}
      </Select>
      <Field label="Shortest notice for a booking (hours)" {...number} {...field('minNoticeHours', { valueAsNumber: true })} />
      <Field label="How far ahead customers can book (days)" {...number} {...field('maxAdvanceDays', { valueAsNumber: true })} />
      <Field
        label="Shortest notice to cancel or move (hours)"
        hint="After this, customers must contact you."
        {...number}
        {...field('changeNoticeHours', { valueAsNumber: true })}
      />
      <Field
        label="Email a reminder before the appointment (hours)"
        hint="For new bookings, including those your team adds. Enter 0 for no reminders. Your plan must include them."
        {...number}
        {...field('reminderHours', { valueAsNumber: true })}
      />
      <Checkbox label="Confirm online bookings automatically" {...form.register('autoConfirm')} />
      <FormError message={formError} />
      <Button type="submit" disabled={submitting}>
        Save
      </Button>
    </form>
  );
}
