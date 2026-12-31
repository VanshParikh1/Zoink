# Engineering reference

How Zoink works under the hood: booking states, money rules, API routes, configuration and releases. For an overview and setup, start with the [README](../README.md). If this page and the code disagree, trust the code, and `packages/shared/src` first for business rules.

## Booking Lifecycle

```text
Renter:
Search → Message → Request booking → [owner accepts]
  → Pay (rental PaymentIntent + PaymentSheet + deposit authorized if the listing has one;
         deposit bookings payable from 00:00 Toronto on the start day,
         no-deposit bookings from 72 h before it) → CONFIRMED
  → Pickup photos (refused until payment has gone through) → Zoink It → use item → Return photos → Zoink It → Review

Owner:
List item → Message renter → Accept request (no payment) → [renter pays] → CONFIRMED
  → Pickup photos → Zoink It → rental ACTIVE → Return photos → Zoink It
  → payout held → payout released → Review
```

Booking states (`BookingStatus`):

```text
PENDING → ACCEPTED → CONFIRMED → PICKUP_PENDING → ACTIVE → RETURN_PENDING → COMPLETED
PENDING → DECLINED           (also: overlap auto-decline on accept)
PENDING / ACCEPTED / CONFIRMED / PICKUP_PENDING → CANCELLED
```

Payment states (`PaymentStatus`):

```text
PENDING_AUTH → AUTHORIZED → CAPTURE_PENDING → CAPTURED → PAYOUT_PENDING → PAID_OUT
REFUND_PENDING → REFUNDED
FAILED
```

Deposit states (`Booking.depositStatus` — the deposit's own PaymentIntent):

```text
AUTHORIZED → CAPTURED   (dispute found damage; transferred to owner in full)
AUTHORIZED → RELEASED   (auto-release 24h after completion, or dispute found no damage)
```

Dispute states (`Booking.disputeStatus` and `Dispute.status`):

```text
NONE → OPEN → UNDER_REVIEW → RESOLVED_REFUND | RESOLVED_NO_ACTION | DISMISSED
```

Report states (`Report.status`): `OPEN → REVIEWED | DISMISSED`

User roles (`User.role`, carried in the JWT): `USER`, `ADMIN`

## Payments, Handoff & Disputes

### Backend behavior

- `Booking.version` drives optimistic locking; booking mutations and handoff taps run inside Prisma transactions with a `version`-guarded `updateMany`.
- Owner acceptance requires a Stripe account with **payouts enabled** (`DEV_STRIPE_ACCOUNT_ID` bypasses full onboarding in dev/beta; never in `production`).
- Payment services: `backend/src/services/paymentService.ts` (rental + deposit PaymentIntents, capture/cancel/refund, transfers, commission/insurance math, Connect onboarding/status).
- Handoff: `backend/src/services/handoffService.ts`.
- Disputes: `backend/src/services/disputeService.ts`. Reports: `backend/src/services/reportService.ts`.
- Stripe webhooks: `backend/src/middleware/controllers/stripeWebhookController.ts`.
- Jobs: `backend/src/services/cleanupJob.ts` (`cleanupStaleHandoffs`, `releaseDuePayouts`, `releaseDueDeposits`), `backend/src/services/reconciliationJob.ts`.
- Audit trail: `booking_events` (`BookingEvent`), plus `GET /admin/bookings/:id/events`.

### Booking & handoff routes

```text
POST   /bookings
GET    /bookings/me
GET    /bookings/requests
GET    /bookings/:id
PATCH  /bookings/:id/accept
POST   /bookings/:id/payment-intent      # renter: create rental PaymentIntent
PATCH  /bookings/:id/confirm             # renter: confirm payment → CONFIRMED (+ deposit auth)
PATCH  /bookings/:id/decline
PATCH  /bookings/:id/cancel
POST   /bookings/:id/pickup/initiate
POST   /bookings/:id/pickup/confirm
POST   /bookings/:id/return/initiate
POST   /bookings/:id/return/confirm
GET    /bookings/:id/photos
POST   /bookings/:id/photos              # legacy-compatible handoff photos
POST   /bookings/:id/photos/upload       # multipart image → Cloudinary URL
POST   /bookings/:id/zoink-tap           # legacy-compatible handoff confirmation
GET    /stripe/connect/status
POST   /stripe/webhook                   # see "Stripe webhooks (local)"
```

### Dispute & report routes

```text
POST   /disputes
GET    /disputes
GET    /disputes/:id
POST   /reports

GET    /admin/disputes            ?status=
GET    /admin/disputes/:id
PATCH  /admin/disputes/:id/resolve
GET    /admin/bookings/:id/events
GET    /admin/bookings/overdue
POST   /admin/bookings/:id/close-out
GET    /admin/payouts/blocked
POST   /admin/bookings/:id/payout/unblock
POST   /admin/users/:id/suspend
POST   /admin/users/:id/unsuspend
GET    /admin/reports             ?status=
PATCH  /admin/reports/:id
```

Admin routes are gated by `requireAuth` + `requireAdmin`.

### Cancellation rules

- Before acceptance, or after acceptance but before payment (`PENDING` / `ACCEPTED`): no PaymentIntent exists yet, so nothing is charged or released — the Stripe call is skipped entirely.
- Cancelling is allowed until **00:00 Toronto time on the rental day** (correct across DST, whatever the device time zone).
- After payment (`CONFIRMED` / `PICKUP_PENDING`), before pickup completes: **no cancellation fee** — the rental and deposit holds are both released. This is a launch product decision, not a limitation: `bookingService.calculateCancellationFeeCents()` still contains the tiered logic (5% of total, min $5, max $25) behind an unconditional `return 0`, retained for a planned owner opt-in "cancellation fee" toggle.
- After pickup: no automatic refund — admin/dispute intervention.

### Payout rules

- Held in `PAYOUT_PENDING` for 24 hours after `completedAt` (`PAYOUT_HOLD_HOURS` in `@zoink/shared`).
- An `OPEN` or `UNDER_REVIEW` dispute blocks the payout until it is resolved.
- After a partial refund the owner is paid their proportional remaining share. After a full refund the booking is closed out with nothing to send.
- Once released, a Stripe Transfer is created and the booking is marked `PAID_OUT`.
- If Stripe refuses a payout permanently it is flagged as blocked. An admin clears the flag and retries it from the blocked payouts screen.

### Fees and deposit rules

The values live in `packages/shared/src` (`commission.ts`, `deposits.ts`, `bookingWindows.ts`), so the app and server always agree.

| Rule | Value |
|---|---|
| Commission (from the owner's payout) | 15% of the rental price, minimum $2 |
| Service fee (added to the renter's total) | 7.5% of the rental price, minimum $1 |
| Longest rental | 7 days, or 3 days with a deposit |
| Payment opens | 72 h before the start day, or 00:00 Toronto on the start day with a deposit |
| Deposit | $1 up to the item's value; item value capped at $1,000; suggested at 30% |
| Handoff | 2–3 photos, both taps within 5 minutes |
| Deposit release and owner payout | 24 h after the return |

Neither fee applies to a deposit, no sales tax is added, and all amounts are snapshotted on the booking when it is requested. The deposit limits exist because a card hold only stays valid for a few days.

## Environment variables

Never commit real secrets. `.env`, `.env.test`, `.env.local` and `.env.production` files are gitignored. `backend/src/config/productionGuards.ts` checks the backend's variables and refuses to start if a required one is missing.

### `backend/.env`

| Variable | Local | Production | Notes |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` | `test` for the integration tests |
| `DATABASE_URL` | Required | Required | PostgreSQL |
| `JWT_SECRET` | Required | Required, 32+ characters | Changing it signs everyone out |
| `STRIPE_SECRET_KEY` | Optional | Required | Empty means mock payments. Must be `sk_test_…` in `.env.test` |
| `STRIPE_WEBHOOK_SECRET` | With Stripe | Required | See "Stripe webhooks" below |
| `STRIPE_CONNECT_RETURN_URL`, `STRIPE_CONNECT_REFRESH_URL` | With Stripe | Required, `https` | The backend's `/stripe-return` and `/stripe-refresh` pages, not a `zoink://` link |
| `DEV_STRIPE_ACCOUNT_ID` | Optional | Must not be set | Test payout account for owners who haven't onboarded |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `SES_FROM_EMAIL` | Optional | Required | Without them, email codes are logged instead of sent |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | For photos | Required | |
| `PORT`, `STRIPE_CURRENCY`, `OTP_EXPIRY_MINUTES`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `EXPO_ACCESS_TOKEN` | Optional | Optional | |

### `frontend/.env`

| Variable | Notes |
|---|---|
| `EXPO_PUBLIC_API_URL` | Backend address. Use your computer's local IP for a real phone |
| `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_test_…` locally |
| `EXPO_PUBLIC_MAPTILER_API_KEY` | Map tiles. Blank falls back to OpenStreetMap in development only |
| `EXPO_PUBLIC_SENTRY_DSN` | Crash reports |
| `EXPO_PUBLIC_DEMO_MODE` | Exactly `true` shows mock data |

When testing through a tunnel such as ngrok, update `EXPO_PUBLIC_API_URL` and both `STRIPE_CONNECT_*_URL` values together, then restart the backend.

## Stripe webhooks (local)

```bash
stripe listen --forward-to localhost:3000/stripe/webhook
```

`stripe listen` prints a `whsec_…` signing secret — put it in `backend/.env` as `STRIPE_WEBHOOK_SECRET` and restart the backend. The webhook **fails closed**: outside `NODE_ENV=test`, a request with no valid signature (missing `stripe-signature` header, or `STRIPE_WEBHOOK_SECRET` unset) is rejected with `400 { "error": "Invalid Stripe webhook signature." }` and never processed, so an unset secret means `Booking.paymentStatus` never advances and confirming payment fails with `'Payment authorization is not ready yet.'`.

The path must be `/stripe/webhook`, **not** `/webhook` — the backend mounts nothing at `/webhook`, so events forwarded there `404` with no obvious signal, with the same downstream symptom. Fix the `--forward-to` path and use `stripe events resend <event_id>` to redeliver missed events.

## Releasing

| Part | How it ships |
|---|---|
| Backend | Railway deploys `main` automatically when backend files change |
| Landing site | Vercel deploys `landing/` from `main`; pull requests get a preview |
| App, JavaScript only | Over-the-air with EAS Update (below) |
| App, native changes | New EAS build, then store review |

```bash
cd frontend
eas update --channel production --platform ios --environment production
```

Always pass `--environment production`, and check that the output doesn't say it loaded `.env.local`: a local file can otherwise point the live app at a development server. An update only reaches builds with the same runtime version, which is a fingerprint of the native code and config.

For Android, set `EAS_BUILD_PLATFORM=android` on every local EAS command so the Google Play package (`com.zoinkit.app`) is used. Never set it for iOS. See the [launch checklist](launch-checklist.md).

## Native dependency versions

This is an npm workspace (root `package.json` → `backend`, `frontend`, `packages/shared`), and `frontend/metro.config.js` sets `resolver.disableHierarchicalLookup = true` with a flat `nodeModulesPaths` (`frontend/node_modules`, root `node_modules`). Metro can only see those two paths, never a package's private nested `node_modules`. If npm ever gives a package a private nested copy of a dependency instead of hoisting it, Metro can't resolve it even though Node could. This project hit that once with `semver` (`@babel/core` wants `^6`, everything else wants `7.x`) — fixed by adding `"semver": "7.8.5"` to the root `overrides`.

`@stripe/stripe-react-native` is pinned to `0.62.0`, not latest. `0.60.0` / `0.61.0` bundle a `stripe-android` SDK compiled with Kotlin metadata 2.3.0, unreadable by Expo SDK 54's Kotlin/KSP ceiling (2.2.20) — Android release builds fail with `compiled with an incompatible version of Kotlin`. `expo-build-properties`'s `android.kotlinVersion` does not reliably fix it ([expo/expo#36461](https://github.com/expo/expo/issues/36461)). `0.62.0` fixes it upstream ([stripe/stripe-react-native#2354](https://github.com/stripe/stripe-react-native/issues/2354)). Don't bump past `0.62.0` without checking for the same regression.

Practical guidance:

- Always run `npm install` from the **repo root**, never `npm install --workspace=frontend <pkg>` — the latter can nest a package under `frontend/node_modules` and bake that into `package-lock.json`.
- After a native dep change, check `ls frontend/node_modules` is empty/near-empty — anything there is the hoisting bug.
- Use `npx expo install <package>` to pick SDK-compatible versions, but note it only pins the named package; unbounded transitive deps (e.g. `expo-font`) can still need an explicit pin.
- If `npm install` "won't take" a fix mid-change: `rm -rf node_modules */node_modules packages/shared/node_modules package-lock.json && npm install` from the root.

## Managing the Admin Role

No in-app UI. Use the `backend/src/scripts/manageAdminRole.ts` CLI:

```bash
cd backend
npm run admin:grant -- --email=someone@mail.utoronto.ca
npm run admin:revoke -- --email=someone@mail.utoronto.ca
```

- Looks the user up by email (case-insensitive); never creates a user.
- `admin:grant` → `role = ADMIN` (no-op message if already admin).
- `admin:revoke` → `role = USER`, but refuses if the target is the last remaining admin.
- Prints the id, email, and role transition. Core logic is unit-tested against a mocked db (`manageAdminRole.test.ts`).

## Suspending an account

An admin can suspend or unsuspend from the API (`POST /admin/users/:id/suspend`, `POST /admin/users/:id/unsuspend`) or the CLI:

```bash
cd backend
npm run user:suspend -- --email=someone@mail.utoronto.ca
npm run user:unsuspend -- --email=someone@mail.utoronto.ca
```

A suspended account can't create listings, bookings, conversations, messages, reports or disputes, and its listings are hidden from browse and can't be booked or newly messaged about. It can still sign in, see its data and finish existing bookings (handoffs, the return, reviews). Admin accounts can't be suspended; revoke admin first.

## Key architecture decisions

- The backend is the source of truth for booking state, pricing, payment status, deposit status, and handoff state. All prices (`totalPrice`, `commissionAmount`, `ownerPayout`, `renterFeeCents`, `insuranceFee`, `depositAmount`) are snapshotted onto the `Booking` at request time.
- Payment API calls are synchronous; final payment state is webhook-driven (`stripeWebhookController.ts`).
- The rental and the security deposit are **two independent PaymentIntents**. The deposit (when the listing has one) is authorized off-session at `CONFIRMED` and resolved after the return (auto-release or dispute) — never released as a side effect of the pickup capture.
- Business rules that both app and server enforce (commission, deposits, booking windows, pickup-payment readiness, dates, university domains) live once in `@zoink/shared`, so the app's previews and gates match what the server will do.
- Every critical booking transition is a `version`-guarded transactional `updateMany`. `BookingEvent` is an immutable audit log for payment, handoff, webhook, reconciliation, dispute, and error events.
- Dispute resolution holds a `SELECT … FOR UPDATE` row lock on the booking across validation, the Stripe call, and the write, so sequential partial refunds can't collectively exceed the remaining balance.
- Local dev runs mock Stripe with `STRIPE_SECRET_KEY` empty; real beta/prod needs Connect onboarding with payouts enabled before an owner can accept. Stripe native payment collection needs an EAS build, not Expo Go.
- Messaging is polling-based. Read state is per participant (`renterLastReadAt` / `ownerLastReadAt`), set via `POST /conversations/:id/read`.
- Authorization is role-based (`User.role`). `requireAuth` resolves `role` and `verificationStatus` from the `User` row on every request (not from the JWT claim), so `requireAdmin` / `requireVerified` act on the live DB value and a downgrade is effective immediately. Granting the role is CLI-only.
- Disputes are their own `Dispute` records (auditable who/what/how-resolved); abuse reports are a separate `Report` model with a polymorphic, FK-less `targetId` so a report can outlive its target.
- Frontend API shapes come from `@zoink/shared` (generated from Prisma) rather than a hand-maintained parallel type set.
