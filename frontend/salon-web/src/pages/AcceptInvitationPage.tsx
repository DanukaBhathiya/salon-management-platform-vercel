import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { useLinkToken } from '../auth/linkToken';
import { useSession, useSetSession } from '../auth/session';
import { Button, FormError, linkClass, Page } from '../components/ui';
import { logout, previewInvitation } from '../lib/api';
import { acceptInvitation, ROLE_NAMES } from '../manage/api';

export function AcceptInvitationPage() {
  const token = useLinkToken();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const setSession = useSetSession();
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => previewInvitation(token!),
    enabled: token !== null,
    retry: false,
    staleTime: Infinity,
  });
  const accept = useMutation({
    mutationFn: () => acceptInvitation(token!),
    onSuccess: async ({ tenantId }) => {
      await session.refetch();
      await navigate(`/manage/${tenantId}`, { replace: true });
    },
  });
  const signOut = useMutation({ mutationFn: logout, onSuccess: () => setSession(null) });

  if (!token || invitation.isError) {
    return (
      <Page title="Invitation">
        <p role="alert">{invitation.error?.message ?? 'This link is incomplete. Open it again from your email.'}</p>
        {invitation.isError && <p>Ask the business to send you a new invitation.</p>}
      </Page>
    );
  }
  if (!invitation.data || session.isPending) return <Page title="Loading…" />;

  const { businessName, email, role } = invitation.data;
  const returnHere = { from: pathname + hash };
  return (
    <Page title={`Join ${businessName}`}>
      <p className="break-words">
        You are invited as {ROLE_NAMES[role].toLowerCase()} with the address <strong className="text-slate-900">{email}</strong>.
      </p>
      <FormError message={(accept.error ?? signOut.error)?.message} />
      {!session.data ? (
        <div className="space-y-3">
          <p>Sign in with that address, or create an account with it, to continue.</p>
          <div className="flex gap-6">
            <Link to="/register" state={returnHere} className={linkClass}>
              Create an account
            </Link>
            <Link to="/login" state={returnHere} className={linkClass}>
              Sign in
            </Link>
          </div>
        </div>
      ) : session.data.email === email ? (
        <Button disabled={accept.isPending} onClick={() => accept.mutate()}>
          {accept.isPending ? 'Please wait…' : 'Accept invitation'}
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="break-words">You are signed in as {session.data.email}. Sign out, then use the invited address.</p>
          <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        </div>
      )}
    </Page>
  );
}
