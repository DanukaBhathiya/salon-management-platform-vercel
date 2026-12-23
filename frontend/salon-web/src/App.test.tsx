import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

type Handler = (body: unknown) => Response;
const user = { id: 'u1', email: 'owner@salon.test', fullName: 'Nimali', emailVerified: false, platformRole: null, memberships: [] };
const ok = (data: unknown = null) => () => Response.json({ success: true, data });
const fail = (status: number, code: string, message: string, errors: object[] = []) => () =>
  Response.json({ success: false, code, message, errors }, { status });
const visitor = fail(401, 'SESSION_EXPIRED', 'Sign in to continue.');
const session = ok({ accessToken: 'token', user });

/** Each path takes a list of answers; the last one repeats. */
function start(path: string, api: Record<string, Handler[]>) {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = url.replace('/api/v1/auth/', '');
    const body: unknown = init.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ path: key, body });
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
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('sign-in', () => {
  it('sends visitors from a protected page to sign in, then back again', async () => {
    const { calls } = start('/account', { refresh: [visitor], login: [session] });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    type('Email', ' owner@salon.test ');
    type('Password', 'a password');
    click('Sign in');
    expect(await screen.findByRole('heading', { name: 'Your account' })).toBeTruthy();
    expect(calls.at(-1)?.body).toEqual({ email: 'owner@salon.test', password: 'a password' });
  });

  it('checks the form before sending it, and links errors to their fields', async () => {
    const { count } = start('/login', { refresh: [visitor] });
    click('Sign in');
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(count('login')).toBe(0);
  });

  it('shows server errors and prevents double submission', async () => {
    const { count } = start('/login', { refresh: [visitor], login: [fail(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.')] });
    type('Email', 'owner@salon.test');
    type('Password', 'wrong');
    const form = screen.getByRole('button', { name: 'Sign in' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect((await screen.findByRole('alert')).textContent).toBe('The email or password is incorrect.');
    expect(count('login')).toBe(1);
  });

  it('retries once when another tab has just refreshed the session', async () => {
    const { count } = start('/account', { refresh: [fail(409, 'REFRESH_ALREADY_ROTATED', 'Try again.'), session] });
    expect(await screen.findByText(/owner@salon.test/)).toBeTruthy();
    expect(count('refresh')).toBe(2);
  });

  it('offers a retry instead of signing out when the server is unavailable', async () => {
    start('/account', { refresh: [fail(503, 'SERVICE_UNAVAILABLE', 'Please try again in a moment.'), session] });
    expect(await screen.findByText('Please try again in a moment.')).toBeTruthy();
    click('Try again');
    expect(await screen.findByRole('heading', { name: 'Your account' })).toBeTruthy();
  });
});

describe('registration', () => {
  it('shows a server error beside its field', async () => {
    start('/register', {
      refresh: [visitor],
      register: [fail(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', [{ field: 'email', message: 'Address not accepted' }])],
    });
    type('Full name', 'Nimali');
    type('Email', 'owner@salon.test');
    type('Password', 'a long password');
    click('Create account');
    expect(await screen.findByText('Address not accepted')).toBeTruthy();
  });
});

describe('account', () => {
  it('renews an expired access token without interrupting the user', async () => {
    const { count } = start('/account', {
      refresh: [session],
      'resend-verification': [fail(401, 'UNAUTHENTICATED', 'Sign in to continue.'), ok()],
    });
    await screen.findByRole('heading', { name: 'Your account' });
    click('Send a new link');
    expect(await screen.findByText('We have sent a new link.')).toBeTruthy();
    expect(count('refresh')).toBe(2);
  });

  it('signs out', async () => {
    start('/account', { refresh: [session], logout: [ok()] });
    await screen.findByRole('heading', { name: 'Your account' });
    click('Sign out');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  });
});

describe('email links', () => {
  it('confirms an email only after a click', async () => {
    const { calls, count } = start('/verify-email#token=abc', { refresh: [visitor], verify: [ok()] });
    await waitFor(() => expect(count('refresh')).toBe(1));
    expect(count('verify')).toBe(0);
    click('Confirm email address');
    expect(await screen.findByRole('heading', { name: 'Email confirmed' })).toBeTruthy();
    expect(calls.find((c) => c.path === 'verify')?.body).toEqual({ token: 'abc' });
  });

  it('resets a password', async () => {
    const { calls } = start('/reset-password#token=abc', { refresh: [visitor], 'reset-password': [ok()] });
    type('New password', 'a new password');
    click('Change password');
    expect(await screen.findByRole('heading', { name: 'Password changed' })).toBeTruthy();
    expect(calls.at(-1)?.body).toEqual({ token: 'abc', password: 'a new password' });
  });

  it('explains an incomplete link', () => {
    start('/reset-password', { refresh: [visitor] });
    expect(screen.getByRole('alert').textContent).toMatch(/incomplete/);
  });

  it('gives the same message for any address when a reset is requested', async () => {
    start('/forgot-password', { refresh: [visitor], 'forgot-password': [ok()] });
    type('Email', 'anyone@salon.test');
    click('Send link');
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy();
  });
});

it('shows a not-found page for unknown routes', () => {
  start('/missing', { refresh: [visitor] });
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
});
