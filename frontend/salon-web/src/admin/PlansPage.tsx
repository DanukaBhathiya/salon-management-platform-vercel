import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { FEATURE_NAMES, formatPrice, type PlanFeature, planContents } from '../billing';
import { Button, ButtonLink, Checkbox, Field, FieldGroup, FormError, linkClass, Page, Select, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { QueryState } from '../manage/QueryState';
import { adminApi, type AdminPlan } from './api';
import { useAdminQuery } from './useAdmin';

export function PlansPage() {
  const plans = useAdminQuery(['plans'], adminApi.plans);
  return (
    <Page wide title="Plans">
      <ButtonLink to="new">Add a plan</ButtonLink>
      <QueryState query={plans}>
        {(data) => (
          <ul className="divide-y divide-slate-300">
            {data.map((p) => (
              <li key={p.id} className="py-3">
                <Link to={p.id} className={`${linkClass} break-words`}>
                  {p.name}
                </Link>{' '}
                <span className="text-sm">{p.isActive ? 'offered' : 'not offered'}</span>
                <p>
                  {formatPrice(p)} · used by {p.businesses}
                </p>
                <p className="text-sm">{planContents(p).join(', ')}</p>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Page>
  );
}

const limit = z.union([z.literal(''), z.string().regex(/^[1-9]\d{0,4}$/, 'Enter a whole number, or nothing for no limit')]);
const whole = (max: number) => z.number('Enter a whole number').int('Enter a whole number').min(0, 'Enter 0 or more').max(max, `Use at most ${max}`);
const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(60, 'Use at most 60 characters'),
  description: z.string().trim().max(500, 'Use at most 500 characters'),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount such as 2500 or 2500.50'),
  currency: z.string().trim().length(3, 'Enter a currency code such as LKR').toUpperCase(),
  interval: z.enum(['MONTH', 'YEAR']),
  trialDays: whole(365),
  branchLimit: limit,
  employeeLimit: limit,
  serviceLimit: limit,
  features: z.array(z.enum(['ADVANCED_REPORTS', 'REMINDERS'])),
  isActive: z.boolean(),
  sortOrder: whole(1000),
});

export function PlanFormPage() {
  const { id } = useParams();
  const plans = useAdminQuery(['plans'], adminApi.plans);
  return (
    <Page title={id ? 'Plan details' : 'Add a plan'}>
      <QueryState query={plans}>
        {(data) => {
          const plan = data.find((p) => p.id === id);
          return id && !plan ? <p>The plan was not found.</p> : <PlanForm plan={plan} />;
        }}
      </QueryState>
    </Page>
  );
}

function PlanForm({ plan }: { plan?: AdminPlan }) {
  const navigate = useNavigate();
  const text = (value?: number | null) => (value ? String(value) : '');
  const number = (value: string) => (value ? Number(value) : null);
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema,
    defaultValues: {
      name: plan?.name ?? '',
      description: plan?.description ?? '',
      price: plan?.price ?? '',
      currency: plan?.currency ?? 'LKR',
      interval: plan?.interval ?? 'MONTH',
      trialDays: plan?.trialDays ?? 0,
      branchLimit: text(plan?.branchLimit),
      employeeLimit: text(plan?.employeeLimit),
      serviceLimit: text(plan?.serviceLimit),
      features: plan?.features ?? [],
      isActive: plan?.isActive ?? false,
      sortOrder: plan?.sortOrder ?? 10,
    },
    onSubmit: async (values) => {
      await adminApi.savePlan(plan?.id, {
        ...values,
        branchLimit: number(values.branchLimit),
        employeeLimit: number(values.employeeLimit),
        serviceLimit: number(values.serviceLimit),
      });
      await navigate('/admin/plans');
    },
  });
  return (
    <form {...formProps} className="space-y-5">
      {plan && (
        <p>
          Used by {plan.businesses} {plan.businesses === 1 ? 'business' : 'businesses'}. New limits and features apply to them at once. A new price
          applies to new invoices.
        </p>
      )}
      <Field label="Name" {...field('name')} />
      <TextArea label="Description (optional)" rows={2} {...field('description')} />
      <Field label="Price" inputMode="decimal" {...field('price')} />
      <Field label="Currency" maxLength={3} {...field('currency')} />
      <Select label="Paid every" {...field('interval')}>
        <option value="MONTH">Month</option>
        <option value="YEAR">Year</option>
      </Select>
      <Field label="Free trial (days)" hint="0 offers no trial." type="number" min={0} {...field('trialDays', { valueAsNumber: true })} />
      <Field label="Most active branches" hint="Empty means no limit." inputMode="numeric" {...field('branchLimit')} />
      <Field label="Most active staff" hint="Empty means no limit." inputMode="numeric" {...field('employeeLimit')} />
      <Field label="Most active services" hint="Empty means no limit." inputMode="numeric" {...field('serviceLimit')} />
      <FieldGroup legend="Also included" error={error('features')}>
        {(Object.keys(FEATURE_NAMES) as PlanFeature[]).map((feature) => (
          <Checkbox key={feature} label={FEATURE_NAMES[feature]} value={feature} {...form.register('features')} />
        ))}
      </FieldGroup>
      <Field label="Position in the list" type="number" min={0} {...field('sortOrder', { valueAsNumber: true })} />
      <Checkbox label="Offer this plan to businesses" {...form.register('isActive')} />
      <FormError message={error('isActive') ?? formError} />
      <Button type="submit" disabled={submitting}>
        Save
      </Button>
    </form>
  );
}
