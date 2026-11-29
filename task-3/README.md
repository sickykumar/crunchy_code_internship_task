# Task 3 — Stripe Payments, Idempotency & Reconciliation

Adds Stripe (Test Mode) checkout, signed webhooks, idempotent event processing, an explicit payment state machine, refunds, and a reconciliation script to TaskFlow.

## Setup

```bash
npm install
cp .env.example .env
```

Set `MONGODB_URI`, JWT secrets, `STRIPE_SECRET_KEY` (`sk_test_...`), and `STRIPE_WEBHOOK_SECRET` (`whsec_...`) in `.env`. Live Stripe keys (`sk_live_...`) are rejected on startup.

## Commands

```bash
npm run dev        # start server
npm test           # run all tests (auth, payments, replay, reconciliation)
npm run reconcile  # compare DB orders against Stripe PaymentIntents
```

## Local Webhooks (Stripe CLI)

```bash
stripe listen --forward-to localhost:3000/api/v1/payments/webhook
```

## Payment Endpoints (`/api/v1/payments`)

- `POST /checkout` — creates a server-priced order (`created -> pending`) and Stripe Checkout session
- `POST /webhook` — verifies `Stripe-Signature` on raw body, enforces `eventId` idempotency, updates order & user plan
- `GET /orders` — list current user's orders (`ADMIN` sees all)
- `GET /orders/:orderId` — fetch order status
- `POST /orders/:orderId/refund` — refund a `paid` order (`paid -> refunded`)

See `FAILURE_MODES.md` for how duplicate webhooks, out-of-order redirects, tab-close, amount tampering, double refunds, and gateway timeouts are handled.
