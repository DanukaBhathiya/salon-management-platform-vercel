import { zodResolver } from '@hookform/resolvers/zod';
import { type HTMLInputAutoCompleteAttribute, type SyntheticEvent, useRef } from 'react';
import { type DefaultValues, type FieldValues, type Path, useForm } from 'react-hook-form';
import type { ZodType } from 'zod';
import { ApiError } from '../lib/api';
import { Button, Field, FormError } from './ui';

interface FieldConfig<T> {
  name: Path<T & FieldValues>;
  label: string;
  type?: 'text' | 'email' | 'password';
  hint?: string;
  autoComplete: HTMLInputAutoCompleteAttribute;
}

interface FormProps<T extends FieldValues> {
  schema: ZodType<T, T>;
  defaultValues: DefaultValues<T>;
  fields: FieldConfig<T>[];
  submitLabel: string;
  onSubmit: (values: T) => Promise<unknown>;
}

/** Validates in the browser, shows server errors by field, and blocks double submission. */
export function Form<T extends FieldValues>({ schema, defaultValues, fields, submitLabel, onSubmit }: FormProps<T>) {
  const form = useForm<T>({ resolver: zodResolver(schema), defaultValues });
  const { errors, isSubmitting } = form.formState;

  // State updates too late to stop a second submit in the same instant; a ref does not.
  const busy = useRef(false);
  const send = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      for (const { field, message } of known?.errors ?? []) {
        if (fields.some((f) => f.name === field)) form.setError(field as Path<T>, { message });
      }
      form.setError('root', { message: known?.message ?? 'Something went wrong. Please try again.' });
    }
  });

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    try {
      await send(event);
    } finally {
      busy.current = false;
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
      <FormError message={errors.root?.message} />
      {fields.map(({ name, ...field }) => (
        <Field
          key={name}
          {...field}
          {...form.register(name as Path<T>)}
          error={errors[name]?.message as string | undefined}
        />
      ))}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? 'Please wait…' : submitLabel}
      </Button>
    </form>
  );
}
