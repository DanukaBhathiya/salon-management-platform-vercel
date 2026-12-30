# 0006: Production readiness

**Status:** Accepted for Phase 6, 2026-12-30

## Decision

1. **Monitoring needs no extra vendor.** `GET /health/operations` answers 503 when the worker is silent for 5
   minutes, a background job failed for good, or emails are late or refused. Any uptime monitor can alert on it.
   The worker writes its status to Redis every minute. The answer is vague, because the address is public.
2. **Deleting an account and erasing a customer are separate.** The platform holds the account; each salon holds
   its own customers. Rows stay without personal data, so history and reports remain correct. See
   [PRIVACY.md](../PRIVACY.md).
3. **Appointment history stays append only, except that a written reason can be removed**, which the database
   trigger allows. Nothing else in a row can change.
4. **Emails are limited** to 10 a day for one booking, and 100 a day for a business in its first week, then 1,000.
   Nobody proves that an address is theirs, so the platform could otherwise send unwanted mail to strangers. The
   booking itself always succeeds.
5. **CI restores a backup, scans the image and runs a small load test** on every change. The scanner is pinned by
   digest, because a tag can be replaced by someone else.
6. **Production migrations are started by hand** in GitHub Actions, with approval.

## Speed

Measured on a developer's PC on 2026-12-30: one API container with 5 database connections, 420,000 appointments,
201 salons and 20 simultaneous users who never pause. This compares versions. It does not predict Vercel, where
network distance and cold starts matter more.

| Request | Median | 95% within |
|---|---|---|
| Search salons | 166 ms | 216 ms |
| Salon page | 225 ms | 437 ms |
| Free times | 335 ms | 426 ms |
| Calendar week, 100 appointments | 423 ms | 495 ms |
| Dashboard | 151 ms | 210 ms |
| Find a customer | 149 ms | 177 ms |
| Report, 90 days | 304 ms | 398 ms |

100 guests asked for 5 times at once: 5 bookings, 95 clear refusals, no double booking.

## Security review

An independent review of the code on 2026-12-30 found no way to read or change another business's data. It found
eight other problems, all fixed. Six have a regression test, and the web headers were checked in a browser. The new
limit on image processing has no test of its own:

| Found | Now |
|---|---|
| A phone booking could be attached to a stranger's account that had typed the same number | Staff bookings never use a record that belongs to an account |
| No limit on emails to unproven addresses | Limits per user, booking and business |
| A branch manager could reach another branch's customer by phone number | Only customers they can already see are matched |
| Another site could sign a visitor in to the attacker's account | Sign-in and registration check the origin |
| Image processing could be repeated without limit | Limited per user, and the gallery is checked first |
| Anyone could block a person's sign-in or password reset | Limits are mainly per email and IP address together |
| Addresses could appear in logs and Redis when an account email failed | Only the error code is kept |
| The web app sent no security headers | Content Security Policy and others in `vercel.json` |

## Not done

Multi-factor sign-in, a check against leaked passwords, tracing, an error tracking service, and a penetration
test by a specialist.
