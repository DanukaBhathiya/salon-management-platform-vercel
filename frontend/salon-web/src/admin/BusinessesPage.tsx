import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { STATE_NAMES } from '../billing';
import { Button, Field, linkClass, Page, Select } from '../components/ui';
import { Pager, QueryState } from '../manage/QueryState';
import { adminApi, type TenantStatus } from './api';
import { useAdminQuery } from './useAdmin';

export const TENANT_STATUS: Record<TenantStatus, string> = { ACTIVE: 'Active', SUSPENDED: 'Suspended', DEACTIVATED: 'Deactivated' };

export function BusinessesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [text, setText] = useState(q);
  const tenants = useAdminQuery(['tenants', q, status, page], () => adminApi.tenants(q, status, page));
  const show = (values: Record<string, string>) => setParams(Object.fromEntries(Object.entries(values).filter(([, value]) => value)));
  return (
    <Page wide title="Businesses">
      <form
        role="search"
        className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          show({ q: text.trim(), status });
        }}
      >
        <Field label="Business name or owner's email" type="search" maxLength={120} value={text} onChange={(e) => setText(e.target.value)} />
        <Select label="Status" value={status} onChange={(e) => show({ q, status: e.target.value })}>
          <option value="">All</option>
          {Object.entries(TENANT_STATUS).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <Button type="submit">Search</Button>
      </form>
      <QueryState query={tenants}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>No businesses found.</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((t) => (
                <li key={t.id} className="py-3">
                  <Link to={t.id} className={`${linkClass} break-words`}>
                    {t.name}
                  </Link>
                  <p className="text-sm">
                    {TENANT_STATUS[t.status]} · {t.planName} ({STATE_NAMES[t.subscriptionState]})
                  </p>
                </li>
              ))}
            </ul>
            <Pager {...data} onPage={(next) => show({ q, status, page: String(next) })} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
