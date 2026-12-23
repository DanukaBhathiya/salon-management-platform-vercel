import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-semibold text-slate-900">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-slate-900 underline">
        Go to the home page
      </Link>
    </main>
  );
}
