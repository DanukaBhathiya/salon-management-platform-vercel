import { useState } from 'react';
import { Link } from 'react-router';
import { useLinkToken } from '../auth/linkToken';
import { resetPasswordSchema } from '../auth/schemas';
import { useSetSession } from '../auth/session';
import { Form } from '../components/Form';
import { linkClass, Page } from '../components/ui';
import { resetPassword } from '../lib/api';

export function ResetPasswordPage() {
  const token = useLinkToken();
  const setSession = useSetSession();
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <Page title="Password changed">
        <p role="status">You have been signed out everywhere. Sign in with your new password.</p>
        <Link to="/login" className={linkClass}>
          Sign in
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Choose a new password">
      {token ? (
        <Form
          schema={resetPasswordSchema}
          defaultValues={{ password: '' }}
          fields={[
            {
              name: 'password',
              label: 'New password',
              type: 'password',
              hint: 'Use at least 10 characters.',
              autoComplete: 'new-password',
            },
          ]}
          submitLabel="Change password"
          onSubmit={async ({ password }) => {
            await resetPassword({ token, password });
            setSession(null);
            setDone(true);
          }}
        />
      ) : (
        <p role="alert">This link is incomplete. Open it again from your email.</p>
      )}
      <Link to="/forgot-password" className={linkClass}>
        Get a new link
      </Link>
    </Page>
  );
}
