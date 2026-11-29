# Payment Failure Modes (`task-3`)

Six real-world payment failure scenarios and how the TaskFlow payments module (`src/modules/payments/`) handles each one.

---

## 1. Duplicate Webhook (Same Event Delivered Multiple Times)
- **What goes wrong**: Stripe retries webhooks if your server is slow or restarts, so the exact same `checkout.session.completed` event can arrive 2–5+ times. Without idempotency, you could double-credit a user or trigger an illegal state transition.
- **How our code handles it**: `PaymentRepository.recordWebhookEventOnce` inserts `{ eventId: event.id, type, orderId }` into `WebhookEventModel`, which has a **unique index on `eventId`**. On replays 2–5, MongoDB rejects the insert (`11000`), and `PaymentService.handleWebhook` returns `200 { received: true, duplicate: true }` with zero state changes.
- **Proven by**: `tests/payments.test.js` (`replaying the same signed webhook 5 times causes exactly one state change`).

## 2. Webhook Arrives Before Redirect
- **What goes wrong**: Stripe sends `checkout.session.completed` before the user's browser finishes redirecting to `/payment/success?orderId=...`. If your app relies on the redirect URL to mark the order `paid`, the user sees a broken/unpaid state or you risk trusting a forgeable query parameter.
- **How our code handles it**: Only the signed webhook marks an order `paid` and upgrades the user's `plan` to `PRO`. The client polls/fetches `GET /api/v1/payments/orders/:orderId` as the source of truth, which already reflects `paid` when the webhook wins the race.
- **Proven by**: `tests/payments.test.js` (`handles webhook arriving before client fetches order status`).

## 3. User Closes Tab Mid-Payment
- **What goes wrong**: The user clicks Checkout, gets redirected to Stripe, and closes the browser tab before paying.
- **How our code handles it**: The order is created server-side in `created`, moved to `pending` when the Stripe session is created, and stays `pending` (user remains `FREE`). If the user never pays, Stripe emits `checkout.session.expired` and our webhook transitions `pending -> failed`.
- **Proven by**: `tests/payments.test.js` (`keeps order pending if tab closed, then marks failed on session expired webhook`).

## 4. Amount Tampered in Request Body
- **What goes wrong**: A client sends `{ "planId": "PRO_MONTHLY", "amount": 1 }` hoping to pay `$0.01` instead of `$9.99`.
- **How our code handles it**: `createCheckoutBodySchema` uses Zod `.strict()` and only accepts `planId`. Any extra `amount` or `price` field is rejected with `400 VALIDATION_ERROR`. The payable amount is always looked up server-side from `PLANS` in `payment.catalog.js`.
- **Proven by**: `tests/payments.test.js` (`rejects client-supplied amount tampering and computes amount server-side`).

## 5. Refund of an Already-Refunded (or Unpaid) Order
- **What goes wrong**: A user double-clicks Refund or sends a second `POST /api/v1/payments/orders/:orderId/refund` request, risking a double refund or inconsistent state.
- **How our code handles it**: `assertTransition(order.status, 'refunded')` in `payment.state.js` only allows `paid -> refunded`. Attempting to refund a `refunded`, `pending`, or `failed` order throws `409 CONFLICT` (`Illegal payment state transition`). In addition, `stripe.refunds.create` is called with `idempotencyKey: 'refund_' + order.id`.
- **Proven by**: `tests/payments.test.js` (`refunds a paid order once and blocks double-refunds with 409`).

## 6. Gateway Timeout / Retry
- **What goes wrong**: Stripe times out or drops the connection while creating a Checkout Session, and the client retries `POST /api/v1/payments/checkout`.
- **How our code handles it**:
  - `StripeGateway` configures a `10s` timeout and `maxNetworkRetries: 2` on the Stripe SDK, and passes an `Idempotency-Key` to Stripe.
  - If Stripe still fails, `createCheckout` transitions the order `created -> failed` and returns `502 GATEWAY_ERROR` so no ghost `pending` order is left behind.
  - If a client retries a succeeded checkout request with the same `Idempotency-Key` header, `createCheckout` returns the existing order without creating a second Stripe session.
- **Proven by**: `tests/payments.test.js` (`handles gateway timeout cleanly and honors Idempotency-Key on retry`).
