import { useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { useSetSession } from '../auth/session';
import { Button, Field, FormError, linkClass, Page } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { deleteAccount } from '../lib/api';

const schema = z.object({ password: z.string().min(1, 'Enter your password') });

export function DeleteAccountPage() {
  const setSession = useSetSession();
  const [done, setDone] = useState(false);
  const { formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { password: '' },
    onSubmit: async (values) => {
      await deleteAccount(values);
      setDone(true);
    },
  });
  if (done) {
    return (
      <Page title="Account deleted">
        <p role="status">Your account and its personal data are deleted.</p>
        <Link to="/" className={linkClass} onClick={() => setSession(null)}>
          Go to the start page
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Delete your account">
      <p>This cannot be undone. We remove your name, email address and phone number, and you lose access to every business.</p>
      <p>Salons keep their own record of your past bookings. Ask a salon directly if you want your details removed there too.</p>
      <form {...formProps} className="space-y-5">
        <FormError message={formError} />
        <Field label="Password" type="password" autoComplete="current-password" {...field('password')} />
        <Button type="submit" disabled={submitting}>
          Delete my account
        </Button>
      </form>
      <Link to="/account" className={linkClass}>
        Keep my account
      </Link>
    </Page>
  );
}
