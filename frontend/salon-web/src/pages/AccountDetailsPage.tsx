import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { useSession, useSetSession } from '../auth/session';
import { type CustomerProfile, fetchCustomerProfile, saveCustomerProfile } from '../booking/api';
import { Button, Field, FormError, Page } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { QueryState } from '../manage/QueryState';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
  phone: z.string().trim(),
});

export function AccountDetailsPage() {
  const profile = useQuery({ queryKey: ['customer-profile'], queryFn: fetchCustomerProfile, gcTime: 0 });
  return (
    <Page title="Your details">
      <QueryState query={profile}>{(data) => <DetailsForm profile={data} />}</QueryState>
    </Page>
  );
}

function DetailsForm({ profile }: { profile: CustomerProfile }) {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const setSession = useSetSession();
  const { formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { fullName: profile.fullName, phone: profile.phone ?? '' },
    onSubmit: async (values) => {
      const { fullName } = await saveCustomerProfile(values);
      if (user) setSession({ ...user, fullName });
      await navigate('/account');
    },
  });
  return (
    <form {...formProps} className="space-y-5">
      <FormError message={formError} />
      <Field label="Name" autoComplete="name" {...field('fullName')} />
      <Field label="Phone number" hint="Fills in your booking forms" type="tel" autoComplete="tel" {...field('phone')} />
      <Button type="submit" disabled={submitting}>
        Save
      </Button>
    </form>
  );
}
