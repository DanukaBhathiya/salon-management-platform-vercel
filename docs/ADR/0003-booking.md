# 0003: Preventing double booking

**Status:** Accepted for Phase 3, 2026-12-30

## Decision

Two layers protect an employee's time:

1. **Every booking of a tenant runs in a transaction that first locks the tenant's row.** It then
   checks availability again and writes. Two requests for the same time therefore run one after the
   other, and the second gets `409 APPOINTMENT_SLOT_UNAVAILABLE`. Saving a schedule, leave, staff or
   services takes the same lock, so nothing can change between the check and the write.
2. **A PostgreSQL exclusion constraint**, `appointments_no_overlap`, refuses overlapping active
   appointments of one employee. It holds even if code forgets the lock, or data is changed by hand.

"Any available person" is chosen inside the same transaction: whoever has the fewest bookings that day.
Because of the lock, no retries are needed.

## Details

- Times are stored as instants. Opening and working hours are local times, converted with the tenant's
  time zone for the date in question, so clock changes are handled.
- Ranges include their start but not their end, so appointments may touch.
- `starts_at` to `ends_at` is what the customer sees. `blocked_from` to `blocked_until` adds the buffer
  time, and is what the constraint uses. Buffers may extend outside working hours.
- Several services in one booking are done one after another by one person. The longest buffers apply once.
- Names, prices and durations are copied when booking. Moving a booking keeps them.
- The browser sends a random `requestId` with each booking. Sending it again returns the first booking.

## Consequences

- Bookings of one salon wait for each other, for a few milliseconds each. Different salons never do.
  If one very large business ever makes this a bottleneck, the lock can move to the employee.
- Prisma cannot describe the constraint. It exists only in the migration, and a test covers it.
