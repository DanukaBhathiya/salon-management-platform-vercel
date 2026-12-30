import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatInstant, INVOICE_NAMES, STATE_NAMES } from '../billing';
import { Facts, Field, FormError, linkClass, Page, PromptButton, Select } from '../components/ui';
import { formatMoney } from '../manage/format';
import { QueryState } from '../manage/QueryState';
import { adminApi, type AdminTenantDetails } from './api';
import { TENANT_STATUS } from './BusinessesPage';
import { useAdminMutation, useAdminQuery } from './useAdmin';

export function BusinessPage() {
  const id = useParams().id!;
  const tenant = useAdminQuery(['tenant', id], () => adminApi.tenant(id));
  return (
    <Page wide title={tenant.data?.name ?? 'Business'}>
      <QueryState query={tenant}>
        {(t) => (
          <>
            <Facts
              rows={[
                ['Status', TENANT_STATUS[t.status]],
                ['Plan', `${t.planName} (${STATE_NAMES[t.subscriptionState]})`],
                ['Plan ends', t.endsAt ? formatInstant(t.endsAt) : 'No end'],
                ['Active branches', t.usage.branches],
                ['Active staff', t.usage.employees],
                ['Active services', t.usage.services],
                ['Appointments made in 30 days', t.recentAppointments],
                ['Since', formatInstant(t.createdAt)],
              ]}
            />
            <section aria-labelledby="owners">
              <h2 id="owners" className="font-semibold text-slate-900">
                Owners
              </h2>
              <ul>
                {t.owners.map((o) => (
                  <li key={o.email} className="break-words">
                    {o.fullName}, {o.email}
                  </li>
                ))}
              </ul>
            </section>
            <Status tenant={t} />
            <SetPlan key={t.planId + t.endsAt} tenant={t} />
            <section aria-labelledby="invoices">
              <h2 id="invoices" className="font-semibold text-slate-900">
                Latest invoices
              </h2>
              {t.invoices.length === 0 && <p>None.</p>}
              <ul>
                {t.invoices.map((i) => (
                  <li key={i.id}>
                    {i.number} · {i.planName} · {formatMoney(i.amount, i.currency)} · {INVOICE_NAMES[i.status]}
                  </li>
                ))}
              </ul>
            </section>
            <Link to={`/admin/activity?tenantId=${t.id}`} className={linkClass}>
              Activity of this business
            </Link>
          </>
        )}
      </QueryState>
    </Page>
  );
}

const ACTIONS = [
  { action: 'activate', status: 'ACTIVE', label: 'Activate' },
  { action: 'suspend', status: 'SUSPENDED', label: 'Suspend' },
  { action: 'deactivate', status: 'DEACTIVATED', label: 'Deactivate' },
] as const;

function Status({ tenant }: { tenant: AdminTenantDetails }) {
  const change = useAdminMutation(({ action, reason }: { action: (typeof ACTIONS)[number]['action']; reason: string }) =>
    adminApi.setStatus(tenant.id, action, reason),
  );
  return (
    <section aria-labelledby="status" className="space-y-3">
      <h2 id="status" className="font-semibold text-slate-900">
        Change the status
      </h2>
      <p>A business that is not active cannot be used by its team or booked by customers. Its data is kept.</p>
      <FormError message={change.error?.message} />
      <div className="flex flex-wrap gap-3">
        {ACTIONS.filter((a) => a.status !== tenant.status).map(({ action, label }) => (
          <PromptButton
            key={action}
            label={label}
            field="Reason"
            hint="Kept in the activity log."
            confirmLabel={`Yes, ${label.toLowerCase()}`}
            disabled={change.isPending}
            onConfirm={(reason) => change.mutate({ action, reason })}
          />
        ))}
      </div>
    </section>
  );
}

function SetPlan({ tenant }: { tenant: AdminTenantDetails }) {
  const plans = useAdminQuery(['plans'], adminApi.plans);
  const [planId, setPlanId] = useState(tenant.planId);
  const [lastDay, setLastDay] = useState('');
  const save = useAdminMutation((reason: string) => adminApi.setSubscription(tenant.id, { planId, lastDay: lastDay || null, reason }));
  const free = plans.data?.find((p) => p.id === planId)?.isDefault;
  return (
    <section aria-labelledby="set-plan" className="space-y-3">
      <h2 id="set-plan" className="font-semibold text-slate-900">
        Set the plan by hand
      </h2>
      <p>For corrections and special agreements. It replaces the current plan and makes no invoice.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="New plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
          {plans.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {!free && <Field label="Last day (empty for no end)" type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />}
      </div>
      <FormError message={plans.error?.message ?? save.error?.message} />
      <PromptButton label="Set plan" field="Reason" hint="Kept in the activity log." confirmLabel="Yes, set it" disabled={save.isPending} onConfirm={save.mutate} />
    </section>
  );
}
