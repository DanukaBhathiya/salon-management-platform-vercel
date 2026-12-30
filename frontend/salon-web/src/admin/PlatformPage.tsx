import { useState } from 'react';
import { Link } from 'react-router';
import { formatInstant, STATE_NAMES } from '../billing';
import { Facts, linkClass, Page } from '../components/ui';
import { formatMoney } from '../manage/format';
import { Pager, QueryState } from '../manage/QueryState';
import { adminApi } from './api';
import { useAdminQuery } from './useAdmin';

export function PlatformPage() {
  const figures = useAdminQuery(['figures'], adminApi.figures);
  const [page, setPage] = useState(1);
  const ending = useAdminQuery(['ending', page], () => adminApi.ending(page));
  return (
    <Page wide title="Platform">
      <QueryState query={figures}>
        {(d) => (
          <>
            <Facts
              rows={[
                ['Active businesses', d.active],
                ['Suspended', d.suspended],
                ['Deactivated', d.deactivated],
                ['New in 30 days', d.newBusinesses],
                ['Appointments made in 30 days', d.appointments],
                ['Unpaid invoices', d.openInvoices],
                ['Received in 30 days', d.received.map((r) => formatMoney(r.amount, r.currency)).join(', ') || 'Nothing'],
              ]}
            />
            <h2 className="font-semibold text-slate-900">Businesses by plan</h2>
            <Facts rows={d.plans.map((p) => [p.name, p.businesses])} />
          </>
        )}
      </QueryState>
      <section aria-labelledby="ending" className="space-y-3">
        <h2 id="ending" className="font-semibold text-slate-900">
          Plans with an end date
        </h2>
        <QueryState query={ending}>
          {(data) => (
            <>
              {data.items.length === 0 && <p>None.</p>}
              <ul className="divide-y divide-slate-300">
                {data.items.map((t) => (
                  <li key={t.id} className="py-3">
                    <Link to={`businesses/${t.id}`} className={`${linkClass} break-words`}>
                      {t.name}
                    </Link>
                    <p className="text-sm">
                      {t.planName} · {STATE_NAMES[t.subscriptionState]} · {formatInstant(t.endsAt!)}
                    </p>
                  </li>
                ))}
              </ul>
              <Pager {...data} onPage={setPage} />
            </>
          )}
        </QueryState>
      </section>
    </Page>
  );
}
