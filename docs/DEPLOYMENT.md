# Deployment findings

Researched from provider documentation on 2026-12-23. **Nothing has been deployed yet.**
Prices exclude tax and overages. Recheck limits and prices before launch.

## Recommended setup

| Part | Choice | Approximate monthly cost |
|---|---|---|
| Web app and API | Vercel Pro, region `sin1` | $20 |
| Database and files | Supabase Pro, Singapore `ap-southeast-1` | $25 |
| Worker | Railway Hobby, Singapore | $5 |
| Redis | Upstash Fixed 250 MB, Singapore | $10 |
| **Total** | | **about $60** |

Use Singapore for everything: Vercel and Supabase also offer Mumbai, but none of the
worker hosts compared (Railway, Render, Fly.io) lists it. Railway describes Hobby as for
solo developers and side projects; confirm that commercial use is allowed. Its Pro plan is $20.

Free plans suit development only. Vercel Hobby is limited to personal or non-commercial
use, and Supabase Free pauses after a week of inactivity and has no automatic backups.

**Alternative worker host:** [Vercel Daemons](https://vercel.com/docs/daemons) (public beta)
are always-on containers that support BullMQ, from roughly $15 a month for memory plus CPU.
Reconsider them once they leave beta.

## Vercel

Create two Vercel projects from this repository, with root directories
`frontend/salon-web` and `backend/salon-api`.

- [NestJS](https://vercel.com/docs/frameworks/backend/nestjs) is detected from `src/main.ts`
  and becomes one Function that uses the normal `app.listen()`.
- `backend/salon-api/vercel.json` sets the build command and region. The default region is
  `iad1` (US), which would be far from the database.
- Set `VITE_API_BASE_URL` in the web project to the API origin, and `FRONTEND_ORIGIN` in the
  API project to the web origin.
- Set `TRUST_PROXY_HOPS=1` in the API project. Otherwise every visitor shares one rate limit.
- **Use a shared parent domain**, such as `app.example.com` and `api.example.com`. The sign-in
  cookie is `SameSite=Strict`, so staying signed in does not work between two `*.vercel.app` addresses.
- Node.js 24 is supported and is the project's minimum version.

| [Limit](https://vercel.com/docs/functions/limitations) | Pro |
|---|---|
| Duration | 300 s default, 800 s maximum |
| Memory / CPU | Up to 4 GB / 2 vCPU |
| Bundle | 250 MB |
| Request and response body | 4.5 MB (streamed responses are exempt) |

Files must therefore upload directly from the browser to storage.

## Supabase

| Use | [Connection](https://supabase.com/docs/guides/database/connecting-to-postgres) |
|---|---|
| API on Vercel, `DATABASE_URL` | Transaction pooler, port 6543, with `?pgbouncer=true` |
| Worker, `DATABASE_URL` | Session pooler, port 5432 |
| Migrations, `DIRECT_URL` | Session pooler, or direct connection, port 5432 |

- The direct connection is IPv6-only without a paid add-on, so prefer the session pooler in CI.
- The smallest compute sizes allow 60 direct connections and 200 pooler clients. Set
  `DATABASE_POOL_MAX` with the expected number of instances in mind.
- Do not set a statement name generator on the Prisma adapter: the transaction pooler does
  not support named prepared statements.
- [Backups](https://supabase.com/docs/guides/platform/backups) on Pro are daily, kept for 7
  days, and **do not include Storage files**. Those need a separate backup.
- [Storage](https://supabase.com/docs/guides/storage): set `STORAGE_URL` to `https://<project>.supabase.co/storage/v1` and
  `STORAGE_SECRET_KEY` to a secret key on the API and the worker. Leave `STORAGE_BROWSER_URL` unset.
  Run `npm run storage:setup` once per environment to create the buckets.
- Phase 3 needs the [`btree_gist`](https://supabase.com/docs/guides/database/extensions) extension, which the migration enables.
- Set `BOOKING_LINK_SECRET` to the same random value on the API and the worker. Changing it breaks the links of
  earlier guest bookings.
- Disable the Data API, because the browser must only use the NestJS API.

## Redis

BullMQ [needs](https://docs.bullmq.io/guide/going-to-production) Redis 6.2 or later and the
`noeviction` policy. Upstash's Fixed plan is recommended over pay-as-you-go because
[idle BullMQ workers keep sending commands](https://upstash.com/docs/redis/integrations/bullmq).
Use a `rediss://` URL so traffic is encrypted.

## Email

The worker sends account and booking emails over SMTP, so any provider with SMTP works. A provider has not been
chosen. Set `SMTP_URL`, `MAIL_FROM` and `WEB_APP_URL` on the worker only (links in emails use `WEB_APP_URL`), and set up SPF and DKIM for
the sending domain.

## Release order

1. Run `npm run db:migrate:deploy` once with `DIRECT_URL` set, from CI.
2. Deploy the worker using `backend/salon-api/Dockerfile` with the command `node dist/worker.js`.
3. Deploy the API, then the web app.

Never run migrations when the API or worker starts. [RUNBOOK.md](RUNBOOK.md) has the full steps, and what to do
when something goes wrong. Test with [UAT.md](UAT.md) before launch.

## Before the first salon

1. Register your own account in the web app and confirm the email address.
2. With `DATABASE_URL` set, run `node dist/admin/super-admin.js grant <email>` from `backend/salon-api`, or in the worker container.
3. In `/admin/settings`, enter how salons pay you. Paid plans cannot be ordered before that.
4. In `/admin/plans`, check the free plan's limits, set the real prices and limits of the others, then offer them.

## Verified locally

- A backup of 640,000 appointments was saved, restored into an empty database and compared, in under 80 seconds.
- The API image has no known serious vulnerability that has a fix.
- Uploading, checking and publishing images, in the production containers.
- The API, worker and migration images build and run; the API and worker run as a non-root user.
- The API reports 503 on `/health/ready` while Redis is down, stays live, and recovers.
- The worker finishes an active job, including its database work, before shutting down.
- The migration matches the Prisma schema.

## Still to verify on real accounts

- NestJS deployment on Vercel: routing, bundle size, cold starts and logs.
- The client IP address seen by the API on Vercel, which rate limiting depends on.
- Email delivery through a real provider.
- Swagger UI assets on Vercel, which its NestJS guide does not cover. Swagger is off by default.
- Prisma through the Supabase poolers, including under scale-out.
- Redis and database access from Vercel and the worker host, and latency between them.
- Uploads to hosted Supabase Storage, including browser access from the web app's address. They are tested
  against Supabase's own storage server running locally.
- The `sharp` image library on Vercel: its Linux binaries, bundle size and memory use.
- An uptime monitor on `/api/v1/health/operations`, and alerts at each provider.
- The web app's Content Security Policy on Vercel. It was tested locally with the same headers.
- The **Migrate production** workflow, and a restore into Supabase.
