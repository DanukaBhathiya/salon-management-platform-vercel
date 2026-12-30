import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, Facts, FormError, linkClass, Page, TextArea } from '../components/ui';
import type { CustomerDetails } from './api';
import { AppointmentList } from './AppointmentsPage';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

export function CustomerPage() {
  const id = useParams().id!;
  const { api, base } = useBusiness();
  const customer = useBusinessQuery(['customer', id], () => api.customer(id));
  return (
    <Page wide title={customer.data?.fullName ?? 'Customer'}>
      <p>
        <Link to={`${base}/customers`} className={linkClass}>
          All customers
        </Link>
      </p>
      <QueryState query={customer}>
        {(c) => (
          <>
            {c.phone && (
              <p>
                <a href={`tel:${c.phone}`} className={linkClass}>
                  {c.phone}
                </a>
              </p>
            )}
            {c.email && <p className="break-words">{c.email}</p>}
            <Facts
              rows={[
                ['Upcoming', c.upcoming],
                ['Completed', c.completed],
                ['Cancelled', c.cancelled],
                ['Did not arrive', c.noShows],
              ]}
            />
            <Note customer={c} />
          </>
        )}
      </QueryState>
      <History id={id} />
    </Page>
  );
}

function Note({ customer }: { customer: CustomerDetails }) {
  const { api } = useBusiness();
  const [note, setNote] = useState(customer.note ?? '');
  const save = useBusinessMutation(() => api.saveCustomerNote(customer.id, note));
  return (
    <div className="space-y-3">
      <TextArea label="Note" hint="Only owners and managers can see this." rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      <FormError message={save.error?.message} />
      <Button secondary disabled={save.isPending || note.trim() === (customer.note ?? '')} onClick={() => save.mutate()}>
        Save note
      </Button>
    </div>
  );
}

function History({ id }: { id: string }) {
  const { api } = useBusiness();
  const [page, setPage] = useState(1);
  const appointments = useBusinessQuery(['customer', id, 'appointments', page], () => api.customerAppointments(id, page));
  return (
    <section aria-labelledby="appointments" className="space-y-3">
      <h2 id="appointments" className="font-semibold text-slate-900">
        Appointments
      </h2>
      <QueryState query={appointments}>
        {(data) => (
          <>
            {data.items.length === 0 ? <p>No appointments.</p> : <AppointmentList items={data.items} withDate />}
            <Pager {...data} onPage={setPage} />
          </>
        )}
      </QueryState>
    </section>
  );
}
