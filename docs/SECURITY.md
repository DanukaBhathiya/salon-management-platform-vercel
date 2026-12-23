# Security

## Sign-in

| Item | Design |
|---|---|
| Passwords | Argon2id, 10 to 128 characters |
| Access token | JWT, 15 minutes, held in browser memory only |
| Refresh token | Random, single use, stored as a hash, sent in an `HttpOnly`, `SameSite=Strict` cookie |
| Session | Ends 30 days after sign-in |

- **Revocation is immediate.** Every signed-in request checks the session and user in the database.
- **Reusing an old refresh token ends the session**, because it suggests theft. A reuse within 10
  seconds returns `409` instead, since two browser tabs can refresh at the same moment.
- **Changing a password** ends all other sessions. Resetting it ends every session.
- **Email links** work once, for 24 hours (verification) or 30 minutes (reset). The worker creates the
  token, so the raw value is never stored in PostgreSQL or Redis.
- **Rate limits** are counted in Redis. If Redis is down, limited endpoints return `503` rather than
  accept unlimited attempts. Signed-in users can keep working.
- **CSRF:** only `refresh` and `logout` rely on the cookie, and both also check the `Origin` header.

Registration says when an email address already has an account. That is a deliberate usability choice,
limited by rate limiting. Sign-in and password reset do not reveal it.

## Tenant isolation

1. The browser sends `X-Tenant-Id` to select a business. It is never proof of access.
2. `AccessGuard` loads the user's active membership of that tenant, and creates the `TenantContext`.
3. Services take the `TenantContext` and include its `tenantId` in every query.

Branches, services and categories are linked by `(tenant_id, id)` pairs, so PostgreSQL also refuses a
link between two tenants, even if a service forgets to check.

A tenant that does not exist and one you do not belong to give the same answer. A record in another
tenant gives `404`.

**Adding an endpoint:** give it `@Public()`, `@SignedIn()` or `@RequirePermission(...)`. A route with
none of them is refused. The isolation tests read the OpenAPI document, so they check new routes
automatically, but add a test for access by record ID.

Row Level Security is enabled without policies. This blocks the Supabase Data API; it does not
restrict the API itself, which connects as the table owner.

## Permissions

| Permission | Owner | Manager | Employee |
|---|---|---|---|
| `tenant:read` | Yes | Yes | Yes |
| `tenant:update` | Yes | No | No |
| `member:read` | Yes | Yes | No |
| `member:manage` | Yes | No | No |
| `salon:read` | Yes | Yes | Yes |
| `salon:update`, `salon:publish` | Yes | No | No |
| `branch:read` | Yes | Yes | Yes |
| `branch:manage` | Yes | No | No |
| `service:read` | Yes | Yes | Yes |
| `service:manage` | Yes | Yes | No |

- The matrix is defined in `backend/salon-api/src/access/permissions.ts` and tested.
- A business always keeps at least one owner.
- `SUPER_ADMIN` gives no access to tenant endpoints. Its own audited endpoints come in Phase 5.
- Any user can be a booking customer, so `CUSTOMER` is not a stored role.
- Roles apply to the whole business. Limiting a manager to certain branches is not built yet.

## Logs and audit

- Every response has an `X-Request-Id`, which appears in logs, errors and audit records.
- Request logs hold the method, path, status, duration, and user and tenant IDs. They leave out query
  strings, headers and bodies.
- `audit_logs` is append only, enforced by a database trigger.

## Known gaps

- No multi-factor sign-in, and no check against leaked passwords.
- Expired sessions and tokens are not deleted yet.
- CI checks dependencies for vulnerabilities, but does not scan the container image.
