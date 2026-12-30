# 0004: Sending notifications

**Status:** Accepted for Phase 4, 2026-12-30

## Decision

PostgreSQL is the source of truth, and BullMQ only decides when work starts.

1. **The message is a row in `notifications`, written in the booking's transaction.** If the booking is
   saved, so is the message. A unique `dedupe_key` stops the same message from being recorded twice.
2. **After the commit, the API adds a job** holding only the row's ID, delayed until it is due. If Redis is
   down, the booking still succeeds.
3. **Every minute the worker looks for due rows** and queues them again. This covers lost jobs and retries.
4. **Before sending, the worker claims the row** with one conditional update, valid for 5 minutes, so two
   workers cannot send it together. It then checks that the message is still true: a reminder is
   skipped if the appointment was moved, cancelled or not confirmed.
5. **A failure is tried again** after 1, 4, 16, 64 and 256 minutes, then marked `FAILED`, which staff can see.

## Details

- Moving an appointment records a new reminder. The old one is skipped when it becomes due.
- A changed reminder setting applies to new bookings, confirmations and moves, not to reminders already planned.
- A reminder is not planned if its time has already passed when the booking is made.
- Only email exists. SMS needs a provider and its costs to be agreed. It would add a value to
  `NotificationChannel` and a sender next to `MailSender`.
- Texts are in code, not in a `notification_templates` table, until salons need to edit them.

## Consequences

- If the worker stops after the provider accepts a message but before the row is saved, the message is sent
  again. No design avoids this without help from the provider. Both copies have the same `Message-ID`.
- "Sent" means that the provider accepted the message, not that it arrived.
- Rows are kept. Removing old ones is part of the data retention work in Phase 6.
