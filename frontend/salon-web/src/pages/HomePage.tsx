import { useQuery } from '@tanstack/react-query';
import type { SyntheticEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSession } from '../auth/session';
import { fetchCategories, searchSalons } from '../booking/api';
import { Button, Field, linkClass, Page, Select } from '../components/ui';
import { Pager, QueryState } from '../manage/QueryState';

/** Salon search. The filters are in the address, so a search can be shared and "back" works. */
export function HomePage() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const salons = useQuery({ queryKey: ['salons', query], queryFn: () => searchSalons(params) });
  const categories = useQuery({ queryKey: ['salon-categories'], queryFn: fetchCategories, staleTime: Infinity });

  const search = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    setParams(next);
  };
  const value = (name: string) => params.get(name) ?? '';

  return (
    <Page wide title="Find a salon">
      <AccountLinks />
      <form key={query} role="search" onSubmit={search} className="grid items-end gap-4 sm:grid-cols-2">
        <Field label="Salon or service" name="q" type="search" maxLength={80} defaultValue={value('q')} />
        <Field label="City" name="city" maxLength={80} defaultValue={value('city')} />
        <Select key={categories.data?.length} label="Category" name="category" defaultValue={value('category')}>
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </Select>
        <Button type="submit">Search</Button>
      </form>
      <QueryState query={salons}>
        {(data) => (
          <section aria-label="Salons">
            {data.items.length === 0 && <p role="status">No salons found. Try a wider search.</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((salon) => (
                <li key={salon.slug} className="flex gap-4 py-4">
                  {salon.logoUrl && <img src={salon.logoUrl} alt="" loading="lazy" className="size-16 shrink-0 rounded-md object-contain" />}
                  <div className="min-w-0">
                    <Link to={`/salons/${salon.slug}`} className={`${linkClass} break-words`}>
                      {salon.name}
                    </Link>
                    <p className="text-sm break-words">{[salon.categories.join(', '), salon.cities.join(', ')].filter(Boolean).join(' · ')}</p>
                    {salon.description && <p className="mt-1 line-clamp-2 break-words">{salon.description}</p>}
                  </div>
                </li>
              ))}
            </ul>
            <Pager
              {...data}
              onPage={(page) => {
                const next = new URLSearchParams(params);
                next.set('page', String(page));
                setParams(next);
              }}
            />
          </section>
        )}
      </QueryState>
    </Page>
  );
}

function AccountLinks() {
  const session = useSession();
  return (
    <>
      {session.isError && <p role="alert">{session.error.message}</p>}
      <nav aria-label="Account" className="flex min-h-11 flex-wrap items-center gap-x-6">
        {session.isPending ? (
          <span role="status">Loading…</span>
        ) : session.data ? (
          <>
            <Link to="/account/bookings" className={linkClass}>
              Your bookings
            </Link>
            <Link to="/account" className={linkClass}>
              Your account
            </Link>
          </>
        ) : (
          <>
            <Link to="/login" className={linkClass}>
              Sign in
            </Link>
            <Link to="/register" className={linkClass}>
              Create an account
            </Link>
          </>
        )}
      </nav>
    </>
  );
}
