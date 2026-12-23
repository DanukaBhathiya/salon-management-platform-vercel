import { useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { Button, ButtonLink, Checkbox, ConfirmButton, Field, FieldGroup, FormError, Page, Select, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { type Branch, canManage, type Category, type Service } from './api';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const minutes = (min: number, max: number) =>
  z
    .number('Enter a whole number of minutes')
    .int('Enter a whole number of minutes')
    .min(min, `Use at least ${min} minutes`)
    .max(max, `Use at most ${max} minutes`);
const schema = z.object({
  name: z.string().trim().min(1, 'Enter the service name').max(120, 'Use at most 120 characters'),
  description: z.string().trim().max(1000, 'Use at most 1000 characters'),
  categoryId: z.string(),
  durationMinutes: minutes(5, 720),
  bufferBeforeMinutes: minutes(0, 240),
  bufferAfterMinutes: minutes(0, 240),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount such as 2500 or 2500.50'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  isPublic: z.boolean(),
  branchIds: z.array(z.string()),
});

export function ServiceFormPage() {
  const { id } = useParams();
  const { api } = useBusiness();
  const options = useBusinessQuery(['service-form', id], async () => {
    const [branches, categories, tenant, service] = await Promise.all([
      api.allBranches(),
      api.categories(),
      api.tenant(),
      id ? api.service(id) : undefined,
    ]);
    return { branches, categories, currency: tenant.currency, service };
  });
  return (
    <Page wide title={id ? 'Service details' : 'Add a service'}>
      <QueryState query={options}>{(data) => <ServiceForm key={id} {...data} />}</QueryState>
    </Page>
  );
}

interface FormProps {
  branches: Branch[];
  categories: Category[];
  currency: string;
  service?: Service;
}

function ServiceForm({ branches, categories, currency, service }: FormProps) {
  const { api, base, roles } = useBusiness();
  const navigate = useNavigate();
  const back = () => navigate(`${base}/services`);
  const save = useBusinessMutation((values: z.infer<typeof schema>) => api.saveService(service?.id, values), back);
  const archive = useBusinessMutation(() => api.archiveService(service!.id), back);
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema,
    defaultValues: {
      name: service?.name ?? '',
      description: service?.description ?? '',
      categoryId: service?.category?.id ?? '',
      durationMinutes: service?.durationMinutes ?? 30,
      bufferBeforeMinutes: service?.bufferBeforeMinutes ?? 0,
      bufferAfterMinutes: service?.bufferAfterMinutes ?? 0,
      price: service?.price ?? '',
      status: service?.status ?? 'ACTIVE',
      isPublic: service?.isPublic ?? true,
      branchIds: service?.branchIds ?? branches.map((b) => b.id),
    },
    onSubmit: save.mutateAsync,
  });
  const editable = canManage(roles, 'services');
  const number = { valueAsNumber: true };

  return (
    <>
      <form {...formProps}>
        <fieldset disabled={!editable} className="space-y-5">
          <FormError message={formError} />
          <Field label="Service name" {...field('name')} />
          <TextArea label="Description (optional)" rows={3} {...field('description')} />
          <Select label="Category" {...field('categoryId')}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Field label={`Price (${currency})`} inputMode="decimal" {...field('price')} />
          <Field label="Duration (minutes)" type="number" inputMode="numeric" {...field('durationMinutes', number)} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Time before (minutes)"
              hint="Kept free to prepare."
              type="number"
              inputMode="numeric"
              {...field('bufferBeforeMinutes', number)}
            />
            <Field
              label="Time after (minutes)"
              hint="Kept free to clean up."
              type="number"
              inputMode="numeric"
              {...field('bufferAfterMinutes', number)}
            />
          </div>
          <FieldGroup legend="Offered at" error={error('branchIds')}>
            {branches.length === 0 && <p>Add a branch first, then choose it here.</p>}
            {branches.map((branch) => (
              <Checkbox key={branch.id} label={branch.name} value={branch.id} {...form.register('branchIds')} />
            ))}
          </FieldGroup>
          <Select label="Status" {...field('status')}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
          <Checkbox label="Show this service to customers" {...form.register('isPublic')} />
          <div className="flex gap-3">
            {editable && (
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Please wait…' : 'Save service'}
              </Button>
            )}
            <ButtonLink secondary to={`${base}/services`}>
              {editable ? 'Cancel' : 'Back'}
            </ButtonLink>
          </div>
        </fieldset>
      </form>
      {service && editable && (
        <div className="space-y-3 border-t border-slate-300 pt-6">
          <FormError message={archive.error?.message} />
          <ConfirmButton
            label="Remove service"
            question="Remove this service? You cannot undo this."
            confirmLabel="Yes, remove service"
            disabled={archive.isPending}
            onConfirm={() => archive.mutate()}
          />
        </div>
      )}
    </>
  );
}
