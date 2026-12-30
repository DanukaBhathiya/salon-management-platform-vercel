# Acceptance test before launch

For people who did not build it, on the real hosted system, with a phone. Write down who did each part, when, and
what went wrong. Launch when every line works.

## Customer, on a phone

- [ ] Find a salon by name and by city.
- [ ] Book without an account. The confirmation email arrives, and not in spam.
- [ ] Open the link in the email, move the booking, then cancel it. An email arrives each time.
- [ ] Create an account, confirm the email address, book, and find it under "Your bookings".
- [ ] Two people book the same time at the same moment. Only one succeeds, and the other can choose again.
- [ ] Reset a forgotten password.
- [ ] Delete the account.

## Salon owner

- [ ] Create a business, and add a branch, services, staff and their working hours.
- [ ] Upload a logo and photos from a phone. They appear on the public page.
- [ ] Publish the salon and find it in the search.
- [ ] Invite a manager for one branch, and an employee. Each sees only what they should.
- [ ] Reach a limit of the free plan. The message is clear.
- [ ] Try a paid plan, order it, and find the payment instructions.
- [ ] Compare one day's report with the appointments of that day.
- [ ] Erase a customer.

## Staff

- [ ] Manager: add a booking by phone, confirm one, move one, mark one as not arrived.
- [ ] Employee: see only their own day, and complete an appointment.
- [ ] A person on leave cannot be booked.

## Super Admin

- [ ] Set the payment instructions, and the real prices and limits.
- [ ] Record a payment. The salon's plan starts.
- [ ] Suspend a test salon. It disappears from the search and its team is locked out. Activate it again.

## Operations

- [ ] Stop the worker. The monitor alerts within ten minutes. Start it, and waiting emails go out.
- [ ] Take a backup and check it with `scripts/check-restore.sh`.
- [ ] Find one request in the logs by its `X-Request-Id`.
- [ ] Go back to the previous version once, and forward again.
- [ ] Too many wrong passwords from one phone do not block another phone. This proves that `TRUST_PROXY_HOPS` is right.
