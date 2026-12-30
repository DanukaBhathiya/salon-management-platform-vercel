import { useId, useState } from 'react';
import { FormError } from '../components/ui';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_MB = 10;

/** Checks the file early for a quick answer. The server checks the content itself. */
export function ImageUpload({ label, onUpload }: { label: string; onUpload: (file: File) => Promise<unknown> }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const choose = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    // Cleared so that the same file can be chosen again after an error.
    input.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('Choose a JPEG, PNG or WebP image');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Choose an image smaller than ${MAX_MB} MB`);
    setError(undefined);
    setBusy(true);
    try {
      await onUpload(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The image could not be uploaded. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        id={id}
        type="file"
        accept={TYPES.join(',')}
        disabled={busy}
        onChange={(e) => void choose(e.currentTarget)}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-slate-500 bg-white px-4 font-medium text-slate-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-slate-900 peer-disabled:cursor-not-allowed peer-disabled:text-slate-500 hover:bg-slate-100"
      >
        {label}
      </label>
      {busy && <p role="status">Uploading…</p>}
      <FormError message={error} />
    </div>
  );
}
