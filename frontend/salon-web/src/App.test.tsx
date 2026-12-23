import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const healthy = () => Promise.resolve(Response.json({ status: 'ok', timestamp: '2026-01-01T00:00:00Z' }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('shows a loading state, then the connected state', async () => {
    vi.stubGlobal('fetch', vi.fn(healthy));
    renderAt('/');
    expect(screen.getByText('Checking…')).toBeTruthy();
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  it('recovers from an error when the user retries', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(healthy));
    renderAt('/');
    expect(await screen.findByText('Cannot reach the API')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  it('shows a not-found page for unknown routes', () => {
    renderAt('/missing');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });
});
