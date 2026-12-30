import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from 'react';
import { Link, type LinkProps } from 'react-router';

const APP_NAME = 'Salon Management Platform';

export function Page({ title, wide, children }: { title: string; wide?: boolean; children?: ReactNode }) {
  return (
    <main className={`mx-auto w-full px-4 text-slate-700 ${wide ? 'max-w-3xl py-6' : 'max-w-md py-10'}`}>
      <title>{title === APP_NAME ? APP_NAME : `${title} · ${APP_NAME}`}</title>
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-6 space-y-5">{children}</div>
    </main>
  );
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';
export const linkClass = `rounded-sm font-medium text-slate-900 underline underline-offset-4 ${FOCUS}`;

/** For links in the menu of a section. */
export const navLinkClass =
  'flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-1.5 text-slate-700 sm:px-2 hover:text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900 aria-[current=page]:border-slate-900 aria-[current=page]:font-semibold aria-[current=page]:text-slate-900';

const PRIMARY = 'bg-slate-900 text-white hover:bg-slate-700 disabled:bg-slate-500';
const SECONDARY = 'border border-slate-500 bg-white text-slate-900 hover:bg-slate-100 disabled:text-slate-500';
const buttonClass = (secondary?: boolean) =>
  `inline-flex min-h-11 items-center justify-center rounded-md px-4 font-medium disabled:cursor-not-allowed ${secondary ? SECONDARY : PRIMARY} ${FOCUS}`;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean };

export function Button({ className = '', secondary, ...props }: ButtonProps) {
  return <button type="button" {...props} className={`${buttonClass(secondary)} ${className}`} />;
}

export function ButtonLink({ secondary, ...props }: LinkProps & { secondary?: boolean }) {
  return <Link {...props} className={buttonClass(secondary)} />;
}

/** Asks once more before doing something that is hard to undo. */
export function ConfirmButton({ label, name, question, confirmLabel, onConfirm, disabled }: {
  label: string;
  /** For screen readers, when several buttons share a label. It should start with the label. */
  name?: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button secondary aria-label={name} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={question} className="space-y-3 rounded-md border border-slate-500 p-4">
      <p className="text-slate-900">{question}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          autoFocus
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
        <Button secondary onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** Labelled figures, such as counts and money. */
export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="text-lg font-semibold break-words text-slate-900 tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Asks for a line of text, such as a reason, before doing something. */
export function PromptButton({ label, name, field, hint, confirmLabel, maxLength = 500, onConfirm, disabled }: {
  label: string;
  /** For screen readers, when several buttons share a label. It should start with the label. */
  name?: string;
  field: string;
  hint?: string;
  confirmLabel: string;
  maxLength?: number;
  onConfirm: (text: string) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  if (text === null) {
    return (
      <Button secondary aria-label={name} disabled={disabled} onClick={() => setText('')}>
        {label}
      </Button>
    );
  }
  return (
    <form
      aria-label={name ?? label}
      className="w-full space-y-3 rounded-md border border-slate-500 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setText(null);
        onConfirm(text.trim());
      }}
    >
      <Field autoFocus label={field} hint={hint} maxLength={maxLength} value={text} onChange={(event) => setText(event.target.value)} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!text.trim()}>
          {confirmLabel}
        </Button>
        <Button secondary onClick={() => setText(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface Labelled {
  label: string;
  hint?: string;
  error?: string;
}

const controlClass = (error?: string) =>
  `mt-1 block min-h-11 w-full rounded-md border bg-white px-3 text-base text-slate-900 ${FOCUS} ${error ? 'border-red-700' : 'border-slate-500'}`;

/** Connects a label, hint and error to one form control. */
function Labelled({ label, hint, error, children }: Labelled & {
  children: (control: { id: string; className: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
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
      {children({
        id,
        className: controlClass(error),
        'aria-invalid': error ? true : undefined,
        'aria-describedby': described || undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function Field({ label, hint, error, ...props }: InputHTMLAttributes<HTMLInputElement> & Labelled) {
  return <Labelled {...{ label, hint, error }}>{(control) => <input {...props} {...control} />}</Labelled>;
}

export function TextArea({ label, hint, error, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & Labelled) {
  return (
    <Labelled {...{ label, hint, error }}>
      {(control) => <textarea rows={5} {...props} {...control} className={`${control.className} py-2`} />}
    </Labelled>
  );
}

export function Select({ label, hint, error, ...props }: SelectHTMLAttributes<HTMLSelectElement> & Labelled) {
  return <Labelled {...{ label, hint, error }}>{(control) => <select {...props} {...control} />}</Labelled>;
}

export function Checkbox({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-slate-900">
      <input type="checkbox" {...props} className={`size-5 shrink-0 accent-slate-900 ${FOCUS}`} />
      {label}
    </label>
  );
}

/** A titled group of controls that share one error message. */
export function FieldGroup({ legend, hint, error, children }: { legend: string; hint?: string; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <fieldset aria-describedby={error ? id : undefined}>
      <legend className="font-medium text-slate-900">{legend}</legend>
      {hint && <p className="text-sm text-slate-600">{hint}</p>}
      {children}
      {error && (
        <p id={id} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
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
