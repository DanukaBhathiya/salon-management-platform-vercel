import { z } from 'zod';
import { Button, Field, FormError, Page, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { QueryState } from '../manage/QueryState';
import { adminApi, type Settings } from './api';
import { useAdminMutation, useAdminQuery } from './useAdmin';

const schema = z.object({
  graceDays: z.number('Enter a whole number of days').int('Enter a whole number of days').min(0, 'Enter 0 or more').max(90, 'Use at most 90 days'),
  paymentInstructions: z.string().trim().max(1000, 'Use at most 1000 characters'),
});

export function SettingsPage() {
  const settings = useAdminQuery(['settings'], adminApi.settings);
  return (
    <Page title="Settings">
      <QueryState query={settings}>{(data) => <SettingsForm settings={data} />}</QueryState>
    </Page>
  );
}

function SettingsForm({ settings }: { settings: Settings }) {
  const save = useAdminMutation(adminApi.saveSettings);
  const { formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { graceDays: settings.graceDays, paymentInstructions: settings.paymentInstructions ?? '' },
    onSubmit: save.mutateAsync,
  });
  return (
    <form {...formProps} className="space-y-5">
      <Field
        label="Days a paid plan keeps working after it ends"
        type="number"
        min={0}
        {...field('graceDays', { valueAsNumber: true })}
      />
      <TextArea
        label="How to pay an invoice"
        hint="Such as your bank details. Every owner with an open invoice sees this. While it is empty, paid plans cannot be ordered."
        {...field('paymentInstructions')}
      />
      <FormError message={formError} />
      {save.isSuccess && !submitting && <p role="status">Saved.</p>}
      <Button type="submit" disabled={submitting}>
        Save
      </Button>
    </form>
  );
}
