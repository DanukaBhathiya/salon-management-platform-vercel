import { useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { Button, ButtonLink, Checkbox, ConfirmButton, Field, FieldGroup, FormError, Page, Select } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { type Branch, type Employee, type Service } from './api';
import { Avatar } from './Avatar';
import { ImageUpload } from './ImageUpload';
import { QueryState } from './QueryState';
import { StaffLogin } from './StaffLogin';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter the name').max(120, 'Use at most 120 characters'),
  jobTitle: z.string().trim().max(80, 'Use at most 80 characters'),
  phone: z.string().trim(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  isPublic: z.boolean(),
  branchIds: z.array(z.string()),
  serviceIds: z.array(z.string()),
});

export function StaffFormPage() {
  const { id } = useParams();
  const { api, roles } = useBusiness();
  const data = useBusinessQuery(['employee-form', id], async () => {
    const [branches, services, employee] = await Promise.all([api.allBranches(), api.allServices(), id ? api.employee(id) : undefined]);
    return { branches, services, employee };
  });
  return (
    <Page wide title={id ? 'Staff details' : 'Add a staff member'}>
      <QueryState query={data}>
        {({ employee, ...options }) => (
          <>
            {employee && (
              <>
                <ButtonLink secondary to="schedule">
                  Working hours and leave
                </ButtonLink>
                <StaffPhoto employee={employee} />
              </>
            )}
            <StaffForm key={id} employee={employee} {...options} />
            {employee && roles.includes('SALON_OWNER') && <StaffLogin employee={employee} />}
            {employee && <RemoveStaff employee={employee} />}
          </>
        )}
      </QueryState>
    </Page>
  );
}

function StaffForm({ employee, branches, services }: { employee?: Employee; branches: Branch[]; services: Service[] }) {
  const { api, base } = useBusiness();
  const navigate = useNavigate();
  const save = useBusinessMutation((values: z.infer<typeof schema>) => api.saveEmployee(employee?.id, values));
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema,
    defaultValues: {
      fullName: employee?.fullName ?? '',
      jobTitle: employee?.jobTitle ?? '',
      phone: employee?.phone ?? '',
      status: employee?.status ?? 'ACTIVE',
      isPublic: employee?.isPublic ?? true,
      branchIds: employee?.branchIds ?? (branches.length === 1 ? [branches[0]!.id] : []),
      serviceIds: employee?.serviceIds ?? [],
    },
    onSubmit: async (values) => {
      const { id } = await save.mutateAsync(values);
      // A new person needs working hours next.
      await navigate(employee ? `${base}/staff` : `${base}/staff/${id}/schedule`);
    },
  });

  return (
    <form {...formProps} aria-label="Staff details" className="space-y-5">
      <FormError message={formError} />
      <Field label="Name" autoComplete="off" {...field('fullName')} />
      <Field label="Job title (optional)" hint="Customers will see this, for example Senior stylist." {...field('jobTitle')} />
      <Field label="Phone (optional)" type="tel" hint="Only for your business. Customers never see this." {...field('phone')} />
      <FieldGroup legend="Branches" hint="Taking someone off a branch also removes their working hours there." error={error('branchIds')}>
        {branches.length === 0 && <p>Add a branch first, then choose it here.</p>}
        {branches.map((branch) => (
          <Checkbox key={branch.id} label={branch.name} value={branch.id} {...form.register('branchIds')} />
        ))}
      </FieldGroup>
      <FieldGroup legend="Services they can do" error={error('serviceIds')}>
        {services.length === 0 && <p>Add a service first, then choose it here.</p>}
        <div className="grid sm:grid-cols-2">
          {services.map((service) => (
            <Checkbox key={service.id} label={service.name} value={service.id} {...form.register('serviceIds')} />
          ))}
        </div>
      </FieldGroup>
      <Select label="Status" hint="Inactive staff cannot be booked, and cannot sign in as employees." {...field('status')}>
        <option value="ACTIVE">Active</option>
        <option value="INACTIVE">Inactive</option>
      </Select>
      <Checkbox label="Show this person to customers" {...form.register('isPublic')} />
      <div className="flex gap-3">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Please wait…' : employee ? 'Save staff member' : 'Save and add working hours'}
        </Button>
        <ButtonLink secondary to={`${base}/staff`}>
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}

function StaffPhoto({ employee: { id, fullName, photo } }: { employee: Employee }) {
  const { api } = useBusiness();
  const upload = useBusinessMutation((file: File) => api.uploadPhoto(id, file));
  const remove = useBusinessMutation((fileId: string) => api.deletePhoto(id, fileId));
  return (
    <section aria-label="Photo" className="flex flex-wrap items-start gap-4">
      <Avatar name={fullName} url={photo?.url ?? null} />
      <ImageUpload label={photo ? 'Replace photo' : 'Add a photo'} onUpload={upload.mutateAsync} />
      {photo && (
        <ConfirmButton
          label="Remove photo"
          question="Remove this photo?"
          confirmLabel="Yes, remove photo"
          disabled={remove.isPending}
          onConfirm={() => remove.mutate(photo.id)}
        />
      )}
      <FormError message={remove.error?.message} />
    </section>
  );
}

function RemoveStaff({ employee }: { employee: Employee }) {
  const { api, base } = useBusiness();
  const navigate = useNavigate();
  const archive = useBusinessMutation(
    () => api.archiveEmployee(employee.id),
    () => navigate(`${base}/staff`),
  );
  return (
    <div className="space-y-3 border-t border-slate-300 pt-6">
      <FormError message={archive.error?.message} />
      <ConfirmButton
        label="Remove staff member"
        question={`Remove ${employee.fullName}? Their schedule and photo are removed, and an employee login stops working. You cannot undo this.`}
        confirmLabel="Yes, remove"
        disabled={archive.isPending}
        onConfirm={() => archive.mutate()}
      />
    </div>
  );
}
