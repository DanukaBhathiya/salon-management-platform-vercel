import { useState } from 'react';
import { Page } from '../components/ui';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

/** "salon.booking_settings_updated" becomes "Salon: booking settings updated". */
function describe(action: string): string {
  const words = action.replace('.', ': ').replace(/[_-]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ActivityPage() {
  const { api } = useBusiness();
  const [page, setPage] = useState(1);
  const tenant = useBusinessQuery(['tenant'], api.tenant);
  const entries = useBusinessQuery(['audit-logs', page], () => api.auditLogs(page));
  return (
    <Page wide title="Activity">
      <p>Changes made by your team. This list cannot be edited.</p>
      <QueryState query={tenant}>
        {({ timezone }) => (
          <QueryState query={entries}>
            {(data) => (
              <>
                <ol className="divide-y divide-slate-300">
                  {data.items.map((e) => (
                    <li key={e.id} className="py-2">
                      <p className="text-slate-900">{describe(e.action)}</p>
                      <p className="text-sm break-words">
                        {new Date(e.createdAt).toLocaleString('en-GB', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })}
                        {e.actorName && ` by ${e.actorName}`}
                      </p>
                    </li>
                  ))}
                </ol>
                <Pager {...data} onPage={setPage} />
              </>
            )}
          </QueryState>
        )}
      </QueryState>
    </Page>
  );
}
