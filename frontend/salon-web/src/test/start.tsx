import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';
import '../admin/pages';
import '../manage/pages'; // Already loaded, so that no test waits for the first import.

export type Handler = (body: unknown) => Response;
export const user = { id: 'u1', email: 'owner@salon.test', fullName: 'Nimali', emailVerified: false, platformRole: null, memberships: [] };
export const ok = (data: unknown = null) => () => Response.json({ success: true, data });
export const fail = (status: number, code: string, message: string, errors: object[] = []) => () =>
  Response.json({ success: false, code, message, errors }, { status });
export const visitor = fail(401, 'SESSION_EXPIRED', 'Sign in to continue.');
export const session = ok({ accessToken: 'token', user });

/**
 * Answers are listed per request; the last one repeats. Keys are "refresh" for
 * POST /auth/refresh, and "GET /branches" for everything outside /auth.
 */
export function start(path: string, api: Record<string, Handler[]>) {
  const calls: { path: string; body: unknown; headers: Record<string, string>; tenantId?: string }[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const path = url.replace('/api/v1', '');
    const key = path.startsWith('/auth/') ? path.slice(6) : `${init.method} ${path}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : (init.body ?? undefined);
    const headers = init.headers as Record<string, string>;
    calls.push({ path: key, body, headers, tenantId: headers['X-Tenant-Id'] });
    const answers = api[key];
    if (!answers?.length) return Promise.reject(new Error(`Unexpected request: ${key}`));
    return Promise.resolve((answers.length > 1 ? answers.shift()! : answers[0]!)(body));
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, count: (key: string) => calls.filter((c) => c.path === key).length };
}
export const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
export const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
