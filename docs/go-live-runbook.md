# Go-live runbook: real money on iOS

Go-live: **Thursday 2026-12-10**, iOS only, all 6 universities. Order matters. Steps marked **Vansh** need dashboard access or keys. Written 2026-12-09.

State checked 2026-12-09: the live Stripe account (`acct_1TbTr4BUcrhEurH6`) is verified with charges and payouts enabled, but live mode had no connected accounts. The live webhook endpoint now exists (created 2026-12-09, `we_1UkdHVBUcrhEurH62aQYcr7R`, same events and API version as the sandbox endpoint). The App Store app (6796438083) is approved but **not publicly listed** in Canada.

## 1. Stripe live mode (Vansh, Dashboard, live mode toggle on)

1. **Connect › Get started**: platform profile (marketplace, you collect fees, Express accounts, Canada). Branding: name Zoink, icon, brand colour `#6DD832`.
2. **Settings › Public details**: support email `zoinksupport@gmail.com`, support URL `https://zoinkit.app/support.html`, website `https://zoinkit.app`.
3. **Developers › Webhooks**: the live endpoint `https://backend-production-7b3f.up.railway.app/stripe/webhook` is already there. Open it and **Reveal** the signing secret (`whsec_…`) for step 3.

## 2. Wipe production (Thursday, right before the key swap)

Back up first: Railway › Postgres › Backups › create one.

From `backend/`, with the Railway **public** database URL:

```bash
DATABASE_URL='<Railway public URL>' npx ts-node src/scripts/launchWipe.ts --confirm-remote
```

That's a dry run: it prints how many rows each table will lose and which account is kept. Then:

```bash
DATABASE_URL='<Railway public URL>' WIPE_CONFIRM=wipe-production \
  npx ts-node src/scripts/launchWipe.ts --confirm-remote --apply
```

Everything goes except the migration history and `vansh.parikh@mail.utoronto.ca`, which is made ADMIN and loses its test-mode Stripe ids. If that account doesn't exist yet, every user is deleted: register it in the app, then `npm run admin:grant -- --email=vansh.parikh@mail.utoronto.ca` with the same `DATABASE_URL`.

## 3. Swap keys (Vansh)

1. **Railway › backend › Variables**: `STRIPE_SECRET_KEY` = `sk_live_…`, `STRIPE_WEBHOOK_SECRET` = the live `whsec_…`. Make sure `DEV_STRIPE_ACCOUNT_ID` is not set. Railway redeploys; check the deploy log shows the server starting.
2. **expo.dev › Project › Environment variables › production**: `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` = `pk_live_…`.
3. Ship the app side: `cd frontend && eas update --channel production --platform ios --environment production --message "Stripe live"`. Open the app twice (OTA applies on the second launch).

## 4. Prove it with real money

Between two of your own accounts (owner on one phone, renter on another):

1. Owner: Profile › Set up payouts › finish live Express onboarding with your real bank.
2. Rental A with a deposit, rental B without. Pay, Zoink It at pickup and return.
3. Check in the Stripe Dashboard (live): the PaymentIntents, the renter fee and commission landing on the platform, the transfer to the owner after the 24h hold.
4. Refund both from the Dashboard (or via an admin dispute) and confirm the webhook shows 200s under Developers › Webhooks.

## 5. Release (Vansh)

1. **App Store Connect › Pricing and Availability**: Canada (at least).
2. **App Store › 1.0 › Release this version.** Listing can take up to 24h to appear in search.
3. Landing page: add the App Store link (store URL `https://apps.apple.com/ca/app/id6796438083`).

## After launch

- Don't run `seedReviewerAccount.ts` on production again: it refuses live keys and would recreate demo users. The reviewer seed (`seedReviewerAccount.ts`) refuses live keys, so App Review of a future **native** build needs a plan (a real-card demo with a refund, or a test-mode reviewer path). OTA updates don't go through review.
- Watch Sentry and Stripe › Webhooks daily for the first week.
- Android: start the Play closed test (12 testers × 14 days) — see `claude/playstore-prep-status.md`.
- Lawyer review of `legal/terms.md` and `legal/privacy.md`.
