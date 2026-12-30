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
- **CSRF:** only `refresh` and `logout` rely on the cookie. They, sign-in and registration also check the `Origin` header.

Registration says when an email address already has an account. That is a deliberate usability choice,
limited by rate limiting. Sign-in and password reset do not reveal it.

## Tenant isolation

1. The browser sends `X-Tenant-Id` to select a business. It is never proof of access.
2. `AccessGuard` loads the user's active membership of that tenant, and creates the `TenantContext`.
3. Services take the `TenantContext` and include its `tenantId` in every query.

Branches, services, staff, schedules, invitations, files, customers and appointments are linked by `(tenant_id, id)` pairs, so PostgreSQL also refuses a
link between two tenants, even if a service forgets to check.

A tenant that does not exist and one you do not belong to give the same answer. A record in another
tenant gives `404`.

**Adding an endpoint:** give it `@Public()`, `@PublicOrSignedIn()`, `@SignedIn()`, `@SuperAdmin()` or `@RequirePermission(...)`. A route with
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
| `employee:read`, `employee:manage` | Yes | Yes | No |
| `schedule:read-own` | Yes | Yes | Yes |
| `appointment:read`, `appointment:progress` | Yes | Yes | Own appointments |
| `appointment:manage` | Yes | Yes | No |
| `customer:read`, `customer:manage`, `report:read` | Yes | Yes | No |
| `audit:read`, `subscription:manage`, `customer:erase` | Yes | No | No |

- The matrix is defined in `backend/salon-api/src/access/permissions.ts` and tested.
- A business always keeps at least one owner.
- `SUPER_ADMIN` gives no access to tenant endpoints. See below.
- Any user can be a booking customer, so `CUSTOMER` is not a stored role.

### Super Admins

- The role is given and taken away with `npm run admin -- grant|revoke <email>`, which needs database access.
  No endpoint can do it. The account needs a confirmed email address.
- The role is read from the database on every request, so taking it away works at once.
- The console shows a business's name, owners, plan, invoices and totals. It never shows its customers or appointments.
- Every change is in the audit log, with a reason where it affects one business. The business sees the change in
  its own log as made by "Platform support", without the reason.
- Plan limits are checked by the API. See [ADR 5](ADR/0005-plans-and-subscriptions.md).
- Payments are recorded by hand with a bank reference. No card data is accepted or stored.

### Branch limits

- An owner can limit a manager to certain branches. Owners are never limited, and employees see only
  the branches they work at.
- A limited manager sees records linked to at least one of their branches, but can change only those
  whose branches are all theirs. Service categories belong to the whole business, so they cannot edit them.
- If every allowed branch is removed, the manager sees none, not all.
- Making a staff member inactive blocks an employee-only login immediately. Removing them ends it.

## Bookings

- **Public endpoints** show published salons of active businesses only, and only fields meant for the
  public. They are limited per IP address.
- **Prices, durations, status and tenant** always come from the server. A request containing them is refused.
- **Guests** open their booking with a secret link. The reference alone gives no access, and a wrong
  reference and a wrong secret give the same answer. The secret is computed from `BOOKING_LINK_SECRET`,
  not stored, and is sent in a header, never in a logged address. Anyone holding the link can cancel or move the booking.
- **Signed-in customers** can open only their own bookings. A guest who types someone else's phone number
  does not get linked to that person's customer record. Nor is a booking made by staff linked to an account.
- **Employees** see the customer's name for their own appointments, but not the phone number or email.
- **Staff notes** are never sent to customers.
- `appointment_status_history` records every change with its actor, and is append only.

See [ADR 3](ADR/0003-booking.md) for how double booking is prevented.

## Customer records and messages

- Owners and managers see customers. A manager limited to some branches sees only people who booked there,
  and only those appointments. Employees see names on their own appointments, and no contact details.
- Notes about customers are never shown to the customer or copied to the audit log.
- Queue jobs hold a notification ID only. The address is read when sending. Attempts store an error code,
  not the provider's message, which can contain addresses.
- A guest's email holds their secret booking link, so anyone who can read that email can change the booking.
- Someone can enter another person's email address when booking. That person then gets the messages for that
  booking, which say how to cancel it. Rate limits restrict this, and
  there is a daily limit per booking and per business. See [ADR 6](ADR/0006-production-readiness.md).
- Reminders are optional for each booking. The other messages are about the booking itself.

## Invitations

- Only an owner can invite, and only as manager or employee. An owner role is given to an existing member.
- A link works once, for 7 days, and only for an account with the invited email address. Sending it
  again or cancelling it stops the earlier link.
- Accepting also confirms the email address, because the link was sent there.

## Images

1. The API checks access, type (JPEG, PNG, WebP) and size (10 MB), creates the file name itself, and
   returns an upload address that works for 2 hours.
2. The browser sends the file straight to a **private** bucket.
3. The API reads it, checks its real content, and makes a new WebP copy without location or camera
   data. Only that copy goes to the **public** bucket.

Files that are not images are deleted. The worker removes abandoned and deleted files every hour.
The storage secret key stays on the server. Published images can be opened by anyone with the address.

## Logs and audit

- Every response has an `X-Request-Id`, which appears in logs, errors and audit records.
- Request logs hold the method, path, status, duration, and user and tenant IDs. They leave out query
  strings, headers and bodies.
- The reason for a staff member's leave is not copied to the audit log.
- Owners can read their business's audit log. Customers' own changes to bookings are in the appointment's history instead.
- `audit_logs` is append only, enforced by a database trigger.

## Known gaps

- Guests are not asked to prove that a phone number is theirs, so false bookings are limited only by rate limits.
- No multi-factor sign-in, **including for Super Admins**, and no check against leaked passwords.
- The code was reviewed, but nobody has done a penetration test.

What is stored about people, and how it is removed, is in [PRIVACY.md](PRIVACY.md).
