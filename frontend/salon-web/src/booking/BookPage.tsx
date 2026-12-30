import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { useSession } from '../auth/session';
import { Button, Checkbox, Field, FormError, linkClass, Page, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { ApiError } from '../lib/api';
import { QueryState } from '../manage/QueryState';
import { addDays } from '../manage/schedule';
import { createBooking, fetchCustomerProfile, fetchSalon, fetchSlots, type PublicSalon } from './api';
import { BookingChoices, firstChoices } from './BookingChoices';
import { formatWhen, todayIn } from './format';

export function BookPage() {
  const slug = useParams().slug!;
  useSession(); // Started early, so the details form need not wait for it.
  const salon = useQuery({ queryKey: ['salon', slug], queryFn: () => fetchSalon(slug), retry: false });
  return (
    <Page title={salon.data ? `Book at ${salon.data.name}` : 'Book an appointment'}>
      <p>
        <Link to={`/salons/${slug}`} className={linkClass}>
          About this salon
        </Link>
      </p>
      <QueryState query={salon}>{(data) => <Booking key={slug} salon={data} />}</QueryState>
    </Page>
  );
}

function Booking({ salon }: { salon: PublicSalon }) {
  const today = todayIn(salon.timezone);
  const [choices, setChoices] = useState(() => firstChoices(salon.branches, today));
  const [problem, setProblem] = useState<string>();

  return (
    <>
      <BookingChoices
        salon={salon}
        min={today}
        max={addDays(today, salon.booking.maxAdvanceDays)}
        value={choices}
        onChange={(value) => {
          setProblem(undefined);
          setChoices(value);
        }}
        loadSlots={(query) => fetchSlots(salon.slug, query)}
      />
      <FormError message={problem} />
      {choices.startsAt && (
        <Details
          salon={salon}
          choices={choices}
          onTaken={(message) => {
            setProblem(message);
            setChoices({ ...choices, startsAt: '' });
          }}
        />
      )}
    </>
  );
}

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
  phone: z.string().trim().min(1, 'Enter your phone number'),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  note: z.string().max(500, 'Use at most 500 characters'),
  sendReminder: z.boolean(),
});

type DetailsProps = { salon: PublicSalon; choices: ReturnType<typeof firstChoices>; onTaken: (message: string) => void };

/** Signing in is optional, and fills in what is already known. */
function Details(props: DetailsProps) {
  const session = useSession();
  const signedIn = Boolean(session.data);
  const profile = useQuery({ queryKey: ['customer-profile'], queryFn: fetchCustomerProfile, enabled: signedIn, gcTime: 0 });
  if (session.isPending || (signedIn && profile.isPending)) return <p role="status">Loading…</p>;
  const known = { fullName: session.data?.fullName ?? '', email: session.data?.email ?? '', phone: profile.data?.phone ?? '' };
  return <DetailsForm {...props} known={known} signedIn={signedIn} />;
}

function DetailsForm({ salon, choices, onTaken, known, signedIn }: DetailsProps & {
  known: { fullName: string; email: string; phone: string };
  signedIn: boolean;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  // The same for every attempt, so that a retry after a lost answer cannot book twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const { form, formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { ...known, note: '', sendReminder: true },
    onSubmit: async (values) => {
      const { branchId, serviceIds, employeeId, startsAt } = choices;
      try {
        const booking = await createBooking(
          { salonSlug: salon.slug, branchId, serviceIds, employeeId: employeeId || null, startsAt, requestId, ...values },
          signedIn,
        );
        await navigate(`/bookings/${booking.reference}#token=${booking.token}`, { state: { justBooked: true, emailed: Boolean(values.email) } });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'APPOINTMENT_SLOT_UNAVAILABLE') throw error;
        await client.invalidateQueries({ queryKey: ['slots'] });
        onTaken(error.message);
      }
    },
  });

  return (
    <form {...formProps} className="space-y-5 border-t border-slate-300 pt-5">
      <h2 className="text-lg font-semibold text-slate-900">Your details</h2>
      {!signedIn && (
        <p>
          You can book without an account. To see your bookings in one place,{' '}
          <Link to="/login" state={{ from: `/salons/${salon.slug}/book` }} className={linkClass}>
            sign in first
          </Link>
          .
        </p>
      )}
      <Field label="Name" autoComplete="name" {...field('fullName')} />
      <Field label="Phone number" type="tel" autoComplete="tel" {...field('phone')} />
      <Field label="Email (optional)" type="email" autoComplete="email" hint="We send the confirmation and any changes here." {...field('email')} />
      <Checkbox label="Email me a reminder too" {...form.register('sendReminder')} />
      <TextArea label="Note for the salon (optional)" rows={3} {...field('note')} />
      <p className="text-slate-900">
        {formatWhen(choices.startsAt)} ({salon.timezone} time)
      </p>
      <p>You pay at the salon.{!salon.booking.autoConfirm && ' The salon will confirm your booking.'}</p>
      <FormError message={formError} />
      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? 'Please wait…' : 'Book appointment'}
      </Button>
    </form>
  );
}
