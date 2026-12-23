# Salon Management Platform — AI Coding Agent Brief

> **Purpose:** This document is the primary product, architecture, implementation, and delivery brief for building a production-oriented multi-tenant salon management SaaS platform.
>
> **Instruction to the AI coding agent:** Read this document fully before changing or creating code. Treat the decisions and constraints here as the source of truth. Implement in small, testable phases. Do not silently change the technology stack, tenancy model, business rules, or deployment target.
>
> **Stack revision:** The backend is Node.js + NestJS + TypeScript with Prisma, and files are stored in Supabase Storage. This replaces the earlier Java/Spring Boot and AWS S3 decisions.

---

## 1. Product overview

Build a cloud-based **Salon Management Platform and Online Appointment Booking SaaS** operated by a software company.

The platform will initially target businesses in **Sri Lanka**, including:

- Barber shops
- Hair salons
- Beauty salons
- Nail studios
- Bridal salons
- Spas and wellness businesses

The platform has two distinct customer groups:

1. **SaaS customers:** salon owners and salon businesses that subscribe to the platform.
2. **Booking customers:** people who discover salons and book appointments with them. They are customers of the salons, not the paying customers of the SaaS platform.

The software company owns and operates one central platform brand. Do not build white-label branding as a default feature.

### Product goals

- Let salon owners manage their salon operations online.
- Let the public discover salons, browse services, view availability, and book appointments.
- Give salon staff and managers role-appropriate tools.
- Give the platform operator a Super Admin console to manage tenants, plans, subscriptions, and platform operations.
- Support a configurable freemium business model.
- Keep the architecture affordable and straightforward to operate while allowing future growth.

### Core product principles

- Mobile-first, responsive user experience.
- Strong tenant data isolation.
- Secure authentication and authorization.
- Accurate, concurrency-safe appointment booking.
- Server-authoritative prices, durations, availability, and permissions.
- Maintainable modular monolith rather than premature microservices.
- Configuration-driven plans and feature entitlements.
- Production-ready error handling, logging, migrations, tests, and deployment documentation.

---

## 2. Non-negotiable product decisions

| Area | Decision |
|---|---|
| Initial market | Sri Lanka |
| Platform model | Multi-tenant SaaS |
| SaaS paying customer | Salon owner / salon business |
| Booking user | Salon's customer |
| Pricing | Freemium: Free, Pro, Business |
| Branding | One central software-company platform brand |
| Backend | Node.js (LTS) + NestJS + TypeScript |
| Frontend | React + TypeScript + Tailwind CSS |
| API deployment target | Vercel Functions (Node.js runtime) |
| Background worker deployment | Separate persistent Node.js container host; provider chosen in Phase 0 |
| Frontend deployment | Vercel |
| Database | Managed PostgreSQL; Supabase PostgreSQL is the preferred initial option |
| File storage | Supabase Storage, behind a `StorageProvider` interface; no AWS dependency |
| ORM | Prisma |
| Cache and queue | Redis + BullMQ |
| Architecture | Modular monolith |
| Tenant model | Shared application, shared PostgreSQL database/schema, tenant-scoped records |
| API prefix | `/api/v1` |
| Default currency | LKR, configurable |
| Default timezone | `Asia/Colombo`, with salon timezone configurable |
| Package manager | npm, with a committed lockfile |
| Database migrations | Prisma Migrate |
| API documentation | OpenAPI / Swagger (`@nestjs/swagger`) |
| Containerization | Docker for the worker, local dependencies, and API portability |

Do not replace NestJS with Next.js API routes, Supabase Edge Functions, or another backend framework.

---

## 3. Required technology stack

### Frontend

- React
- TypeScript
- Vite (unless an existing repository has a justified, documented alternative)
- Tailwind CSS
- React Router
- TanStack Query for server state
- React Hook Form
- Zod for client-side form validation
- A consistent accessible component system
- OpenAPI-generated API types/client where practical

The public salon discovery and booking experience, salon management portal, and Super Admin portal may be separate frontend applications or clearly separated route areas. Avoid unnecessary duplication. Start with a maintainable structure.

### Backend

- Node.js, using a current LTS version supported by Vercel; pin it in `package.json` `engines`
- NestJS
- TypeScript with `strict` enabled
- Prisma ORM and Prisma Migrate, pinned to version 7 (see `docs/ADR/0001-foundation-toolchain.md`)
- `class-validator` and `class-transformer` for DTO validation
- `@nestjs/swagger` for OpenAPI documentation
- `@nestjs/config` with environment validation at startup
- JWT-based authentication with refresh-token rotation
- Argon2 or BCrypt password hashing
- BullMQ for background jobs
- Structured JSON logging with correlation IDs
- Vitest and Supertest, with Testcontainers for PostgreSQL and Redis integration tests where feasible

Use a modular monolith with clear module boundaries. Do not split into microservices for the initial release. The API and worker are two entry points of the same codebase, not separate services with duplicated logic.

Supabase is used for managed PostgreSQL and file storage only. NestJS owns authentication and authorization; do not add Supabase Auth.

### Infrastructure and external services

- Vercel: frontend hosting and the NestJS HTTP API.
- Supabase PostgreSQL: managed database.
- Supabase Storage: salon logos, gallery images, staff photos, and other permitted uploads.
- Managed Redis: shared rate limiting, caching, and BullMQ queues.
- Persistent container host: the BullMQ worker.
- Email/SMS/WhatsApp: provider abstraction; do not assume any channel is free.
- GitHub Actions: CI/CD.
- Docker: worker image, local dependencies, and a portable API image.

### File storage without AWS

Use **Supabase Storage** initially. It keeps the database and files with one provider and needs no AWS account.

- Access storage only through a `StorageProvider` interface. Business modules must not import the Supabase SDK.
- Use a public bucket only for images intended for public salon pages, and a separate private bucket for everything else.
- Keep the Supabase secret/service key on the backend. Never send it to the browser.
- Upload directly from the browser to storage using a signed upload URL issued by the API, so files do not pass through a Vercel Function.
- Store the object key, tenant, content type, size, and status in PostgreSQL. Do not store image bytes in PostgreSQL or on a function's filesystem.
- Check current plan storage, egress, and file-size limits before launch.

**Alternative:** Cloudflare R2 if image traffic makes egress cost significant. It is S3-compatible without using AWS. Switching must require only a new `StorageProvider` implementation and an object migration.

### Important Vercel deployment constraint

The API runs as a Vercel Function, not a permanently running server. Before relying on a specific capability:

1. Check current official Vercel documentation and account availability.
2. Verify that a minimal NestJS application deploys and serves `GET /api/v1/health`.
3. Verify bundle size, request/response body size, duration, memory, concurrency, cold starts, regions, and logs.
4. Confirm the plan permits commercial use. Vercel's Hobby plan is for personal or non-commercial use, so budget for Pro before launch.
5. Record verified limits and deployment-specific configuration in `docs/DEPLOYMENT.md`.

Do not store durable state in process memory or on the function filesystem.

**Worker requirement:** BullMQ workers need a persistent process. Never start a BullMQ `Worker` inside the Vercel API. The API only adds jobs; the separately hosted worker processes them.

**Portability requirement:** The API must also run as a standard Node.js server in Docker, so it can move to another host without changing business logic.

If Vercel cannot satisfy a required production capability, do not silently weaken reliability. Keep the frontend on Vercel and document the smallest API hosting alternative, with the reason and trade-offs.

---

## 4. Architecture

### High-level architecture

```text
Public users / Salon owners / Staff / Super Admin
                         |
                         v
              React + TypeScript frontend
                       Vercel
                         |
                    HTTPS / JSON
                         |
                         v
              NestJS + TypeScript API
                  Vercel Functions
                         |
          +--------------+----------------+
          |              |                |
          v              v                v
     PostgreSQL       Storage           Redis
     (Supabase)      (Supabase)     cache / BullMQ
          ^                               |
          |                               v
          +--------------------- NestJS BullMQ worker
                                 persistent container
                                          |
                                          v
                                 Email / SMS providers
```

### Backend design

Use a modular monolith. Suggested source layout:

```text
src/
├── main.ts                 # HTTP API entry point
├── worker.ts               # BullMQ worker entry point
├── app.module.ts
├── worker.module.ts
├── config/
├── common/
│   ├── api/
│   ├── exceptions/
│   ├── guards/
│   ├── validation/
│   ├── logging/
│   └── utils/
├── prisma/
├── queue/
├── storage/
├── auth/
├── users/
├── tenants/
├── memberships/
├── salons/
├── branches/
├── service-catalog/
├── employees/
├── schedules/
├── customers/
├── appointments/
├── notifications/
├── subscriptions/
├── payments/
├── reviews/
├── reports/
├── audit/
└── admin/
```

Each module should own its domain logic and persistence concerns. Avoid one giant service class or controllers containing business logic.

### API conventions

- Base path: `/api/v1`
- JSON request/response bodies.
- Use DTOs; do not expose Prisma models directly.
- Validate all incoming data.
- Use consistent error response structures.
- Use pagination for potentially large collections.
- Use UTC instants for persisted appointment timestamps; render in the salon's configured timezone.
- Use UUID primary keys.
- Use idempotency protection for critical booking/payment operations where appropriate.
- Return HTTP `409 Conflict` for booking conflicts.
- Do not expose internal exception messages, stack traces, SQL, or secrets to clients.

Suggested response format:

```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": {},
  "timestamp": "2026-01-01T10:00:00Z"
}
```

Suggested error format:

```json
{
  "success": false,
  "code": "APPOINTMENT_SLOT_UNAVAILABLE",
  "message": "The selected appointment slot is no longer available.",
  "errors": [],
  "timestamp": "2026-01-01T10:00:00Z"
}
```

---

## 5. Multi-tenant design and isolation

This is a critical security requirement.

### Tenant model

- One application serves many salon businesses.
- All tenant-owned data lives in a shared PostgreSQL database/schema initially.
- Every tenant-owned business record must be associated with a `tenant_id`, directly or through a clearly enforced parent relationship.
- A user may belong to more than one tenant, so model memberships explicitly.
- A salon may have one or more branches depending on the subscription entitlement.
- Tenant-specific branding is limited to salon profile information shown on the public salon page; the platform itself retains its central brand.

### Required tenant security rules

1. Derive tenant context from the authenticated user's validated membership and selected tenant context.
2. Never trust an arbitrary `tenant_id` supplied by a browser as proof of access.
3. A public salon slug may identify a salon for public discovery, but it is not authorization.
4. Validate tenant ownership on every read, update, delete, export, report, and file operation.
5. Apply tenant scope to background jobs, notifications, caches, and scheduled tasks.
6. Ensure uploaded object keys and signed URLs cannot be used to access another tenant's private files.
7. Super Admin access must use a separate, explicit, audited authorization path.
8. Avoid cross-tenant data leakage in logs, error messages, search results, and analytics.
9. Add integration tests that attempt cross-tenant access using another tenant's IDs.
10. Consider PostgreSQL Row Level Security as an additional defence-in-depth layer, but do not treat it as a substitute for application authorization.

### Membership model

Use explicit tables such as:

- `users`
- `tenant_memberships`
- `membership_roles`

Do not assume one global tenant per user. A user may be a salon owner in one tenant and an employee in another, subject to role and membership rules.

---

## 6. User roles and permissions

Implement role-based access control (RBAC), with tenant and branch scope where relevant.

| Role | Scope | Main capabilities |
|---|---|---|
| `SUPER_ADMIN` | Platform-wide | Manage tenants, plans, subscriptions, platform settings, and audit records |
| `SALON_OWNER` | Tenant-wide | Manage salon, branches, staff, services, appointments, reports, and subscription |
| `SALON_MANAGER` | Assigned tenant/branch | Manage permitted salon operations and schedules |
| `EMPLOYEE` | Assigned branch and own schedule | View assigned appointments and manage permitted appointment actions |
| `CUSTOMER` | Own customer account and bookings | Discover salons, book, view, reschedule, or cancel according to policy |

Authorization must be enforced in the backend, not only by hiding frontend controls.

Create a permission matrix and tests for every sensitive operation.

---

## 7. Functional requirements and modules

### 7.1 Public website and salon discovery

Provide:

- Platform landing page.
- Salon search and listing.
- Search/filter by location, category, and relevant service.
- Public salon profile page.
- Salon gallery and contact details.
- Opening hours and branch locations.
- Services, prices, and estimated durations.
- Staff/stylist profiles where the salon chooses to publish them.
- Reviews and ratings, with moderation/reporting controls.
- Clear booking call to action.

Public endpoints must return only information explicitly marked as public.

### 7.2 Authentication and account management

Provide:

- Customer registration and login.
- Salon owner registration and onboarding.
- Employee invitation or account creation flow.
- Email or mobile verification through configurable providers.
- Login, logout, refresh, and account recovery.
- Password change/reset.
- Refresh-token rotation and revocation.
- Account status controls.
- Role and membership management.

Security requirements:

- Hash passwords with BCrypt or Argon2.
- Never store raw refresh tokens; store a secure hash or equivalent revocable token record.
- Use short-lived access tokens.
- Rotate refresh tokens and detect reuse where feasible.
- Rate-limit login, verification, password reset, and public booking endpoints.
- Do not log passwords, access tokens, refresh tokens, OTPs, or secrets.

### 7.3 Salon onboarding and profile

Salon owner onboarding should allow the owner to:

1. Create an account.
2. Create a salon/tenant.
3. Enter salon name, description, category, contact information, and address.
4. Set location and timezone.
5. Add opening hours.
6. Upload logo and gallery images.
7. Create services.
8. Add employees.
9. Configure employee schedules.
10. Preview and publish the public salon profile.

Validate required onboarding steps before publication.

### 7.4 Salon and branch management

- Create and update salon profile.
- Manage contact details and public visibility.
- Create branches according to plan entitlements.
- Configure branch addresses, contact details, hours, and timezone if supported.
- Assign employees and services to branches.
- Prevent branch access outside the user's assigned scope.

### 7.5 Service catalogue

Each service should support:

- Name and description.
- Category.
- Duration in minutes.
- Price and currency.
- Optional buffer time before/after.
- Active/inactive status.
- Branch availability.
- Assigned eligible employees.
- Public visibility.

Store money as `NUMERIC(12,2)` (or an explicitly justified precision) and never use floating-point types for money.

At booking time, the backend must reload the service and calculate price and duration. Never trust client-submitted price, duration, discount, or tenant ownership.

### 7.6 Employee management

- Add/invite employees.
- Assign employees to branches.
- Assign services employees can perform.
- Configure weekly working hours.
- Configure breaks.
- Configure leave and unavailable periods.
- Activate/deactivate employee accounts.
- Set role and branch permissions.
- Show employee appointment calendar.

### 7.7 Availability and appointment booking

This is a core module and must be implemented carefully.

Public booking flow:

1. Select a salon.
2. Select a branch if the salon has multiple branches.
3. Select one or more services.
4. Select a specific employee or “Any available employee”.
5. Select a date.
6. Retrieve available slots.
7. Enter customer details or sign in.
8. Confirm booking.
9. Display booking reference and confirmation state.

Availability calculation must consider:

- Branch operating hours.
- Employee working hours.
- Employee breaks.
- Employee leave.
- Existing active appointments.
- Service duration.
- Service buffer time.
- Employee-service eligibility.
- Branch/service eligibility.
- Salon booking rules and minimum notice.
- Configured timezone and daylight-saving rules where relevant.
- Any plan or operational limits that apply.

The server must recalculate the selected slot, service duration, price, and employee eligibility when the booking is submitted. Availability shown earlier in the browser is not a reservation.

#### Appointment statuses

Use a controlled state machine. Initial suggested statuses:

- `PENDING`
- `CONFIRMED`
- `CHECKED_IN`
- `IN_PROGRESS`
- `COMPLETED`
- `CANCELLED`
- `NO_SHOW`

Define allowed transitions and who may perform them. Record every transition in `appointment_status_history`, including actor, timestamp, and reason where applicable.

Support:

- Online customer booking.
- Manual booking by authorized salon staff.
- Confirmation.
- Rescheduling.
- Cancellation.
- Check-in.
- Start service.
- Complete service.
- Mark no-show.
- Appointment notes with appropriate privacy controls.

#### Prevent double booking

Do not rely only on a frontend availability check.

Use transaction-safe database enforcement. Use a PostgreSQL exclusion constraint with `tstzrange` and `btree_gist` for overlapping active bookings per employee, unless a documented evaluation finds a safer option. Prisma's schema language cannot express this constraint, so add it as raw SQL in a Prisma migration, and map its violation to the booking-conflict error. The exact implementation must correctly handle:

- Half-open intervals (`[start, end)`).
- Cancelled bookings.
- Employee assignment.
- “Any available employee” selection.
- Branch constraints.
- Concurrent booking requests.
- Booking expiry or pending confirmation rules, if introduced.

For “Any available employee”, choose an eligible employee on the server inside a safe transaction and enforce conflict protection. Retry a limited number of times if a concurrent booking wins the slot.

Return `409 Conflict` with a stable error code if the slot is no longer available.

Write concurrent integration tests that submit competing requests for the same employee/time slot and prove that no double booking is possible.

### 7.8 Customer management

Salon staff should be able to:

- View customers belonging to their tenant.
- View relevant booking and visit history.
- Search customers.
- Maintain permitted notes and preferences.
- View contact details according to role permissions.

Protect customer personal information. Avoid collecting unnecessary data. Do not expose one salon's customer records to another salon.

### 7.9 Notifications and reminders

Support configurable notification channels through provider interfaces:

- Email.
- SMS.
- WhatsApp in a later phase, subject to provider approval and cost.

Notification events may include:

- Booking created.
- Booking confirmed.
- Booking rescheduled.
- Booking cancelled.
- Appointment reminder.
- Appointment status changed.

Requirements:

- Send notifications asynchronously where possible.
- Use retry with backoff for transient failures.
- Use idempotency/deduplication keys to avoid duplicate reminders.
- Record delivery status and provider reference where available.
- Do not block a booking transaction on a slow third-party notification provider.
- Respect user consent and applicable communication rules.
- Do not assume SMS/WhatsApp delivery is free.
- Write the notification record in the same database transaction as the booking, then enqueue the BullMQ job after commit. PostgreSQL is the source of truth.
- Have the worker periodically find due notifications that were never enqueued, so a Redis outage or failed enqueue does not lose reminders.
- Recheck the appointment's current status and time immediately before sending a reminder.

Use BullMQ delayed jobs processed by the separately hosted worker for reminders. An in-memory timer or `@nestjs/schedule` cron job inside the Vercel API is not an acceptable production reminder solution.

### 7.10 Reports and dashboard

Salon dashboard:

- Today's appointments.
- Upcoming appointments.
- Completed appointments.
- Cancelled appointments.
- No-show appointments.
- Revenue summary.
- Popular services.
- Employee appointment performance.
- Customer retention indicators where enough data exists.

Provide daily, weekly, and monthly filters.

Clearly distinguish:
- Booking value / expected revenue.
- Actual collected revenue.

Do not label appointment booking value as collected revenue unless payment/collection records prove it.

### 7.11 Subscription and plan management

Plans:

- Free
- Pro
- Business

The Super Admin must be able to configure:

- Plan name and description.
- Price and billing interval.
- Currency.
- Trial availability and duration.
- Employee limits.
- Branch limits.
- Feature entitlements.
- Plan active/inactive status.

Suggested initial positioning (exact limits and prices remain configurable):

| Feature | Free | Pro | Business |
|---|---|---|---|
| Salon profile | Yes | Yes | Yes |
| Online booking | Basic | Yes | Yes |
| Services | Limited | Higher limit | Higher limit |
| Employees | Limited | Higher limit | Higher limit |
| Branches | One | Configurable | Multiple |
| Calendar | Basic | Advanced | Advanced |
| Reports | Basic | Advanced | Advanced |
| Notifications | Basic/configurable | Expanded | Expanded |
| Staff permissions | Basic | Expanded | Advanced |
| Analytics | Basic | Advanced | Advanced |
| Support | Standard | Standard/priority | Priority |

Do not hardcode commercial limits throughout the application. Implement a central feature-entitlement service that reads the active subscription and plan configuration.

Subscription rules:

- Preserve historical salon and appointment data after expiry or downgrade.
- Enforce entitlements on the backend.
- Give owners a clear upgrade path.
- Define grace-period and expired-account behaviour.
- Allow appropriate read/export access when a subscription expires.
- Record invoices and payment attempts.
- Keep payment provider integration behind an abstraction.
- Do not store card data.

The public booking customer should not pay the platform a booking fee by default. The salon owner is the SaaS subscriber.

### 7.12 Super Admin console

Super Admin functions:

- Platform overview/dashboard.
- Search and view tenants.
- Activate, suspend, or deactivate tenants with reason and audit record.
- View tenant plan and subscription state.
- Create/edit/activate plans.
- Configure feature limits and entitlements.
- View subscription and payment records.
- Platform-wide metrics.
- Manage platform settings.
- View audit records.
- Support operations with controlled access.

All privileged Super Admin actions must be authorized, logged, and auditable. Avoid unrestricted access to salon customer data.

---

## 8. Database design

Use PostgreSQL and Prisma Migrate. Design normalized relational tables with appropriate foreign keys, indexes, unique constraints, and check constraints. Use raw SQL in migrations for PostgreSQL features Prisma cannot express, and review every generated migration.

### Suggested logical tables

#### Identity and tenancy

- `users`
- `roles`
- `tenant_memberships`
- `membership_roles`
- `tenants`
- `tenant_domains` (only if needed)
- `tenant_settings`

#### Salon and operations

- `salons`
- `branches`
- `salon_categories`
- `salon_category_mapping`
- `service_categories`
- `services`
- `service_category_mapping`
- `employees`
- `employee_services`
- `employee_branches`
- `employee_working_hours`
- `employee_breaks`
- `employee_leaves`

#### Customers and appointments

- `customers`
- `appointments`
- `appointment_items`
- `appointment_status_history`
- `reviews`

#### SaaS billing

- `plans`
- `plan_features`
- `subscriptions`
- `subscription_invoices`
- `payments`

#### Platform operations

- `file_objects`
- `notifications`
- `notification_templates`
- `notification_delivery_attempts`
- `audit_logs`
- `system_settings`
- `idempotency_records` (where needed)

The final schema may add or adjust tables where a documented domain reason exists. Do not create every suggested table blindly if a simpler normalized design is better.

### Database conventions

- UUID primary keys.
- `TIMESTAMPTZ` for instants.
- `NUMERIC` for money.
- Store salon timezone as an IANA timezone ID, e.g. `Asia/Colombo`.
- Use `created_at`, `updated_at`, and, where appropriate, `created_by`, `updated_by`.
- Use explicit foreign keys and indexes.
- Add `tenant_id` to tenant-owned records and index it.
- Use unique constraints scoped to tenant where appropriate.
- Use versioned Prisma migrations. Run `prisma migrate deploy` in production; never use `prisma db push` or `prisma migrate dev` there.
- Use Prisma `Decimal` for money, and serialize it as a string in API responses.
- Do not delete historical financial or appointment records casually; use status changes or soft deletion where justified.

### Appointment snapshots

`appointment_items` should preserve a snapshot of the service name, unit price, currency, and duration at the time of booking. Later service edits must not rewrite historical appointment details.

### Indexes

At minimum, consider indexes for:

- Tenant-scoped lookups.
- Salon slug lookup.
- Branch lookup by tenant.
- Employee schedules by employee and date.
- Appointment lookup by tenant, branch, employee, start time, and status.
- Customer booking history.
- Subscription status and expiry.
- Notification due time and delivery status.

Use `EXPLAIN ANALYZE` for important queries as the product grows.

---

## 9. API outline

All endpoints use `/api/v1`.

### Authentication

```text
POST   /auth/register
POST   /auth/login
POST   /auth/refresh
POST   /auth/logout
POST   /auth/verify
POST   /auth/forgot-password
POST   /auth/reset-password
GET    /auth/me
```

### Public discovery and booking

```text
GET    /public/salons
GET    /public/salons/{slug}
GET    /public/salons/{slug}/branches
GET    /public/salons/{slug}/services
GET    /public/salons/{slug}/employees
GET    /public/salons/{slug}/availability
POST   /public/appointments
GET    /public/appointments/{bookingReference}
```

Public booking lookup must require an appropriately secure verification mechanism. Do not expose appointments by sequential IDs or guessable references.

### Customer

```text
GET    /customers/me
PUT    /customers/me
GET    /customers/me/appointments
GET    /customers/me/appointments/{id}
POST   /customers/me/appointments/{id}/cancel
POST   /customers/me/appointments/{id}/reschedule
```

### Salon and tenant operations

```text
GET    /salon/profile
PUT    /salon/profile

GET    /branches
POST   /branches
GET    /branches/{id}
PUT    /branches/{id}
DELETE /branches/{id}

GET    /services
POST   /services
GET    /services/{id}
PUT    /services/{id}
DELETE /services/{id}

GET    /employees
POST   /employees
GET    /employees/{id}
PUT    /employees/{id}
DELETE /employees/{id}

GET    /employees/{id}/schedule
PUT    /employees/{id}/schedule
POST   /employees/{id}/leave
GET    /appointments
GET    /appointments/{id}
POST   /appointments
POST   /appointments/{id}/confirm
POST   /appointments/{id}/check-in
POST   /appointments/{id}/start
POST   /appointments/{id}/complete
POST   /appointments/{id}/cancel
POST   /appointments/{id}/reschedule
POST   /appointments/{id}/no-show

GET    /customers
GET    /customers/{id}
GET    /reports/summary
GET    /reports/appointments
GET    /reports/revenue
GET    /subscription
GET    /subscription/invoices
POST   /subscription/upgrade
```

### Super Admin

```text
GET    /admin/dashboard
GET    /admin/tenants
GET    /admin/tenants/{id}
POST   /admin/tenants/{id}/activate
POST   /admin/tenants/{id}/suspend
GET    /admin/plans
POST   /admin/plans
PUT    /admin/plans/{id}
GET    /admin/subscriptions
GET    /admin/payments
GET    /admin/audit-logs
GET    /admin/settings
PUT    /admin/settings
```

This is an initial API outline, not a reason to create placeholder endpoints without working behaviour. Document request/response DTOs, validation, permissions, and error codes in OpenAPI.

---

## 10. Frontend pages and experiences

### Public

- Landing page.
- Salon search/results.
- Salon detail/profile.
- Branch selector.
- Service selector.
- Employee selector.
- Availability calendar/time-slot selector.
- Customer details/login.
- Booking confirmation.
- Login/register/account recovery.

### Customer portal

- Dashboard.
- Upcoming bookings.
- Booking history.
- Booking details.
- Reschedule/cancel.
- Profile and contact preferences.

### Salon owner/manager portal

- Dashboard.
- Salon profile.
- Branch management.
- Service catalogue.
- Employee management.
- Employee service assignments.
- Working hours, breaks, and leave.
- Appointment calendar.
- Appointment details and status actions.
- Customer management.
- Reports.
- Subscription and billing.

### Employee portal

- Employee dashboard.
- Assigned appointments.
- Daily/weekly schedule.
- Appointment details and permitted status updates.
- Availability/leave requests if enabled.

### Super Admin portal

- Platform dashboard.
- Tenant management.
- Plan and feature configuration.
- Subscription management.
- Payment/invoice records.
- Audit logs.
- Platform settings.

### UX requirements

- Mobile-first responsive layouts.
- Accessible forms and controls.
- Clear loading, empty, success, and error states.
- Confirm destructive actions.
- Display currency and timezone consistently.
- Prevent double submission of booking forms.
- Do not rely on frontend-only permission checks.
- Do not expose internal tenant IDs unnecessarily.
- Use server pagination for large lists.

---

## 11. Security requirements

Treat this as a commercial SaaS handling personal and business data.

- Enforce HTTPS.
- Use secure password hashing.
- Use short-lived access tokens and refresh-token rotation.
- Store refresh-token hashes, not raw tokens.
- Enforce backend RBAC and tenant authorization.
- Validate all request DTOs.
- Use parameterized database access through Prisma. Never pass user input to `$queryRawUnsafe` or `$executeRawUnsafe`.
- Disable the Supabase Data API if unused; otherwise enable restrictive Row Level Security on every exposed table. The browser must not bypass NestJS to reach the database.
- Protect against IDOR and cross-tenant access.
- Rate-limit authentication and public booking endpoints using shared Redis state, not per-instance memory.
- Apply secure CORS rules for known frontend origins.
- Configure CSRF appropriately for the chosen authentication/cookie strategy.
- Use secure, HttpOnly, SameSite cookies if refresh tokens are cookie-based.
- Secure file uploads: authorize the tenant before issuing a signed upload URL, generate object keys on the server, and allow only approved content types and sizes. After upload, verify the actual size and file signature before marking the file usable, and delete rejected or abandoned objects.
- Use signed, short-lived storage URLs for private objects.
- Never put secrets in Git or frontend environment variables.
- Use managed secrets/environment configuration.
- Avoid sensitive information in logs.
- Add audit logging for privileged and important business actions.
- Verify payment webhooks with provider signatures if payments are added.
- Define data retention, account deletion, and privacy workflows.
- Back up the database and test restore procedures.
- Add dependency vulnerability checks, and container checks for Docker images, to CI.

### Required security tests

- User from tenant A cannot access tenant B salon, branch, service, employee, customer, appointment, report, or file.
- Employee cannot perform owner-only actions.
- Customer cannot view another customer's bookings.
- Public endpoints expose only public fields.
- Suspended/expired tenants are restricted according to defined policy.
- Refresh-token reuse/revocation is handled safely.
- Concurrent booking requests cannot create overlapping employee appointments.

---

## 12. Vercel and worker deployment requirements

### API on Vercel

- Deploy NestJS using Vercel's currently documented NestJS support.
- Keep startup light and reuse the Prisma client across invocations.
- Keep long-running work out of requests; enqueue it.
- Choose a function region close to the Supabase database region.
- Provide a lightweight health endpoint.

### Worker container

Create a production-ready multi-stage Dockerfile that can run either the API or the worker entry point.

- Install from the lockfile with `npm ci`, and generate the Prisma client during the build.
- Run on a minimal supported Node.js LTS image as a non-root user.
- Exclude development dependencies from the runtime image.
- Handle SIGTERM: stop taking jobs, finish active work, then close Redis and database connections.
- Restart automatically on failure and expose a health signal suited to the chosen host.
- Do not bake credentials into the image or write durable data to local disk.

### Runtime configuration

Use environment variables or the platform's secret management for values such as:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=
DIRECT_URL=
JWT_ACCESS_SECRET=
TRUST_PROXY_HOPS=
REDIS_URL=
STORAGE_PROVIDER=supabase
SUPABASE_URL=
SUPABASE_SECRET_KEY=
STORAGE_PUBLIC_BUCKET=
STORAGE_PRIVATE_BUCKET=
FRONTEND_ORIGIN=
SMTP_URL=
MAIL_FROM=
WEB_APP_URL=
```

Never commit real values. Give the API and worker only the secrets each needs.

For PostgreSQL:
- Use TLS.
- Use the Supabase transaction-mode pooler for the Vercel API (`DATABASE_URL`), and a direct or session-mode connection for migrations (`DIRECT_URL`). Follow the current Prisma and Supabase guidance for the pinned Prisma version.
- Set pool sizes from the database connection limit and the expected number of API and worker instances.
- Test connection behaviour under scale-out and cold starts.
- Run `prisma migrate deploy` once in a controlled CI/CD step, never at application startup.

For Redis:
- Confirm the provider supports BullMQ's required commands, blocking connections, and Redis version.
- Use the `noeviction` policy for BullMQ data. Use a separate instance if caching needs eviction.
- Use TLS, and check pricing against BullMQ's continuous polling.

### Deployment verification checklist

Before production launch, verify and document:

- Vercel plan, commercial-use terms, and cost at expected usage.
- NestJS deployment, routing, bundle size, and cold starts.
- Function duration, memory, concurrency, and request/body size limits.
- Database connection impact under scale-out.
- Network access from the API and worker to Supabase and Redis.
- Direct browser uploads to Supabase Storage, including CORS and file limits.
- Secret injection, logging, and observability.
- Worker restart, graceful shutdown, and job recovery.
- Region selection and latency to the database.
- Database backups, plus a separate backup approach for stored files.

Do not claim a feature is supported until verified against current official documentation and a deployment test.

### Background jobs

- Jobs must be idempotent, tenant-scoped, and safe to retry.
- Configure attempts, exponential backoff, timeouts, and failed-job retention.
- Put record IDs in job payloads, not personal data or secrets.
- Alert on failed jobs, queue delay, and worker downtime.

If a persistent worker is not affordable at first, a managed background-job service may replace BullMQ. Record that change in an ADR.

### Deployment portability

The API must be deployable outside Vercel using the same codebase and Dockerfile. Keep provider-specific configuration isolated from business logic.

---

## 13. Local development and repository structure

Recommended repository:

```text
salon-management-platform/
├── frontend/
│   ├── salon-web/
│   └── admin-web/                 # Optional separate app; avoid duplication
├── backend/
│   └── salon-api/
│       ├── src/
│       │   ├── main.ts
│       │   └── worker.ts
│       ├── prisma/
│       │   ├── schema.prisma
│       │   ├── migrations/
│       │   └── seed.ts            # Development only
│       ├── test/
│       ├── package.json
│       ├── package-lock.json
│       ├── tsconfig.json
│       └── Dockerfile
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── SECURITY.md
│   ├── DEPLOYMENT.md
│   ├── ROADMAP.md
│   └── ADR/
├── .github/
│   └── workflows/
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

Use Docker Compose for local PostgreSQL and Redis. Use a separate development Supabase project, or the Supabase CLI, for storage work. Keep production credentials out of Compose files and Git.

Provide:
- One-command or clearly documented local setup.
- Database migrations.
- Safe development seed data only where useful.
- Build and test commands.
- API documentation access instructions.
- Troubleshooting guidance.

Do not create fake production records or rely on hardcoded mock responses. If sample data is needed for local development, isolate it in explicit development-only seed scripts.

---

## 14. Testing strategy

### Backend

- Unit tests for domain/business logic.
- Repository tests.
- PostgreSQL integration tests.
- API/controller tests.
- Authentication and authorization tests.
- Tenant isolation tests.
- Appointment availability tests.
- Concurrent booking tests.
- Subscription entitlement tests.
- Notification idempotency/retry tests.
- File upload authorization tests.

### Frontend

- Component tests for critical flows.
- Form validation tests.
- Authentication/route permission tests.
- Booking journey tests.
- Responsive smoke tests.
- End-to-end tests for owner onboarding and appointment booking.

### Critical acceptance scenarios

1. A salon owner can register and create a salon.
2. The owner can add services, employees, schedules, and branches within plan limits.
3. A public user can discover a published salon and book an available appointment.
4. The server calculates the final booking price and duration.
5. Two simultaneous requests cannot book the same employee's overlapping time.
6. A customer can view only their own bookings.
7. A salon tenant can access only its own records.
8. A salon employee can access only permitted branch and appointment data.
9. A salon owner can see reports for their own tenant.
10. Super Admin can configure plan features and limits.
11. Backend entitlement checks prevent exceeding plan limits.
12. Expired subscriptions follow the defined grace/expiry policy without deleting historical records.
13. Notifications are retried safely and are not duplicated.
14. The API runs successfully on Vercel, and the production worker image starts and processes jobs in its verified target environment.
15. The application remains usable if a notification provider is temporarily unavailable.

---

## 15. Implementation roadmap

Build incrementally. Do not try to implement the entire platform in one large code-generation step.

### Phase 0 — Repository and technical validation

- Inspect the existing repository before changing it.
- Confirm toolchain versions.
- Create the repository structure.
- Create backend and frontend skeletons.
- Create the Dockerfile and local Compose setup for PostgreSQL and Redis.
- Prove the NestJS API and worker run locally.
- Validate the current Vercel NestJS deployment path with a minimal HTTP health endpoint.
- Verify Supabase PostgreSQL connectivity, Prisma pooling, and the migration connection.
- Compare worker and Redis hosting options, then recommend one of each.
- Document deployment findings and limitations.

**Exit criteria:** frontend, API, and worker skeletons run locally; the Docker image builds; deployment feasibility and constraints are documented.

### Phase 1 — Foundation and security

- Common API response/error handling.
- Logging and correlation IDs.
- Expanded Prisma schema and initial domain migrations.
- User authentication.
- Refresh-token lifecycle.
- Roles and memberships.
- Tenant context and authorization.
- Tenant isolation integration tests.
- OpenAPI documentation.
- CI build/test workflow.

**Exit criteria:** secure authentication works and cross-tenant access tests pass.

### Phase 2 — Salon operations

- Salon onboarding.
- Salon profile and public publication.
- Branch management.
- Service catalogue.
- Employee management.
- Employee-service assignments.
- Working hours, breaks, and leave.
- Supabase Storage upload integration.

**Exit criteria:** an owner can configure a salon and staff availability.

### Phase 3 — Appointment engine

- Public salon discovery.
- Service and employee selection.
- Availability calculation.
- Safe appointment creation.
- Double-booking prevention.
- Manual staff bookings.
- Confirmation, reschedule, cancellation, check-in, completion, and no-show.
- Appointment status history.
- Customer booking views.

**Exit criteria:** end-to-end booking works and concurrency tests prove no double booking.

### Phase 4 — Business management

- Customer management.
- Calendar views.
- Dashboard.
- Reports.
- Notification provider abstraction.
- Durable reminder processing.
- Audit events.

**Exit criteria:** salon staff can operate daily appointments and owners can review business activity.

### Phase 5 — SaaS administration and billing

- Super Admin portal.
- Tenant management.
- Plan/feature configuration.
- Entitlement service.
- Subscription lifecycle.
- Invoice/payment records.
- Payment gateway integration only after provider and business requirements are confirmed.

**Exit criteria:** Super Admin can manage tenants and plans; backend enforces subscription entitlements.

### Phase 6 — Production readiness

- Security review.
- Tenant isolation review.
- Performance and concurrency tests.
- Database backup/restore test.
- Observability and alerts.
- CI/CD.
- Vercel deployment validation.
- Worker/scheduler validation.
- UAT and production runbook.

**Exit criteria:** production deployment, recovery, monitoring, and operational procedures are documented and tested.

A rough initial delivery estimate is 9–13 focused development weeks for a small capable team, depending on scope, integrations, design maturity, and testing depth. Do not promise this estimate as a fixed delivery commitment.

---

## 16. Coding standards and AI agent working rules

1. **Inspect before editing.** Check existing files, conventions, dependencies, and repository state before making changes.
2. **Do not overwrite working code unnecessarily.** Make focused, reviewable changes.
3. **Use NestJS and strict TypeScript.** Do not change the backend framework. Avoid `any`.
4. **Use Prisma and npm.** Keep dependencies minimal and justified.
5. **Use constructor injection.** Avoid field injection.
6. **Separate layers.** Controllers handle HTTP; services handle use cases/business rules; Prisma access stays in the persistence layer.
7. **Use DTOs.** Do not return Prisma models from public APIs.
8. **Validate input.** Use a global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, and `transform`, plus domain-level checks.
9. **Handle errors consistently.** Use centralized exception handling and stable error codes.
10. **Add useful logs.** Include correlation/request identifiers, but never log secrets or sensitive personal data.
11. **Use transactions deliberately.** Especially for booking, subscription, and payment workflows.
12. **Avoid N+1 queries.** Inspect query behaviour and use projections/fetch strategies deliberately.
13. **Write tests with each feature.** Do not defer all testing until the end.
14. **No fake implementations.** Do not leave critical features as hardcoded success responses, TODOs, or in-memory mock logic.
15. **No insecure shortcuts.** Never trust tenant IDs, prices, durations, roles, or appointment status supplied by the client.
16. **No production secrets in Git.**
17. **No premature microservices.**
18. **No unverified Vercel assumptions.** Check current official docs and run deployment tests.
19. **Document meaningful decisions.** Add an ADR when changing an important architecture decision.
20. **Keep the project runnable.** After each phase, provide exact commands to build, test, and run it.

### Required response after each implementation task

When completing a task, report:

- What was implemented.
- Important files created or changed.
- Database migrations added.
- API endpoints added or changed.
- Tests executed and their results.
- Commands to run locally.
- Configuration/environment variables required.
- Known limitations or remaining work.

Do not claim tests passed unless they were actually executed successfully.

---

## 17. First task for the AI coding agent

Start with **Phase 0 only**.

1. Inspect the repository and summarize its current state.
2. Identify missing tools or configuration.
3. Propose the exact initial folder structure.
4. Create the NestJS / TypeScript backend skeleton with separate API and worker entry points.
5. Create the React / TypeScript frontend skeleton.
6. Add a minimal health endpoint such as `GET /api/v1/health`.
7. Add a production-oriented multi-stage Dockerfile that can run the API or worker.
8. Add local Docker Compose configuration for PostgreSQL and Redis.
9. Add `.env.example` with placeholders only.
10. Add a minimal Prisma schema and initial migration.
11. Build and run the API and worker containers locally.
12. Verify the health endpoint, and verify that the worker processes a test job.
13. Investigate and document current Vercel NestJS requirements and limits, plus worker and Redis hosting options. Do not deploy real secrets or production data.
14. Report results and wait for approval before starting Phase 1.

**Do not implement the full application in the first task.** Establish a clean, verified foundation first.

---

## 18. Definition of done

A feature is not complete merely because its UI or endpoint exists. It is complete when:

- Business rules are implemented on the backend.
- Authentication, authorization, and tenant scope are enforced.
- Input validation and consistent errors exist.
- Database migrations are included where required.
- Relevant tests pass.
- API documentation is updated.
- UI has loading, empty, success, and error states where relevant.
- Logs and audit records are appropriate.
- No secrets or sensitive data are exposed.
- The feature is documented sufficiently for another developer to run and maintain it.

---

## 19. Final instruction

Build this as a maintainable, secure commercial SaaS product—not a demo or a collection of disconnected CRUD screens.

Prioritize in this order:

1. Correct tenant isolation and security.
2. Correct appointment availability and double-booking prevention.
3. Reliable salon operations.
4. Configurable subscription entitlements.
5. User experience and reporting.
6. Deployment portability and operational reliability.

Keep **React + TypeScript** and the **NestJS API on Vercel**, with **Supabase PostgreSQL, Prisma, and Supabase Storage**. Run **BullMQ workers in a separate persistent process** backed by managed Redis. Validate current platform capabilities before depending on them, and preserve the ability to move the API, worker, or file storage to another provider if required.
