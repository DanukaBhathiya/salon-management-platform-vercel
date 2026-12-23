import type { HTMLInputAutoCompleteAttribute } from 'react';
import type { DefaultValues, FieldValues, Path } from 'react-hook-form';
import type { ZodType } from 'zod';
import { Button, Field, FormError } from './ui';
import { useApiForm } from './useApiForm';

interface FormProps<T extends FieldValues> {
  schema: ZodType<T, T>;
  defaultValues: DefaultValues<T>;
  fields: {
    name: Path<T>;
    label: string;
    type?: 'text' | 'email' | 'password';
    hint?: string;
    autoComplete: HTMLInputAutoCompleteAttribute;
  }[];
  submitLabel: string;
  onSubmit: (values: T) => Promise<unknown>;
}

/** A simple form of text fields. */
export function Form<T extends FieldValues>({ fields, submitLabel, ...options }: FormProps<T>) {
  const { formProps, formError, field, submitting } = useApiForm(options);
  return (
    <form {...formProps} className="space-y-5">
      <FormError message={formError} />
      {fields.map(({ name, ...props }) => (
        <Field key={name} {...props} {...field(name)} />
      ))}
      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? 'Please wait…' : submitLabel}
      </Button>
    </form>
  );
}
