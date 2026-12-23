import { useMutation } from '@tanstack/react-query';
import { useSession, useSetSession } from '../auth/session';
import { Button, FormError, Page } from '../components/ui';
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
                <span className="break-words text-slate-900">{m.tenantName}</span>{' '}
                <span className="text-sm">
                  {m.roles.map((role) => ROLE_NAMES[role]).join(', ')}
                  {m.tenantStatus !== 'ACTIVE' && ' · not active'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <FormError message={signOut.error?.message} />
      <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out
      </Button>
    </Page>
  );
}
