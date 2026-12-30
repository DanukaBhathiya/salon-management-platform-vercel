import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { linkClass, Page } from '../components/ui';
import { describeAction } from '../describeAction';
import { Pager, QueryState } from '../manage/QueryState';
import { adminApi } from './api';
import { useAdminQuery } from './useAdmin';

export function PlatformActivityPage() {
  const tenantId = useSearchParams()[0].get('tenantId') ?? '';
  return <Activity key={tenantId} tenantId={tenantId} />;
}

function Activity({ tenantId }: { tenantId: string }) {
  const [page, setPage] = useState(1);
  const entries = useAdminQuery(['audit-logs', tenantId, page], () => adminApi.auditLogs(tenantId, page));
  return (
    <Page wide title="Activity">
      {tenantId ? (
        <p>
          One business only.{' '}
          <Link to="/admin/activity" className={linkClass}>
            Show everything
          </Link>
        </p>
      ) : (
        <p>Changes on the whole platform. This list cannot be edited.</p>
      )}
      <QueryState query={entries}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>Nothing yet.</p>}
            <ol className="divide-y divide-slate-300">
              {data.items.map((e) => (
                <li key={e.id} className="py-2">
                  <p className="text-slate-900">
                    {describeAction(e.action)}
                    {e.tenantName && ` · ${e.tenantName}`}
                  </p>
                  <p className="text-sm break-words">
                    {new Date(e.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                    {e.actorName && ` by ${e.actorName}`}
                    {typeof e.metadata?.reason === 'string' && `. Reason: ${e.metadata.reason}`}
                  </p>
                </li>
              ))}
            </ol>
            <Pager {...data} onPage={setPage} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
