import { z } from 'zod';
import { Button, ButtonLink, ConfirmButton, Field, FormError, Page } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { canManage, type Category } from './api';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const schema = z.object({ name: z.string().trim().min(1, 'Enter the category name').max(80, 'Use at most 80 characters') });

export function CategoriesPage() {
  const { api, base, roles } = useBusiness();
  const categories = useBusinessQuery(['categories'], api.categories);
  const editable = canManage(roles, 'services');

  return (
    <Page wide title="Service categories">
      <p>Group your services, for example Hair, Nails or Bridal.</p>
      <QueryState query={categories}>
        {(data) => (
          <ul className="divide-y divide-slate-300">
            {data.length === 0 && <li>No categories yet.</li>}
            {data.map((category) => (
              <li key={category.id} className="space-y-3 py-4">
                {editable ? <CategoryRow category={category} /> : category.name}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {editable && <CategoryForm />}
      <ButtonLink secondary to={`${base}/services`}>
        Back to services
      </ButtonLink>
    </Page>
  );
}

function CategoryRow({ category }: { category: Category }) {
  const { api } = useBusiness();
  const remove = useBusinessMutation(() => api.deleteCategory(category.id));
  return (
    <>
      <CategoryForm category={category} />
      <FormError message={remove.error?.message} />
      <ConfirmButton
        label={`Delete ${category.name}`}
        question={`Delete ${category.name}? Its services are kept, without a category.`}
        confirmLabel="Yes, delete"
        disabled={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function CategoryForm({ category }: { category?: Category }) {
  const { api } = useBusiness();
  const save = useBusinessMutation((name: string) => api.saveCategory(category?.id, name));
  const { form, formProps, field, formError, error, submitting } = useApiForm({
    schema,
    defaultValues: { name: category?.name ?? '' },
    onSubmit: async ({ name }) => {
      await save.mutateAsync(name);
      form.reset({ name: category ? name : '' });
    },
  });
  return (
    <form {...formProps} aria-label={category ? `Rename ${category.name}` : 'Add a category'} className="space-y-3">
      {!error('name') && <FormError message={formError} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <Field label={category ? 'Category name' : 'New category'} {...field('name')} />
        </div>
        <Button type="submit" secondary={Boolean(category)} disabled={submitting}>
          {category ? 'Rename' : 'Add category'}
        </Button>
      </div>
    </form>
  );
}
