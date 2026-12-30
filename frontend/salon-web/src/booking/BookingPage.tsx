import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Button, ButtonLink, ConfirmButton, FormError, linkClass, Page } from '../components/ui';
import { formatDuration, formatMoney } from '../manage/format';
import { QueryState } from '../manage/QueryState';
import { type Booking, bookingApi, type BookingKey } from './api';
import { formatWhen, STATUS_NAMES, timeOf, todayIn } from './format';
import { SlotPicker } from './SlotPicker';

/** Opened with the secret after "#", which stays in the address so that it can be bookmarked. */
export function GuestBookingPage() {
  const reference = useParams().reference!;
  const location = useLocation();
  const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';
  const { justBooked, emailed } = (location.state ?? {}) as { justBooked?: boolean; emailed?: boolean };
  return (
    <BookingView key={reference} bookingKey={{ reference, token }}>
      {justBooked && (
        <p role="status" className="rounded-md border border-green-800 bg-green-50 p-3 text-green-900">
          We have your booking.{emailed && ' We are also emailing you the details.'} Save this page&rsquo;s address to see or change it later. Anyone with the address can do the same, so keep it private.
        </p>
      )}
    </BookingView>
  );
}

export function MyBookingPage() {
  const id = useParams().id!;
  return (
    <BookingView key={id} bookingKey={{ id }}>
      <p>
        <Link to="/account/bookings" className={linkClass}>
          All your bookings
        </Link>
      </p>
    </BookingView>
  );
}

function BookingView({ bookingKey, children }: { bookingKey: BookingKey; children?: React.ReactNode }) {
  const api = bookingApi(bookingKey);
  const queryKey = ['booking', bookingKey];
  const client = useQueryClient();
  const booking = useQuery({ queryKey, queryFn: api.get, retry: false, gcTime: 0 });
  const [moving, setMoving] = useState(false);
  const update = (change: () => Promise<Booking>) => ({
    mutationFn: change,
    onSuccess: (saved: Booking) => {
      client.setQueryData(queryKey, saved);
      setMoving(false);
    },
  });
  const cancel = useMutation(update(api.cancel));

  return (
    <Page title="Your booking">
      {children}
      <QueryState query={booking}>
        {(data) => (
          <>
            <BookingSummary booking={data} />
            <FormError message={cancel.error?.message} />
            {data.canChange && !moving && (
              <div className="space-y-3">
                <p>You can change this booking until {formatWhen(data.changeUntil)}.</p>
                <div className="flex flex-wrap gap-3">
                  <Button secondary onClick={() => setMoving(true)}>
                    Change the time
                  </Button>
                  <ConfirmButton
                    label="Cancel booking"
                    question="Cancel this booking?"
                    confirmLabel="Yes, cancel it"
                    disabled={cancel.isPending}
                    onConfirm={() => cancel.mutate()}
                  />
                </div>
              </div>
            )}
            {!data.canChange && (data.status === 'PENDING' || data.status === 'CONFIRMED') && (
              <p>This booking can no longer be changed online. Contact the salon{data.salon.phone && ` on ${data.salon.phone}`}.</p>
            )}
            {moving && <ChangeTime booking={data} bookingKey={bookingKey} onClose={() => setMoving(false)} update={update} />}
            {data.salon.slug && !moving && (
              <ButtonLink secondary to={`/salons/${data.salon.slug}/book`}>
                Book again
              </ButtonLink>
            )}
          </>
        )}
      </QueryState>
    </Page>
  );
}

function ChangeTime({ booking, bookingKey, onClose, update }: {
  booking: Booking;
  bookingKey: BookingKey;
  onClose: () => void;
  update: (change: () => Promise<Booking>) => { mutationFn: () => Promise<Booking>; onSuccess: (saved: Booking) => void };
}) {
  const api = bookingApi(bookingKey);
  const client = useQueryClient();
  const today = todayIn(booking.timezone);
  const current = booking.startsAt.slice(0, 10);
  const [date, setDate] = useState(current < today ? today : current);
  const [startsAt, setStartsAt] = useState('');
  const move = useMutation({
    ...update(() => api.reschedule(startsAt)),
    onError: () => {
      setStartsAt('');
      void client.invalidateQueries({ queryKey: ['slots'] });
    },
  });

  return (
    <section aria-labelledby="change-time" className="space-y-5 border-t border-slate-300 pt-5">
      <h2 id="change-time" className="text-lg font-semibold text-slate-900">
        Choose a new time
      </h2>
      <p>Someone else may do your appointment if {booking.staffName ?? 'the same person'} is not free.</p>
      <SlotPicker
        queryKey={['booking', booking.id]}
        load={api.slots}
        min={today}
        date={date}
        onDate={(next) => {
          setDate(next);
          setStartsAt('');
        }}
        value={startsAt}
        onChange={setStartsAt}
      />
      <FormError message={move.error?.message} />
      <div className="flex flex-wrap gap-3">
        <Button disabled={!startsAt || move.isPending} onClick={() => move.mutate()}>
          Move booking
        </Button>
        <Button secondary onClick={onClose}>
          Keep the current time
        </Button>
      </div>
    </section>
  );
}

function BookingSummary({ booking }: { booking: Booking }) {
  const { salon, branch } = booking;
  const rows: [string, React.ReactNode][] = [
    ['Status', STATUS_NAMES[booking.status]],
    ['When', `${formatWhen(booking.startsAt)}–${timeOf(booking.endsAt)} (${booking.timezone} time)`],
    ['Where', `${salon.name}, ${branch.address}, ${branch.city}`],
    ...(booking.staffName ? [['With', booking.staffName] as [string, string]] : []),
    [
      'Services',
      <ul key="services">
        {booking.items.map((item, index) => (
          <li key={index}>
            {item.name} ({formatDuration(item.durationMinutes)}, {formatMoney(item.price, booking.currency)})
          </li>
        ))}
      </ul>,
    ],
    ['Price', `${formatMoney(booking.totalPrice, booking.currency)}, paid at the salon`],
    ['Salon phone', branch.phone ?? salon.phone ?? 'Not given'],
    ['Reference', booking.reference],
    ...(booking.note ? [['Your note', booking.note] as [string, string]] : []),
  ];
  return (
    <dl className="space-y-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="break-words whitespace-pre-line text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
