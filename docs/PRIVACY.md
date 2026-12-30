# Personal data

What the platform stores about people, how long, and how it is removed. This describes the software. It is not
legal advice: have the retention times and your privacy notice checked against Sri Lanka's Personal Data
Protection Act before launch.

## What is stored

| Data | Where | Kept |
|---|---|---|
| Account: name, email, phone, password hash | `users` | Until the person deletes the account |
| Sign-ins | `sessions`, `refresh_tokens` | 30 days after they end |
| Links from account emails (hashed) | `action_tokens` | 30 days after they expire |
| Staff invitations: email address | `invitations` | 90 days after they expire |
| A salon's customers: name, phone, email, note | `customers`, `appointments` | Until the salon erases them |
| Records of sent emails, without address or text | `notifications` | 180 days |
| Who changed what, by user ID | `audit_logs`, `appointment_status_history` | Permanent |
| Requests: path, IDs, no names or bodies | Server logs | Set at the log provider |
| Backups | Supabase, and your own copies | 7 days at Supabase Pro. Decide for your own |

The worker deletes expired records every night at 03:00 in Colombo. The times are in
`backend/salon-api/src/queue/clean-up-records.ts`.

## When someone asks to be removed

- **An account holder** uses "Delete your account" on the account page. Their name, email, phone, sign-ins and
  memberships are removed at once. They must first cancel upcoming bookings, and hand over any business that has
  no other owner.
- **A salon's customer** asks the salon. An owner opens the customer and chooses "Erase personal details". Names,
  contact details, notes and written reasons are removed. The appointment itself stays, with its time and price.

These are separate, because each salon is responsible for its own customer records.

**Restoring a backup brings erased people back.** After a restore, repeat the removals made since the backup.
The runbook shows how to find them.

## Not built

- Downloading your own data as a file. Support has to do this from the database.
- Automatic removal of customers who have not visited for years. The time must be decided first.
