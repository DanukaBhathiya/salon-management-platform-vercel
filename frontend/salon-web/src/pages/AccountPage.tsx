import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useSession, useSetSession } from '../auth/session';
import { Button, ButtonLink, FormError, linkClass, Page } from '../components/ui';
import { logout, resendVerification, type TenantRole } from '../lib/api';

const ROLE_NAMES: Record<TenantRole, string> = {
  SALON_OWNER: 'Owner',
  SALON_MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

export function AccountPage() {
  const { data: user } = useSession();
  const setSession = useSetSession();
  const resend = useMutation({ mutationFn: resendVerification });
  const signOut = useMutation({ mutationFn: logout, onSuccess: () => setSession(null) });

  if (!user) return null;
  return (
    <Page title="Your account">
      <dl className="space-y-3">
        <div>
          <dt className="text-sm text-slate-600">Name</dt>
          <dd className="break-words text-slate-900">{user.fullName}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-600">Email</dt>
          <dd className="break-words text-slate-900">
            {user.email} ({user.emailVerified ? 'confirmed' : 'not confirmed'})
          </dd>
        </div>
      </dl>
      <nav aria-label="Your account" className="flex flex-wrap gap-x-6">
        <Link to="/account/bookings" className={`${linkClass} inline-flex min-h-11 items-center`}>
          Your bookings
        </Link>
        <Link to="/account/details" className={`${linkClass} inline-flex min-h-11 items-center`}>
          Edit your details
        </Link>
        {user.platformRole === 'SUPER_ADMIN' && (
          <Link to="/admin" className={`${linkClass} inline-flex min-h-11 items-center`}>
            Super Admin
          </Link>
        )}
      </nav>

      {!user.emailVerified && (
        <section aria-label="Email confirmation" className="space-y-3 rounded-md border border-amber-700 bg-amber-50 p-4">
          <p>Open the link we emailed you to confirm your address.</p>
          <FormError message={resend.error?.message} />
          {resend.isSuccess ? (
            <p role="status">We have sent a new link.</p>
          ) : (
            <Button disabled={resend.isPending} onClick={() => resend.mutate()}>
              Send a new link
            </Button>
          )}
        </section>
      )}

      <section aria-labelledby="businesses">
        <h2 id="businesses" className="font-semibold text-slate-900">
          Your businesses
        </h2>
        {user.memberships.length === 0 ? (
          <p>You do not belong to a business yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-300">
            {user.memberships.map((m) => (
              <li key={m.tenantId} className="py-2">
                <Link to={`/manage/${m.tenantId}`} className={`${linkClass} break-words`}>
                  {m.tenantName}
                </Link>{' '}
                <span className="text-sm">
                  {m.roles.map((role) => ROLE_NAMES[role]).join(', ')}
                  {m.tenantStatus !== 'ACTIVE' && ' · not active'}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          {user.emailVerified ? (
            <ButtonLink to="/businesses/new">Add a business</ButtonLink>
          ) : (
            <p>Confirm your email address to add a business.</p>
          )}
        </div>
      </section>

      <FormError message={signOut.error?.message} />
      <Button secondary disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out
      </Button>
      <p>
        <Link to="/account/delete" className={linkClass}>
          Delete your account
        </Link>
      </p>
    </Page>
  );
}
