/** Empty in development, where Vite proxies /api to the local server. */
const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export interface Health {
  status: 'ok' | 'unavailable';
  timestamp: string;
}

export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  const response = await fetch(`${baseUrl}/api/v1/health`, { signal });
  if (!response.ok) throw new Error(`Health check failed with status ${response.status}`);
  return (await response.json()) as Health;
}
