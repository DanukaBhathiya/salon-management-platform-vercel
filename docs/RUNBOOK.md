# Production runbook

How to release, watch and recover the platform. [DEPLOYMENT.md](DEPLOYMENT.md) explains the hosting choices and
settings. **No production environment exists yet**, so steps that need one are marked "not tried yet".

## Release

1. Merge only when every CI check passes.
2. If the release has a migration, take a backup (below).
3. In GitHub, run the **Migrate production** workflow. *(Not tried yet.)*
4. Deploy the worker, then the API, then the web app. *(Not tried yet.)*
5. Open `/api/v1/health/ready` and `/api/v1/health/operations`. Both must say `ok`; the second can take a minute.
6. Sign in and open one salon page.

Set up step 3 once: make a GitHub environment named `production`, require a reviewer, and add the secret
`DIRECT_URL`. Vercel deploys a merge to `main` by itself, so **turn that off or release migrations first**: new
code must never run before its migration.

**Migrations must work with the previous version of the code**, because both run for a moment. Remove a column one
release after the code stopped using it.

## Go back

- **Bad code:** promote the previous deployment in Vercel, and redeploy the previous worker image. The database can
  stay, because of the rule above.
- **Bad migration:** fix it with a new migration. Restore a backup only if data is damaged.

## Watch

Point an uptime monitor at these addresses, every minute, and alert after two failures:

| Address | Failing means |
|---|---|
| The web app | Web hosting |
| `/api/v1/health/ready` | PostgreSQL or Redis cannot be reached |
| `/api/v1/health/operations` | Background work has a problem. The answer says which |

Also set alerts at the providers for database storage, connections and CPU, and Redis memory. Choose a log service
that keeps logs from Vercel and the worker, and alert on lines with `"level":"error"`.

Every error a user sees has an `X-Request-Id` header. Search the logs for it.

## When something is wrong

| Sign | Do this |
|---|---|
| `worker: failing` | Restart the worker and read its logs. Bookings still work. Emails wait in PostgreSQL and go out afterwards |
| `jobs: failing` | Search the worker logs for `Failed` or `failed`. The check recovers an hour after the last failure |
| `emails: failing` | Check the email provider's status and `SMTP_URL`. Messages are tried again for about six hours |
| `redis: down` | Sign-in and booking answer 503, because their rate limits need Redis. Restore Redis; nothing needs replaying |
| `database: down` | Everything stops. Check the provider's status page first |
| Many 429 answers for normal visitors | `TRUST_PROXY_HOPS` is probably wrong, so all visitors look like one |
| A salon sends unwanted email | Suspend it in `/admin`. The log says "Daily email limit reached" |

### Someone may have got in

1. Suspend the business or take away the Super Admin role: `node dist/admin/super-admin.js revoke <email>`.
2. End every sign-in: `UPDATE sessions SET revoked_at = now(), revocation_reason = 'SIGNED_OUT' WHERE revoked_at IS NULL;`
3. Replace the secrets that could be known (below).
4. Read `/admin/activity`. Keep the logs. Check who must be told, and how soon.

### Replace a secret

| Secret | Effect of changing it |
|---|---|
| `JWT_ACCESS_SECRET` | None that people notice. The app renews its access by itself |
| `BOOKING_LINK_SECRET` | Links in earlier guest emails stop working. Change it on the API and worker together |
| `STORAGE_SECRET_KEY`, `SMTP_URL`, `REDIS_URL`, `DATABASE_URL` | Make the new one, set it everywhere, then remove the old one |

## Back up and restore

Supabase Pro keeps daily backups for 7 days, **without uploaded images**. Keep your own copy as well, in another place:

```sh
DIRECT_URL='postgresql://...' scripts/backup.sh salon-2026-12-30.dump
scripts/check-restore.sh salon-2026-12-30.dump   # restores it into a temporary database
```

A backup holds personal data. Encrypt it, limit who can read it, and delete it on time. Run the check every month:
a backup that was never restored is only a hope. CI runs both scripts on every change.

**To restore:**

1. Stop the worker and the API, so that nothing is written.
2. Make a new, empty Supabase project or database. Never restore over the damaged one.
3. Run the restore steps in `scripts/check-restore.sh` against it. *(Tried on local PostgreSQL, not on Supabase.)*
4. Remove again whoever was removed since the backup. If the old database can be read:
   `SELECT action, target_id FROM audit_logs WHERE action IN ('user.deleted', 'customer.erased') AND created_at > '<backup time>';`
5. Point `DATABASE_URL` at the new database, start the API and worker, and check both health addresses.

Emails that were waiting when the backup was made can be sent again. To avoid that, set old `PENDING` rows in
`notifications` to `SKIPPED` before starting the worker.

**Images:** copy the public bucket regularly with a tool such as `rclone`, using Supabase's S3 address. *(Not tried yet.)*
Without a copy, salons must upload their images again.

## Measure speed

```sh
TRUST_PROXY_HOPS=1 docker compose --profile app up --build -d --wait
cd backend/salon-api && npm run test:load
docker compose --profile app down -v     # deletes all local data
```

It adds hundreds of salons and years of appointments, then fails if 95% of requests are not answered within 500 ms,
or if a rush of guests double books. Results are in [ADR 6](ADR/0006-production-readiness.md).
