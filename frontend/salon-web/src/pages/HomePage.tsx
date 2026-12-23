import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from '../lib/api';

export function HomePage() {
  const health = useQuery({ queryKey: ['health'], queryFn: ({ signal }) => fetchHealth(signal), retry: false });

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-semibold text-slate-900">Salon Management Platform</h1>
      <p className="mt-3 text-slate-700">The project foundation is running. Salon features arrive in later phases.</p>

      <section aria-labelledby="status" className="mt-8 rounded-lg border border-slate-300 p-4">
        <h2 id="status" className="font-medium text-slate-900">
          API status
        </h2>
        <div role="status" className="mt-2 text-slate-700">
          {health.isFetching ? 'Checking…' : health.isSuccess ? 'Connected' : 'Cannot reach the API'}
        </div>
        {health.isError && !health.isFetching && (
          <button
            type="button"
            onClick={() => void health.refetch()}
            className="mt-3 min-h-11 rounded-md bg-slate-900 px-4 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Try again
          </button>
        )}
      </section>
    </main>
  );
}
