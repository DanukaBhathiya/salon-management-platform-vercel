import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { click, fail, ok, session, start, type } from '../test/start';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('explains why an account cannot be deleted yet, then deletes it', async () => {
  const { calls } = start('/account/delete', {
    refresh: [session],
    'delete-account': [fail(409, 'UPCOMING_APPOINTMENTS', 'You have upcoming bookings. Cancel them first.'), ok()],
  });
  await screen.findByLabelText('Password');
  click('Delete my account');
  expect(await screen.findByText('Enter your password')).toBeTruthy();
  type('Password', 'my password');
  click('Delete my account');
  expect(await screen.findByText('You have upcoming bookings. Cancel them first.')).toBeTruthy();
  click('Delete my account');
  expect(await screen.findByText('Your account and its personal data are deleted.')).toBeTruthy();
  expect(calls.at(-1)?.body).toEqual({ password: 'my password' });
});
