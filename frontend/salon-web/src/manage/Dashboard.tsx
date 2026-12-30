import { Link } from 'react-router';
import { Facts, linkClass } from '../components/ui';
import { formatMoney } from './format';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function Dashboard() {
  const { api, base } = useBusiness();
  const summary = useBusinessQuery(['summary'], api.summary);
  return (
    <section aria-labelledby="today" className="space-y-3">
      <h2 id="today" className="font-semibold text-slate-900">
        Today
      </h2>
      <QueryState query={summary}>
        {(s) => (
          <>
            <Facts
              rows={[
                ['Appointments', s.todayTotal],
                ['Still to come', s.todayRemaining],
                ['Completed', s.todayCompleted],
                ['Did not arrive', s.todayNoShows],
                ['Booking value', formatMoney(s.todayBookedValue, s.currency)],
                ['Next 7 days', s.nextSevenDays],
              ]}
            />
            {s.waiting > 0 && (
              <p className="text-amber-800">
                {s.waiting === 1 ? '1 booking is' : `${s.waiting} bookings are`} waiting for your confirmation.
              </p>
            )}
            <Link to={`${base}/appointments`} className={linkClass}>
              See today&rsquo;s appointments
            </Link>
          </>
        )}
      </QueryState>
    </section>
  );
}
