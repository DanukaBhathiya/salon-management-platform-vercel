import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, linkClass, Page } from '../components/ui';
import { Pager, QueryState } from '../manage/QueryState';
import { fetchMyBookings } from './api';
import { formatWhen, STATUS_NAMES } from './format';

export function MyBookingsPage() {
  return (
    <Page title="Your bookings">
      <Bookings when="upcoming" title="Upcoming" empty="You have no upcoming bookings." />
      <Bookings when="past" title="Past and cancelled" empty="Nothing here yet." />
      <ButtonLink to="/">Find a salon</ButtonLink>
    </Page>
  );
}

function Bookings({ when, title, empty }: { when: 'upcoming' | 'past'; title: string; empty: string }) {
  const [page, setPage] = useState(1);
  const bookings = useQuery({ queryKey: ['my-bookings', when, page], queryFn: () => fetchMyBookings(when, page), gcTime: 0 });
  return (
    <section aria-labelledby={when}>
      <h2 id={when} className="font-semibold text-slate-900">
        {title}
      </h2>
      <QueryState query={bookings}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>{empty}</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((booking) => (
                <li key={booking.id} className="py-3">
                  <Link to={booking.id} className={linkClass}>
                    {formatWhen(booking.startsAt)}
                  </Link>
                  <p className="break-words">
                    {booking.salon.name}: {booking.items.map((i) => i.name).join(', ')}
                  </p>
                  <p className="text-sm">{STATUS_NAMES[booking.status]}</p>
                </li>
              ))}
            </ul>
            <Pager {...data} onPage={setPage} />
          </>
        )}
      </QueryState>
    </section>
  );
}
