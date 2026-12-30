import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, Field, linkClass, Page } from '../components/ui';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function CustomersPage() {
  const { api } = useBusiness();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [text, setText] = useState(q);
  const customers = useBusinessQuery(['customers', q, page], () => api.customers(q, page));
  return (
    <Page wide title="Customers">
      <form
        role="search"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setParams(text.trim() ? { q: text.trim() } : {});
        }}
      >
        <div className="min-w-0 grow">
          <Field label="Name, phone number or email" type="search" maxLength={80} value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <Button type="submit">Search</Button>
      </form>
      <QueryState query={customers}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>{q ? 'No customers found.' : 'No customers yet. They appear here after their first booking.'}</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((c) => (
                <li key={c.id} className="py-3">
                  <Link to={c.id} className={`${linkClass} break-words`}>
                    {c.fullName}
                  </Link>
                  <p className="text-sm break-words">{[c.phone, c.email].filter(Boolean).join(' · ') || 'No contact details'}</p>
                </li>
              ))}
            </ul>
            <Pager {...data} onPage={(next) => setParams({ ...(q ? { q } : {}), page: String(next) })} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
