<p align="center">
  <a href="https://zoinkit.app"><img src="landing/assets/ZoinkTransparent.png" alt="Zoink" width="260"></a>
</p>

<h3 align="center">Need it once? Zoink it.</h3>

<p align="center">
  Zoink is a rental marketplace for Ontario university students.<br>
  Rent cameras, speakers, tools and more from students nearby, or lend yours and get paid.
</p>

<p align="center">
  <a href="https://apps.apple.com/ca/app/zoink/id6796438083"><img src="landing/assets/app-store-badge.svg" alt="Download on the App Store" height="48"></a>
</p>

<p align="center">
  <a href="https://zoinkit.app">Website</a> ·
  <a href="https://www.instagram.com/zoink.it">Instagram</a> ·
  <a href="https://zoinkit.app/support.html">Support</a>
</p>

<p align="center">
  <img src="docs/images/discover.jpg" alt="Browsing listings from students nearby" width="200">
  <img src="docs/images/listing.jpg" alt="A camera listing with its price and deposit" width="200">
  <img src="docs/images/book.jpg" alt="Picking dates and seeing the full price" width="200">
  <img src="docs/images/zoink-it.jpg" alt="Confirming a pickup with Zoink It" width="200">
</p>

## Status

| Platform | Status |
|---|---|
| iPhone | **Live** on the [App Store](https://apps.apple.com/ca/app/zoink/id6796438083) since December 2026 (iOS 15.1 or later) |
| Android | On the way to Google Play |

Zoink is open to students at the University of Toronto, Toronto Metropolitan, York, Ontario Tech, McMaster, Wilfrid Laurier, Waterloo and Guelph.

## How it works

1. **Find it.** Browse by category, distance and price, and message the owner.
2. **Request it.** Pick dates, up to 7 days (3 if there's a deposit). The owner accepts or declines.
3. **Pay in the app.** The rent is held on the renter's card and only charged at pickup. A deposit, if the owner set one, is a separate hold.
4. **Zoink It at pickup.** The owner takes photos, then both people tap Zoink It within five minutes to start the rental.
5. **Return it.** The renter takes photos and both tap again. The deposit is released and the owner is paid 24 hours later, unless someone reports a problem.

Owners keep 85% of the rental price ($2 minimum commission). Renters pay a 7.5% service fee ($1 minimum). Zoink doesn't sell insurance.

**Also in the app:** student email verification, on-campus pickup, chat, two-way reviews, push notifications, shareable listing links, disputes, reporting and blocking, and admin tools.

## Tech stack

| Part | Built with |
|---|---|
| App | React Native 0.81, Expo SDK 54, TypeScript, React Query |
| API | Node.js 22, Express 5, TypeScript, Zod |
| Database | PostgreSQL, Prisma 7 |
| Payments | Stripe and Stripe Connect |
| Services | Cloudinary (photos), AWS SES (email), Expo (push), MapTiler (maps), Sentry (errors) |
| Hosting | Railway (API), Vercel (website), EAS (app builds and updates) |

```text
backend/          API, database schema, scheduled jobs
frontend/         The mobile app
packages/shared/  Types and business rules used by both
landing/          The website
legal/            Source text for the Terms and Privacy Policy
docs/             Engineering and launch docs
```

Rules such as fees, deposits and rental limits live once in `packages/shared`, so the app shows exactly what the server enforces.

## Run it locally

You need Node 22 and PostgreSQL. Stripe, email and photo storage are optional: without keys, payments are mocked and email codes are printed in the backend log.

**1. Create `backend/.env`:**

```env
NODE_ENV=development
DATABASE_URL="postgresql://youruser@localhost:5432/zoink"
JWT_SECRET="any-long-random-string"
```

**2. Create `frontend/.env`:**

```env
EXPO_PUBLIC_API_URL="http://localhost:3000"
```

On a real phone, use your computer's local IP address instead of `localhost`.

**3. Install and start the API**, from the repo root:

```bash
npm install
npm run generate
(cd backend && npx prisma migrate dev)
npm run dev:backend
```

Check it at `http://localhost:3000/health`.

**4. Start the app** in a second terminal:

```bash
npm run dev:frontend
```

Stripe's payment screen needs an EAS development build rather than Expo Go. All variables are listed in the [engineering reference](docs/engineering-reference.md#environment-variables).

## Tests

```bash
npm run test:backend
npm run typecheck:backend
npm run typecheck:frontend
(cd frontend && npm test)
(cd packages/shared && npm test)
```

The [integration tests](backend/src/integration-tests/README.md) also need a separate test database, and some need Stripe test keys.

## Docs

| Doc | What's in it |
|---|---|
| [Engineering reference](docs/engineering-reference.md) | Booking and payment states, API routes, money rules, configuration, releasing |
| [Codebase overview](CODEBASE_OVERVIEW.md) | File-by-file map |
| [Product brief](PRODUCT.md) | Who Zoink is for and design principles |
| [Launch checklist](docs/launch-checklist.md) | Store and production setup steps |
| [Store docs](docs/store/) | App Store and Google Play listing details |
| [Hardening report](docs/hardening-report.md) | Security, performance and reliability work |

## Contact

Questions or problems with the app: [zoinksupport@gmail.com](mailto:zoinksupport@gmail.com). Read the [Terms](https://zoinkit.app/terms.html) and [Privacy Policy](https://zoinkit.app/privacy.html).
