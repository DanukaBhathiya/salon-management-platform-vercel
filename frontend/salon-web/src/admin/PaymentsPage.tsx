import { Link, useSearchParams } from 'react-router';
import { formatInstant, INVOICE_NAMES } from '../billing';
import { FormError, linkClass, Page, PromptButton, Select } from '../components/ui';
import { formatMoney } from '../manage/format';
import { Pager, QueryState } from '../manage/QueryState';
import { adminApi } from './api';
import { useAdminMutation, useAdminQuery } from './useAdmin';

export function PaymentsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'OPEN';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const invoices = useAdminQuery(['invoices', status, page], () => adminApi.invoices(status === 'ALL' ? '' : status, page));
  const pay = useAdminMutation(({ id, text }: { id: string; text: string }) => adminApi.pay(id, text));
  const cancel = useAdminMutation(({ id, text }: { id: string; text: string }) => adminApi.voidInvoice(id, text));
  const busy = pay.isPending || cancel.isPending;
  return (
    <Page wide title="Payments">
      <p>Record a payment only after the money has arrived. It starts or extends the plan.</p>
      <Select label="Show" value={status} onChange={(e) => setParams({ status: e.target.value })}>
        <option value="OPEN">Not paid</option>
        <option value="PAID">Paid</option>
        <option value="VOID">Cancelled</option>
        <option value="ALL">All</option>
      </Select>
      <FormError message={pay.error?.message ?? cancel.error?.message} />
      <QueryState query={invoices}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>No invoices.</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((i) => (
                <li key={i.id} className="space-y-3 py-3">
                  <div>
                    <p className="text-slate-900">
                      {i.number} · {formatMoney(i.amount, i.currency)} · {INVOICE_NAMES[i.status]}
                    </p>
                    <p className="text-sm break-words">
                      <Link to={`/admin/businesses/${i.tenantId}`} className={linkClass}>
                        {i.tenantName}
                      </Link>
                      , {i.planName}, made on {formatInstant(i.createdAt)}
                      {i.paidAt && `, paid on ${formatInstant(i.paidAt)} (${i.reference})`}
                    </p>
                  </div>
                  {i.status === 'OPEN' && (
                    <div className="flex flex-wrap gap-3">
                      <PromptButton
                        label="Record payment"
                        name={`Record payment of ${i.number}`}
                        field="Bank reference"
                        hint="Never card or account numbers."
                        maxLength={100}
                        confirmLabel="Record it"
                        disabled={busy}
                        onConfirm={(text) => pay.mutate({ id: i.id, text })}
                      />
                      <PromptButton
                        label="Cancel invoice"
                        name={`Cancel invoice ${i.number}`}
                        field="Reason"
                        confirmLabel="Yes, cancel it"
                        disabled={busy}
                        onConfirm={(text) => cancel.mutate({ id: i.id, text })}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Pager {...data} onPage={(next) => setParams({ status, page: String(next) })} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
