import { zodResolver } from '@hookform/resolvers/zod';
import { type SyntheticEvent, useRef } from 'react';
import { type DefaultValues, type FieldValues, type Path, useForm } from 'react-hook-form';
import type { ZodType } from 'zod';
import { ApiError } from '../lib/api';

interface Options<T extends FieldValues> {
  schema: ZodType<T, T>;
  defaultValues: DefaultValues<T>;
  onSubmit: (values: T) => Promise<unknown>;
}

/** Validates in the browser, shows server errors by field, and blocks double submission. */
export function useApiForm<T extends FieldValues>({ schema, defaultValues, onSubmit }: Options<T>) {
  const form = useForm<T>({ resolver: zodResolver(schema), defaultValues });
  const { errors, isSubmitting } = form.formState;

  // State updates too late to stop a second submit in the same instant; a ref does not.
  const busy = useRef(false);
  const send = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      let other: string | undefined;
      for (const { field, message } of known?.errors ?? []) {
        // "openingHours.0.opens" is shown on the "openingHours" control.
        const name = field.split('.')[0]!;
        if (name in values) form.setError(name as Path<T>, { message });
        else other ??= message;
      }
      form.setError('root', { message: other ?? known?.message ?? 'Something went wrong. Please try again.' });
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

  return {
    form,
    submitting: isSubmitting,
    formError: errors.root?.message,
    formProps: { noValidate: true, onSubmit: (event: SyntheticEvent) => void submit(event) },
    /** Everything a labelled control needs. */
    field: (name: Path<T>, options?: Parameters<typeof form.register>[1]) => ({
      ...form.register(name, options),
      error: errorMessage(errors[name]),
    }),
    error: (name: Path<T>) => errorMessage(errors[name]),
  };
}

/** Lists report errors per item, so the first one found is shown. */
function errorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  if ('message' in error && typeof error.message === 'string') return error.message;
  for (const [key, value] of Object.entries(error)) {
    if (key === 'ref') continue;
    const nested = errorMessage(value);
    if (nested) return nested;
  }
  return undefined;
}
