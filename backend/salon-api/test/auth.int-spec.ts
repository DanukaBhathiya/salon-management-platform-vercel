import { SignJWT, UnsecuredJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cookieOf, dataOf, errorOf, PASSWORD, startTestApp, type TestApp } from './harness.js';

const VERIFY = 'Confirm your email address';
const RESET = 'Reset your password';

describe('authentication', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(2);
  });
  beforeEach(() => t.resetRateLimits());
  afterAll(() => t?.close());

  const login = (email: string, password = PASSWORD) => t.post('/auth/login', { email, password });
  const refresh = (cookie: string) => t.post('/auth/refresh', {}, cookie);
  /** Moves past the window in which a double refresh is treated as harmless. */
  const expireGrace = () =>
    t.prisma.refreshToken.updateMany({ where: { usedAt: { not: null } }, data: { usedAt: new Date(Date.now() - 60_000) } });

  describe('registration', () => {
    it('signs the user in with a protected cookie and stores only hashes', async () => {
      const response = await t
        .post('/auth/register', { email: '  New.Owner@Salon.test ', password: PASSWORD, fullName: 'New Owner' })
        .expect(201);
      expect(dataOf(response)).toMatchObject({ user: { email: 'new.owner@salon.test', emailVerified: false, memberships: [] } });
      expect(response.headers['set-cookie']![0]).toMatch(/HttpOnly.*SameSite=Strict/);
      expect(response.text).not.toMatch(/passwordHash|argon2|refresh_token/);

      const user = await t.prisma.user.findUniqueOrThrow({
        where: { email: 'new.owner@salon.test' },
        include: { sessions: { include: { refreshTokens: true } } },
      });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      const raw = cookieOf(response).split('=')[1]!;
      expect(user.sessions[0]!.refreshTokens[0]!.tokenHash).not.toContain(raw);
    });

    it('rejects an email that differs only in letter case', async () => {
      const user = await t.register();
      const response = await t.post('/auth/register', { email: user.email.toUpperCase(), password: PASSWORD, fullName: 'Copy' });
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('EMAIL_ALREADY_REGISTERED');
    });

    it('refuses privileged fields', async () => {
      await t
        .post('/auth/register', { email: 'x@salon.test', password: PASSWORD, fullName: 'X', platformRole: 'SUPER_ADMIN' })
        .expect(400);
    });
  });

  describe('sign-in', () => {
    it('gives the same answer for a wrong password and an unknown email', async () => {
      const user = await t.register();
      const [wrong, unknown] = await Promise.all([login(user.email, 'wrong password'), login('nobody@salon.test')]);
      expect([wrong.status, unknown.status]).toEqual([401, 401]);
      expect([errorOf(wrong).code, errorOf(wrong).message]).toEqual([errorOf(unknown).code, errorOf(unknown).message]);
    });

    it('limits repeated attempts', async () => {
      const attempts = Array.from({ length: 12 }, () => login('target@salon.test', 'guess'));
      const statuses = (await Promise.all(attempts)).map((r) => r.status);
      expect(statuses.filter((s) => s === 401)).toHaveLength(10);
      expect(statuses.filter((s) => s === 429)).toHaveLength(2);
      const blocked = await login('TARGET@salon.test ', 'guess');
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('access tokens', () => {
    it('rejects missing, forged, unsigned and expired tokens', async () => {
      const user = await t.register();
      const session = await t.prisma.session.findFirstOrThrow({ where: { userId: user.id } });
      const build = (secret: string, expires: string) =>
        new SignJWT({ sid: session.id })
          .setProtectedHeader({ alg: 'HS256' })
          .setSubject(user.id)
          .setIssuer('salon-api')
          .setAudience('salon-web')
          .setExpirationTime(expires)
          .sign(new TextEncoder().encode(secret));
      const unsigned = new UnsecuredJWT({ sid: session.id })
        .setSubject(user.id)
        .setIssuer('salon-api')
        .setAudience('salon-web')
        .setExpirationTime('5m')
        .encode();
      const secret = process.env.JWT_ACCESS_SECRET!;

      await t.as({ token: await build(secret, '5m') }).get('/auth/me').expect(200);
      const bad = ['', 'garbage', unsigned, await build('another-secret-another-secret-xx', '5m'), await build(secret, '-1m')];
      for (const token of bad) await t.as({ token }).get('/auth/me').expect(401);
    });

    it('stops working as soon as the user is suspended', async () => {
      const user = await t.register();
      await t.prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
      await t.as(user).get('/auth/me').expect(401);
      await refresh(user.cookie).expect(401);
      expect(errorOf(await login(user.email).expect(403)).code).toBe('ACCOUNT_SUSPENDED');
      await login(user.email, 'wrong password').expect(401);
    });
  });

  describe('refresh tokens', () => {
    it('rotates on every use', async () => {
      const user = await t.register();
      const first = await refresh(user.cookie).expect(200);
      expect(cookieOf(first)).not.toBe(user.cookie);
      await refresh(cookieOf(first)).expect(200);
    });

    it('ends the whole session when a used token is replayed', async () => {
      const user = await t.register();
      const next = await refresh(user.cookie).expect(200);
      await expireGrace();

      await refresh(user.cookie).expect(401);
      await refresh(cookieOf(next)).expect(401);
      await t.as(user).get('/auth/me').expect(401);
      expect(await t.prisma.session.findFirstOrThrow({ where: { userId: user.id } })).toMatchObject({
        revocationReason: 'TOKEN_REUSE',
      });
      expect(await t.prisma.auditLog.count({ where: { actorUserId: user.id, action: 'session.token_reuse_detected' } })).toBe(1);
    });

    it('lets exactly one of several simultaneous refreshes win, and keeps the session', async () => {
      const user = await t.register();
      const responses = await Promise.all(Array.from({ length: 6 }, () => refresh(user.cookie)));
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409]);
      await refresh(cookieOf(responses.find((r) => r.status === 200)!)).expect(200);
    });

    it('rejects an expired session', async () => {
      const user = await t.register();
      await t.prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
      await refresh(user.cookie).expect(401);
      await t.as(user).get('/auth/me').expect(401);
    });

    it('ignores requests from other sites', async () => {
      const user = await t.register();
      for (const path of ['refresh', 'logout']) {
        await t.http().post(`/api/v1/auth/${path}`).set('Origin', 'https://evil.example').set('Cookie', user.cookie).expect(403);
      }
      await refresh(user.cookie).expect(200);
    });

    it('signs out at once', async () => {
      const user = await t.register();
      const response = await t.post('/auth/logout', {}, user.cookie).expect(200);
      expect(cookieOf(response)).toBe('refresh_token=');
      await t.as(user).get('/auth/me').expect(401);
      await refresh(user.cookie).expect(401);
    });
  });

  describe('account emails', () => {
    it('verifies an email address once', async () => {
      const user = await t.register();
      const token = await t.mailedToken(user.email, VERIFY);
      await t.post('/auth/reset-password', { token, password: 'a different password' }).expect(400);
      await t.post('/auth/verify', { token }).expect(200);
      expect(dataOf(await t.as(user).get('/auth/me'))).toMatchObject({ emailVerified: true });
      expect(errorOf(await t.post('/auth/verify', { token }).expect(400)).code).toBe('INVALID_OR_EXPIRED_TOKEN');
    });

    it('rejects an expired link', async () => {
      const user = await t.register();
      const token = await t.mailedToken(user.email, VERIFY);
      await t.prisma.actionToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
      await t.post('/auth/verify', { token }).expect(400);
    });

    it('resets a password once and ends every session', async () => {
      const user = await t.register();
      await t.post('/auth/forgot-password', { email: user.email }).expect(202);
      const token = await t.mailedToken(user.email, RESET);

      const attempts = await Promise.all(
        ['first new password', 'other new password'].map((password) => t.post('/auth/reset-password', { token, password })),
      );
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 400]);
      const winner = attempts[0]!.status === 200 ? 'first new password' : 'other new password';

      await t.as(user).get('/auth/me').expect(401);
      await refresh(user.cookie).expect(401);
      await login(user.email).expect(401);
      await login(user.email, winner).expect(200);
    });

    it('does not reveal whether an account exists', async () => {
      const user = await t.register();
      const [known, unknown] = await Promise.all([
        t.post('/auth/forgot-password', { email: user.email }),
        t.post('/auth/forgot-password', { email: 'stranger@salon.test' }),
      ]);
      const shape = ({ status, body }: typeof known) => ({ status, ...(body as object), timestamp: null });
      expect(shape(known)).toEqual(shape(unknown));
      await t.mailedToken(user.email, RESET);
      expect(await t.mailCount('stranger@salon.test')).toBe(0);
    });
  });

  it('changes a password, keeping this session and ending the others', async () => {
    const user = await t.register();
    const other = dataOf<{ accessToken: string }>(await login(user.email).expect(200));
    const change = (currentPassword: string) =>
      t.as(user).post('/auth/change-password').send({ currentPassword, newPassword: 'a brand new password' });

    expect(errorOf(await change('wrong password').expect(400)).code).toBe('INCORRECT_PASSWORD');
    await change(PASSWORD).expect(200);
    await t.as(user).get('/auth/me').expect(200);
    await t.as({ token: other.accessToken }).get('/auth/me').expect(401);
    await login(user.email, 'a brand new password').expect(200);
  });
});
