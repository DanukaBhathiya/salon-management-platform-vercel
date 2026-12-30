import { Link, Navigate, useLocation } from 'react-router';
import { registerSchema } from '../auth/schemas';
import { useSession, useSetSession } from '../auth/session';
import { Form } from '../components/Form';
import { linkClass, Page } from '../components/ui';
import { register } from '../lib/api';

export function RegisterPage() {
  const session = useSession();
  const setSession = useSetSession();
  const state = useLocation().state as { from?: string } | null;

  if (session.data) return <Navigate to={state?.from ?? '/account'} replace />;
  return (
    <Page title="Create an account">
      <Form
        schema={registerSchema}
        defaultValues={{ fullName: '', email: '', password: '' }}
        fields={[
          { name: 'fullName', label: 'Full name', autoComplete: 'name' },
          { name: 'email', label: 'Email', type: 'email', autoComplete: 'username' },
          {
            name: 'password',
            label: 'Password',
            type: 'password',
            hint: 'Use at least 10 characters.',
            autoComplete: 'new-password',
          },
        ]}
        submitLabel="Create account"
        onSubmit={async (values) => setSession(await register(values))}
      />
      <p>
        Already have an account?{' '}
        <Link to="/login" state={state} className={linkClass}>
          Sign in
        </Link>
      </p>
    </Page>
  );
}
