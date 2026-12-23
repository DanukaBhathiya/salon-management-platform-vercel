import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Button, Page } from '../components/ui';
import { useSession } from './session';

export function RequireSession({ children }: { children: ReactNode }) {
  const session = useSession();
  const { pathname } = useLocation();

  if (session.isPending) return <Page title="Loading…" />;
  if (session.isError) {
    return (
      <Page title="Cannot load your account">
        <p role="alert">{session.error.message}</p>
        <Button onClick={() => void session.refetch()}>Try again</Button>
      </Page>
    );
  }
  if (!session.data) return <Navigate to="/login" replace state={{ from: pathname }} />;
  return children;
}
