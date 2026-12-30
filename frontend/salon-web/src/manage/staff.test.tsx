import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TenantRole } from '../lib/api';
import { click, fail, type Handler, ok, start, type, user, visitor } from '../test/start';

const T = 'tenant-1';
const BASE = `/manage/${T}`;
const account = (role: TenantRole) => ({
  accessToken: 'token',
  user: { ...user, emailVerified: true, memberships: [{ tenantId: T, tenantName: 'Glow', tenantStatus: 'ACTIVE', roles: [role] }] },
});
const open = (path: string, api: Record<string, Handler[]>, role: TenantRole = 'SALON_OWNER') =>
  start(`${BASE}${path}`, { refresh: [ok(account(role))], ...api });
const page = (...items: object[]) => ok({ items, page: 1, pageSize: 100, total: items.length });

const branch = (id: string, name: string) => ({ id, name, address: '1 Main Street', city: name, phone: null, status: 'ACTIVE', openingHours: [] });
const colombo = branch('b1', 'Colombo');
const kandy = branch('b2', 'Kandy');
const employee = {
  id: 'e1',
  fullName: 'Kamal',
  jobTitle: null,
  phone: null,
  status: 'ACTIVE',
  isPublic: true,
  branchIds: ['b1', 'b2'],
  serviceIds: ['s1'],
  photo: null,
  account: null,
};
const schedule = { fullName: 'Kamal', timezone: 'Asia/Colombo', workingHours: [], leave: [] };
const BRANCHES = 'GET /branches?page=1&pageSize=100';
const SERVICES = 'GET /services?page=1&pageSize=100';
const details = {
  [BRANCHES]: [page(colombo, kandy)],
  [SERVICES]: [page({ id: 's1', name: 'Haircut' })],
  'GET /employees/e1': [ok(employee)],
  'GET /invitations': [ok([])],
};
const scheduleData = {
  [BRANCHES]: [page(colombo, kandy)],
  'GET /employees/e1': [ok(employee)],
  'GET /employees/e1/schedule': [ok(schedule)],
};
const sent = (calls: { path: string; body: unknown }[], path: string) => calls.find((c) => c.path === path)?.body;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('menu', () => {
  it.each([
    ['SALON_OWNER', ['Staff', 'Access'], ['My schedule']],
    ['SALON_MANAGER', ['Staff'], ['Access', 'My schedule']],
    ['EMPLOYEE', ['My schedule'], ['Staff', 'Access']],
  ] as const)('shows %s only the pages they can use', async (role, shown, hidden) => {
    open('/services', { 'GET /services?page=1&pageSize=20': [page()] }, role);
    await screen.findByText('No services yet.');
    for (const name of shown) expect(screen.getByRole('link', { name })).toBeTruthy();
    for (const name of hidden) expect(screen.queryByRole('link', { name })).toBeNull();
  });
});

describe('staff details', () => {
  it('adds a person, then opens their working hours', async () => {
    const { calls } = open('/staff/new', { ...details, ...scheduleData, 'POST /employees': [ok(employee)] });
    await screen.findByLabelText('Name');
    type('Name', 'Kamal');
    fireEvent.click(screen.getByLabelText('Kandy'));
    fireEvent.click(screen.getByLabelText('Haircut'));
    click('Save and add working hours');
    expect(await screen.findByRole('heading', { name: 'Working hours and leave' })).toBeTruthy();
    expect(sent(calls, 'POST /employees')).toMatchObject({ fullName: 'Kamal', branchIds: ['b2'], serviceIds: ['s1'], isPublic: true });
  });

  it('invites them to sign in', async () => {
    const invitation = { id: 'i1', email: 'kamal@salon.test', role: 'EMPLOYEE', employeeId: 'e1', expiresAt: '2999-01-01T00:00:00Z' };
    const { calls } = open('/staff/e1', { ...details, 'GET /invitations': [ok([]), ok([invitation])], 'POST /invitations': [ok(invitation)] });
    await screen.findByLabelText('Email');
    type('Email', 'kamal@salon.test');
    click('Send invitation');
    expect(await screen.findByText(/Invited, valid until/)).toBeTruthy();
    expect(sent(calls, 'POST /invitations')).toMatchObject({ email: 'kamal@salon.test', role: 'EMPLOYEE', employeeId: 'e1' });
  });

  it('does not offer a manager login controls', async () => {
    const { count } = open('/staff/e1', details, 'SALON_MANAGER');
    await screen.findByLabelText('Name');
    expect(screen.queryByRole('heading', { name: 'Login' })).toBeNull();
    expect(count('GET /invitations')).toBe(0);
  });
});

describe('photos', () => {
  const choose = (file: File) => fireEvent.change(screen.getByLabelText('Add a photo'), { target: { files: [file] } });
  const jpeg = new File(['photo'], 'me.jpg', { type: 'image/jpeg' });
  const upload = { 'POST /employees/e1/photo': [ok({ id: 'f1', uploadUrl: 'https://files.test/up' })] };

  it('sends the file to storage without credentials, then publishes it', async () => {
    const { calls } = open('/staff/e1', {
      ...details,
      'GET /employees/e1': [ok(employee), ok({ ...employee, photo: { id: 'f1', url: 'https://files.test/f1.webp' } })],
      ...upload,
      'PUT https://files.test/up': [ok()],
      'POST /employees/e1/photo/f1/complete': [ok({ id: 'f1', url: 'https://files.test/f1.webp' })],
    });
    await screen.findByLabelText('Add a photo');
    choose(jpeg);
    expect(await screen.findByRole('button', { name: 'Remove photo' })).toBeTruthy();
    const put = calls.find((c) => c.path.startsWith('PUT'));
    expect(put).toMatchObject({ body: jpeg, headers: { 'Content-Type': 'image/jpeg' } });
    expect(Object.keys(put!.headers)).toEqual(['Content-Type']);
  });

  it('explains a wrong file, and an upload that fails', async () => {
    const { count } = open('/staff/e1', { ...details, ...upload, 'PUT https://files.test/up': [() => new Response(null, { status: 500 })] });
    await screen.findByLabelText('Add a photo');
    choose(new File(['x'], 'x.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('Choose a JPEG, PNG or WebP image')).toBeTruthy();
    expect(count('POST /employees/e1/photo')).toBe(0);
    choose(jpeg);
    expect(await screen.findByText('The image could not be uploaded. Please try again.')).toBeTruthy();
    expect(count('POST /employees/e1/photo/f1/complete')).toBe(0);
  });
});

describe('working hours', () => {
  it('saves hours with a break at the chosen branch', async () => {
    const { calls } = open('/staff/e1/schedule', { ...scheduleData, 'PUT /employees/e1/schedule': [ok(schedule)] });
    fireEvent.click(await screen.findByRole('button', { name: 'Add hours on Tuesday' }));
    type('Tuesday branch', 'b2');
    type('Tuesday ends', '00:00');
    click('Add a break on Tuesday');
    type('Tuesday break starts', '12:00');
    click('Save working hours');
    expect(await screen.findByText('Enter both times for every period')).toBeTruthy();
    type('Tuesday break ends', '13:00');
    click('Save working hours');
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(sent(calls, 'PUT /employees/e1/schedule')).toEqual({
      workingHours: [{ branchId: 'b2', weekday: 2, starts: '09:00', ends: '24:00', breaks: [{ starts: '12:00', ends: '13:00' }] }],
    });
  });

  it('keeps unsaved hours when leave is added', async () => {
    const leave = { id: 'l1', startsAt: '2027-03-01T00:00', endsAt: '2027-03-06T00:00', reason: 'Trip' };
    const { calls } = open('/staff/e1/schedule', {
      ...scheduleData,
      'GET /employees/e1/schedule': [ok(schedule), ok({ ...schedule, leave: [leave] })],
      'POST /employees/e1/leave': [ok(schedule)],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add hours on Monday' }));
    type('First day', '2027-03-01');
    type('Last day', '2027-03-05');
    click('Add leave');
    expect(await screen.findByText('1 Mar 2027 to 5 Mar 2027')).toBeTruthy();
    expect(sent(calls, 'POST /employees/e1/leave')).toEqual({ startsAt: '2027-03-01T00:00', endsAt: '2027-03-06T00:00', reason: '' });
    expect(screen.getByLabelText<HTMLInputElement>('Monday starts').value).toBe('09:00');
  });

  it('checks the leave period', async () => {
    const { count } = open('/staff/e1/schedule', scheduleData);
    await screen.findByLabelText('First day');
    type('First day', '2027-03-05');
    type('Last day', '2027-03-01');
    click('Add leave');
    expect(await screen.findByText('The last day must not be before the first day')).toBeTruthy();
    expect(count('POST /employees/e1/leave')).toBe(0);
  });

  it('shows an employee their own schedule', async () => {
    const hours = [{ branchId: 'b1', weekday: 1, starts: '09:00', ends: '17:00', breaks: [{ starts: '12:00', ends: '13:00' }] }];
    open('/my-schedule', { 'GET /my-schedule': [ok({ ...schedule, workingHours: hours })], [BRANCHES]: [page(colombo)] }, 'EMPLOYEE');
    expect(await screen.findByText('09:00–17:00')).toBeTruthy();
    expect(screen.getByText('Break 12:00–13:00')).toBeTruthy();
    expect(screen.getAllByText('Not working')).toHaveLength(6);
  });
});

describe('access', () => {
  const manager = { id: 'm1', fullName: 'Ruwan', email: 'ruwan@salon.test', roles: ['SALON_MANAGER'], allBranches: true, branchIds: [] };
  const team = {
    [BRANCHES]: [page(colombo, kandy)],
    'GET /members?page=1&pageSize=20': [page(manager)],
    'GET /invitations': [ok([])],
  };

  it('limits a manager to one branch', async () => {
    const { calls } = open('/team', { ...team, 'PUT /members/m1/roles': [ok(manager)] });
    fireEvent.click(await screen.findByRole('button', { name: 'Change access for Ruwan' }));
    const form = within(screen.getByRole('form', { name: 'Access for Ruwan' }));
    fireEvent.click(form.getByLabelText('All branches'));
    click('Save access');
    expect(await form.findByText('Choose at least one branch')).toBeTruthy();
    fireEvent.click(form.getByLabelText('Kandy'));
    click('Save access');
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Access for Ruwan' })).toBeNull());
    expect(sent(calls, 'PUT /members/m1/roles')).toEqual({ roles: ['SALON_MANAGER'], allBranches: false, branchIds: ['b2'] });
  });

  it('invites a manager and shows why an invitation was refused', async () => {
    const { calls } = open('/team', {
      ...team,
      'POST /invitations': [fail(409, 'ALREADY_MEMBER', 'This person already has access.'), ok()],
    });
    const form = within(await screen.findByRole('form', { name: 'Invite a manager' }));
    type('Email', 'new@salon.test');
    fireEvent.click(form.getByLabelText('All branches'));
    click('Send invitation');
    expect(await screen.findByText('This person already has access.')).toBeTruthy();
    click('Send invitation');
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe(''));
    expect(sent(calls, 'POST /invitations')).toMatchObject({ email: 'new@salon.test', role: 'SALON_MANAGER', allBranches: true });
  });
});

describe('accepting an invitation', () => {
  const LINK = '/accept-invitation#token=secret';
  const preview = { 'POST /invitations/preview': [ok({ businessName: 'Glow', email: 'kamal@salon.test', role: 'EMPLOYEE' })] };
  const signedIn = (email: string) => ok({ ...account('EMPLOYEE'), user: { ...account('EMPLOYEE').user, email } });

  it('returns here after creating an account, then opens the business', async () => {
    const { calls } = start(LINK, {
      ...preview,
      refresh: [visitor, signedIn('kamal@salon.test')],
      register: [signedIn('kamal@salon.test')],
      'POST /invitations/accept': [ok({ tenantId: T })],
      'GET /salon/profile': [fail(500, 'X', 'Not needed here')],
    });
    fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    await screen.findByLabelText('Full name');
    type('Full name', 'Kamal');
    type('Email', 'kamal@salon.test');
    type('Password', 'a long password');
    click('Create account');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByRole('link', { name: 'My schedule' })).toBeTruthy();
    expect(sent(calls, 'POST /invitations/accept')).toEqual({ token: 'secret' });
  });

  it('asks a different account to sign out, and explains a dead link', async () => {
    start(LINK, { ...preview, refresh: [signedIn('other@salon.test')] });
    expect(await screen.findByText(/You are signed in as other@salon.test/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).toBeNull();
    cleanup();
    start(LINK, { refresh: [visitor], 'POST /invitations/preview': [fail(400, 'INVALID_LINK', 'This link has expired.')] });
    expect(await screen.findByText('This link has expired.')).toBeTruthy();
  });
});
