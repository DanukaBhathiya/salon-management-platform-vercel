/** Empty in development, where Vite proxies /api to the local server. */
const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export type TenantRole = 'SALON_OWNER' | 'SALON_MANAGER' | 'EMPLOYEE';

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  platformRole: 'SUPER_ADMIN' | null;
  memberships: {
    tenantId: string;
    tenantName: string;
    tenantStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
    roles: TenantRole[];
  }[];
}

interface AuthResult {
  accessToken: string;
  user: CurrentUser;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors: { field: string; message: string }[] = [],
  ) {
    super(message);
  }
}

// Kept in memory only, so injected scripts cannot read it from browser storage.
let accessToken: string | null = null;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Sends one request. Use "authorized" for signed-in ones. */
export async function send<T>(path: string, method: Method, body?: unknown, tenantId?: string, extraHeaders?: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
        ...extraHeaders,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }
  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; code: string; message: string; errors: { field: string; message: string }[] }
    | null;
  if (!payload) throw new ApiError(response.status, 'UNEXPECTED_RESPONSE', 'Something went wrong. Please try again.');
  if (!payload.success) throw new ApiError(response.status, payload.code, payload.message, payload.errors);
  return payload.data;
}

const signedIn = ({ accessToken: token, user }: AuthResult): CurrentUser => {
  accessToken = token;
  return user;
};

let refreshing: Promise<CurrentUser> | null = null;

/** Refresh tokens are single use, so only one refresh may run at a time across all tabs. */
export function restoreSession(): Promise<CurrentUser> {
  const refresh = async () => {
    const attempt = () => send<AuthResult>('/auth/refresh', 'POST');
    try {
      return signedIn(await attempt());
    } catch (error) {
      // Another tab got there first, and the browser now has its newer cookie.
      if (error instanceof ApiError && error.code === 'REFRESH_ALREADY_ROTATED') return signedIn(await attempt());
      throw error;
    }
  };
  // Older browsers have no Web Locks; the retry above covers them.
  const locks = navigator.locks as LockManager | undefined;
  refreshing ??= (locks ? locks.request('salon-session-refresh', refresh) : refresh()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** For signed-in requests: renews an expired access token once, then retries. */
export async function authorized<T>(path: string, method: Method, body?: unknown, tenantId?: string): Promise<T> {
  try {
    return await send<T>(path, method, body, tenantId);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    await restoreSession();
    return send<T>(path, method, body, tenantId);
  }
}

/** Sends a file to a signed storage address. Carries no credentials: the address is the permission. */
export async function sendFile(url: string, file: File): Promise<void> {
  const response = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }).catch(() => null);
  if (!response?.ok) throw new ApiError(response?.status ?? 0, 'UPLOAD_FAILED', 'The image could not be uploaded. Please try again.');
}

export const login = async (input: { email: string; password: string }) =>
  signedIn(await send<AuthResult>('/auth/login', 'POST', input));
export const register = async (input: { fullName: string; email: string; password: string }) =>
  signedIn(await send<AuthResult>('/auth/register', 'POST', input));
export const logout = async (): Promise<void> => {
  await send('/auth/logout', 'POST');
  accessToken = null;
};
export const deleteAccount = async (input: { password: string }): Promise<void> => {
  await authorized('/auth/delete-account', 'POST', input);
  accessToken = null;
};
export const verifyEmail = (token: string) => send<null>('/auth/verify', 'POST', { token });
export const forgotPassword = (input: { email: string }) => send<null>('/auth/forgot-password', 'POST', input);
export const resetPassword = (input: { token: string; password: string }) =>
  send<null>('/auth/reset-password', 'POST', input);
export const previewInvitation = (token: string) =>
  send<{ businessName: string; email: string; role: TenantRole }>('/invitations/preview', 'POST', { token });
export const resendVerification = () => authorized<null>('/auth/resend-verification', 'POST');
