import { useWatch } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { Button, ButtonLink, ConfirmButton, Field, FormError, Page, Select } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { type Branch, canManage } from './api';
import { OpeningHoursEditor } from './OpeningHoursEditor';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

// Stops here when a time is missing, so the comparisons below only see complete periods.
const time = z.string().regex(/^\d\d:\d\d$/, { message: 'Enter both times for every period', abort: true });
const schema = z.object({
  name: z.string().trim().min(1, 'Enter the branch name').max(120, 'Use at most 120 characters'),
  address: z.string().trim().min(1, 'Enter the address').max(300, 'Use at most 300 characters'),
  city: z.string().trim().min(1, 'Enter the city or town').max(100, 'Use at most 100 characters'),
  phone: z.string().trim(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  openingHours: z
    .array(z.object({ weekday: z.number(), opens: time, closes: time }))
    .refine((periods) => periods.every((p) => p.opens < p.closes), 'Closing time must be after opening time')
    .refine(
      (periods) =>
        periods.every((a, i) => periods.every((b, j) => i === j || a.weekday !== b.weekday || a.closes <= b.opens || b.closes <= a.opens)),
      'Opening hours on one day must not overlap',
    ),
});

export function BranchFormPage() {
  const { id } = useParams();
  return id ? <EditBranch key={id} id={id} /> : <Page wide title="Add a branch"><BranchForm /></Page>;
}

function EditBranch({ id }: { id: string }) {
  const { api } = useBusiness();
  const branch = useBusinessQuery(['branch', id], () => api.branch(id));
  return (
    <Page wide title="Branch details">
      <QueryState query={branch}>{(data) => <BranchForm branch={data} />}</QueryState>
    </Page>
  );
}

function BranchForm({ branch }: { branch?: Branch }) {
  const { api, base, roles } = useBusiness();
  const navigate = useNavigate();
  const back = () => navigate(`${base}/branches`);
  const save = useBusinessMutation((values: z.infer<typeof schema>) => api.saveBranch(branch?.id, values), back);
  const archive = useBusinessMutation(() => api.archiveBranch(branch!.id), back);
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema,
    defaultValues: {
      name: branch?.name ?? '',
      address: branch?.address ?? '',
      city: branch?.city ?? '',
      phone: branch?.phone ?? '',
      status: branch?.status ?? 'ACTIVE',
      openingHours: branch?.openingHours ?? [],
    },
    onSubmit: save.mutateAsync,
  });
  const openingHours = useWatch({ control: form.control, name: 'openingHours' });
  const editable = canManage(roles, 'business');

  return (
    <>
      <form {...formProps}>
        <fieldset disabled={!editable} className="space-y-5">
          <FormError message={formError} />
          <Field label="Branch name" {...field('name')} />
          <Field label="Address" autoComplete="street-address" {...field('address')} />
          <Field label="City or town" autoComplete="address-level2" {...field('city')} />
          <Field label="Phone (optional)" type="tel" hint="Customers will see this." {...field('phone')} />
          <Select label="Status" hint="Customers cannot see inactive branches." {...field('status')}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
          <OpeningHoursEditor
            value={openingHours}
            onChange={(value) => form.setValue('openingHours', value, { shouldValidate: form.formState.isSubmitted })}
            error={error('openingHours')}
          />
          <div className="flex gap-3">
            {editable && (
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Please wait…' : 'Save branch'}
              </Button>
            )}
            <ButtonLink secondary to={`${base}/branches`}>
              {editable ? 'Cancel' : 'Back'}
            </ButtonLink>
          </div>
        </fieldset>
      </form>
      {branch && editable && (
        <div className="space-y-3 border-t border-slate-300 pt-6">
          <FormError message={archive.error?.message} />
          <ConfirmButton
            label="Remove branch"
            question="Remove this branch? It will also be taken off its services. You cannot undo this."
            confirmLabel="Yes, remove branch"
            disabled={archive.isPending}
            onConfirm={() => archive.mutate()}
          />
        </div>
      )}
    </>
  );
}
