import { useState } from 'react';
import { Link } from 'react-router';
import { formatInstant, formatPrice, INVOICE_NAMES, type Plan, planContents } from '../billing';
import { Button, ConfirmButton, Facts, FormError, linkClass, Page } from '../components/ui';
import type { Subscription } from './api';
import { formatMoney } from './format';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

/** Says what happens next, or null when nothing does. */
function outlook({ state, plan, chosenPlanName, endsAt, graceEndsAt }: Subscription): string | null {
  if (!endsAt) return null;
  const date = formatInstant(endsAt);
  if (state === 'TRIAL') return `Your free trial of ${plan.name} ends on ${date}. After that, the free plan applies.`;
  if (state === 'ACTIVE') return `${plan.name} is paid until ${date}.`;
  if (state === 'GRACE') return `${plan.name} ended on ${date}. Renew it by ${formatInstant(graceEndsAt!)} to keep it.`;
  return `${chosenPlanName} ended on ${date}. The limits of the ${plan.name} plan apply. Nothing was deleted.`;
}

export function PlanNotice() {
  const { api, base } = useBusiness();
  const { data } = useBusinessQuery(['subscription'], api.subscription);
  if (!data || (data.state === 'ACTIVE' && !data.openInvoice)) return null;
  return (
    <p role="note" className="rounded-md border border-amber-700 bg-amber-50 p-3">
      {data.openInvoice ? `Invoice ${data.openInvoice.number} is not paid yet.` : outlook(data)}{' '}
      <Link to={`${base}/plan`} className={linkClass}>
        See your plan
      </Link>
    </p>
  );
}

export function PlanPage() {
  const { api } = useBusiness();
  const subscription = useBusinessQuery(['subscription'], api.subscription);
  return (
    <Page wide title="Plan">
      <QueryState query={subscription}>{(data) => <Details subscription={data} />}</QueryState>
      <Invoices />
    </Page>
  );
}

function Details({ subscription: s }: { subscription: Subscription }) {
  const { api } = useBusiness();
  const trial = useBusinessMutation(api.startTrial);
  const choose = useBusinessMutation(api.choosePlan);
  const busy = trial.isPending || choose.isPending;
  const used = (count: number, limit: number | null) => (limit === null ? String(count) : `${count} of ${limit}`);
  const next = outlook(s);
  return (
    <>
      <p>
        Your plan is <strong className="text-slate-900">{s.plan.name}</strong>.
      </p>
      {next && <p>{next}</p>}
      <Facts
        rows={[
          ['Active branches', used(s.usage.branches, s.plan.branchLimit)],
          ['Active staff', used(s.usage.employees, s.plan.employeeLimit)],
          ['Active services', used(s.usage.services, s.plan.serviceLimit)],
        ]}
      />
      {s.openInvoice && (
        <section aria-label="Invoice to pay" className="space-y-2 rounded-md border border-slate-500 p-4">
          <p className="text-slate-900">
            Invoice {s.openInvoice.number}: {formatMoney(s.openInvoice.amount, s.openInvoice.currency)} for {s.openInvoice.planName}
          </p>
          {s.paymentInstructions && <p className="break-words whitespace-pre-line">{s.paymentInstructions}</p>}
          <p className="text-sm">
            Use the invoice number as the reference. The plan starts when we have recorded your payment. A different plan replaces the time left
            on your current one.
          </p>
        </section>
      )}
      <FormError message={trial.error?.message ?? choose.error?.message} />
      <section aria-labelledby="plans" className="space-y-4">
        <h2 id="plans" className="font-semibold text-slate-900">
          Available plans
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {s.plans.map((plan) => (
            <li key={plan.id} className="space-y-3 rounded-md border border-slate-300 p-4">
              <h3 className="font-semibold text-slate-900">{plan.name}</h3>
              <p className="text-slate-900">{formatPrice(plan)}</p>
              {plan.description && <p className="break-words">{plan.description}</p>}
              <ul className="list-disc pl-5">
                {planContents(plan).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <Choice plan={plan} subscription={s} busy={busy} onTrial={() => trial.mutate(plan.id)} onChoose={() => choose.mutate(plan.id)} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Choice({ plan, subscription: s, busy, onTrial, onChoose }: {
  plan: Plan;
  subscription: Subscription;
  busy: boolean;
  onTrial: () => void;
  onChoose: () => void;
}) {
  const current = plan.name === s.chosenPlanName;
  if (plan.isDefault) {
    if (current) return <p>This is your plan.</p>;
    if (s.state === 'ACTIVE') return <p>Applies by itself when your paid plan ends.</p>;
    return (
      <ConfirmButton
        label={`Switch to ${plan.name}`}
        question={`Switch to ${plan.name} now? Its limits apply at once. Nothing is deleted.`}
        confirmLabel="Yes, switch"
        disabled={busy}
        onConfirm={onChoose}
      />
    );
  }
  if (current && !s.endsAt) return <p>This is your plan.</p>;
  if (s.trialAvailable && plan.trialDays > 0) {
    return (
      <Button disabled={busy} onClick={onTrial}>
        Try {plan.name} free for {plan.trialDays} days
      </Button>
    );
  }
  if (s.openInvoice?.planName === plan.name) return <p>Ordered. Pay the invoice above.</p>;
  if (!s.paymentInstructions) return <p>This plan cannot be ordered at the moment.</p>;
  return (
    <Button disabled={busy} onClick={onChoose}>
      {current && s.state !== 'TRIAL' ? `Renew ${plan.name}` : `Order ${plan.name}`}
    </Button>
  );
}

function Invoices() {
  const { api } = useBusiness();
  const [page, setPage] = useState(1);
  const invoices = useBusinessQuery(['invoices', page], () => api.invoices(page));
  return (
    <section aria-labelledby="invoices">
      <h2 id="invoices" className="font-semibold text-slate-900">
        Invoices
      </h2>
      <QueryState query={invoices}>
        {(data) => (
          <>
            {data.items.length === 0 && <p>No invoices.</p>}
            <ul className="divide-y divide-slate-300">
              {data.items.map((i) => (
                <li key={i.id} className="py-3">
                  <p className="text-slate-900">
                    {i.number} · {formatMoney(i.amount, i.currency)} · {INVOICE_NAMES[i.status]}
                  </p>
                  <p className="text-sm">
                    {i.planName}, made on {formatInstant(i.createdAt)}
                    {i.periodStart && i.periodEnd && `, for ${formatInstant(i.periodStart)} to ${formatInstant(i.periodEnd)}`}
                  </p>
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
