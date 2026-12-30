# 0005: Plans, subscriptions and the Super Admin console

**Status:** Accepted for Phase 5, 2026-12-30

## Decision

1. **Plans are data.** Prices, limits and features are rows in `plans` that a Super Admin edits. Code checks a
   limit or a feature, never a plan's name.
2. **A subscription's state is calculated from its dates** (`subscriptions/state.ts`), so no job has to run when
   a plan ends, and a stopped worker cannot keep a plan alive.
3. **One module decides what a plan allows** (`subscriptions/entitlements.ts`). Limits are checked while
   holding the tenant lock, so requests that arrive together cannot pass a limit.
4. **Payments are bank transfers that a Super Admin records.** No payment gateway has been chosen.
   `PaymentProvider` is where one would be added. No card data is accepted or stored.

## What happens to a business

| State | When | What applies |
|---|---|---|
| `TRIAL` | Once per business, while on the free plan | The trial plan |
| `ACTIVE` | Paid time is left, or the plan has no end | The chosen plan |
| `GRACE` | A paid plan ended less than 7 days ago (a Super Admin can change this) | The chosen plan |
| `ENDED` | After grace, or after a trial | The free plan |

- **Nothing is deleted or hidden** when a plan ends. Records above the limit keep working and can be edited.
  Only adding or reactivating records is refused.
- Reports and email reminders depend on the plan. Bookings, customers and the summary never do.
- Reminders already planned are still sent after a plan ends.

## Payments

- Ordering a plan creates an invoice with a copy of the price. A business has one open invoice; a new order
  cancels it.
- Recording the payment starts the plan. A renewal continues from the end of the paid time, also during grace.
- A different paid plan starts at once and replaces the time left. There is no refund or proration.
- An invoice can be paid only once, enforced by a unique key.

## Consequences

- The seeded Pro and Business plans have **example prices and limits**. They are not offered until a Super Admin
  sets real values and makes them available. The free plan's limits are examples too, but apply from the start.
- Changing a plan's limits affects every business on it at once.
- Taxes on invoices, PDF invoices, refunds and emails about ending plans are not built.
