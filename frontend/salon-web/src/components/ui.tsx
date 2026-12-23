import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useId } from 'react';

const APP_NAME = 'Salon Management Platform';

export function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10 text-slate-700">
      <title>{title === APP_NAME ? APP_NAME : `${title} · ${APP_NAME}`}</title>
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-6 space-y-5">{children}</div>
    </main>
  );
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';
export const linkClass = `rounded-sm font-medium text-slate-900 underline underline-offset-4 ${FOCUS}`;

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 rounded-md bg-slate-900 px-4 font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500 ${FOCUS} ${className}`}
    />
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string };

export function Field({ label, hint, error, ...props }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className="block font-medium text-slate-900">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-slate-600">
          {hint}
        </p>
      )}
      <input
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={`mt-1 block min-h-11 w-full rounded-md border bg-white px-3 text-base text-slate-900 ${FOCUS} ${error ? 'border-red-700' : 'border-slate-500'}`}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border border-red-700 bg-red-50 p-3 text-red-800">
      {message}
    </p>
  );
}
