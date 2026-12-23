import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { linkClass, Page } from '../components/ui';

export function HomePage() {
  const session = useSession();
  return (
    <Page title="Salon Management Platform">
      <p>Accounts are ready. Salon features arrive in later phases.</p>
      {session.isError && <p role="alert">{session.error.message}</p>}
      <nav aria-label="Account" className="flex min-h-11 gap-6">
        {session.isPending ? (
          <span role="status">Loading…</span>
        ) : session.data ? (
          <Link to="/account" className={linkClass}>
            Your account
          </Link>
        ) : (
          <>
            <Link to="/login" className={linkClass}>
              Sign in
            </Link>
            <Link to="/register" className={linkClass}>
              Create an account
            </Link>
          </>
        )}
      </nav>
    </Page>
  );
}
