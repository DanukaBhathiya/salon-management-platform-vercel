import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useLinkToken } from '../auth/linkToken';
import { useSession } from '../auth/session';
import { Button, FormError, linkClass, Page } from '../components/ui';
import { verifyEmail } from '../lib/api';

/** Needs a click, because mail scanners open links and would use up the token. */
export function VerifyEmailPage() {
  const token = useLinkToken();
  const session = useSession();
  const verify = useMutation({ mutationFn: verifyEmail, onSuccess: () => session.refetch() });

  if (verify.isSuccess) {
    return (
      <Page title="Email confirmed">
        <p role="status">Your email address is confirmed.</p>
        <Link to="/account" className={linkClass}>
          Go to your account
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Confirm your email">
      <FormError message={verify.error?.message} />
      {token ? (
        <Button disabled={verify.isPending} onClick={() => verify.mutate(token)} className="w-full">
          {verify.isPending ? 'Please wait…' : 'Confirm email address'}
        </Button>
      ) : (
        <p role="alert">This link is incomplete. Open it again from your email.</p>
      )}
      {verify.isError && (
        <p>
          You can request a new link from{' '}
          <Link to="/account" className={linkClass}>
            your account
          </Link>
          .
        </p>
      )}
    </Page>
  );
}
