import { Link, Navigate, useLocation } from 'react-router';
import { loginSchema } from '../auth/schemas';
import { useSession, useSetSession } from '../auth/session';
import { Form } from '../components/Form';
import { linkClass, Page } from '../components/ui';
import { login } from '../lib/api';

export function LoginPage() {
  const session = useSession();
  const setSession = useSetSession();
  const state = useLocation().state as { from?: string } | null;
  const from = state?.from ?? '/account';

  if (session.data) return <Navigate to={from} replace />;
  return (
    <Page title="Sign in">
      <Form
        schema={loginSchema}
        defaultValues={{ email: '', password: '' }}
        fields={[
          { name: 'email', label: 'Email', type: 'email', autoComplete: 'username' },
          { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password' },
        ]}
        submitLabel="Sign in"
        onSubmit={async (values) => setSession(await login(values))}
      />
      <p>
        <Link to="/forgot-password" className={linkClass}>
          Forgot your password?
        </Link>
      </p>
      <p>
        New here?{' '}
        <Link to="/register" state={state} className={linkClass}>
          Create an account
        </Link>
      </p>
    </Page>
  );
}
