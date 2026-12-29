# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Brand, imagery, and copy rules agreed with the owner live in AGENTS.md. Record new durable design decisions there, not here.

@AGENTS.md

## Commands

```bash
npm ci --include=dev                              # deps are "latest" in package.json, so the lockfile is what pins them
npm run dev
npm run typecheck
npm test                                          # Vitest, src/**/*.test.{ts,tsx}
npx vitest run src/lib/orders.test.ts -t "stock"  # one file, one test name pattern
npm run test:e2e                                  # Playwright, starts or reuses the dev server on port 3000
npx playwright test tests/e2e/smoke.spec.ts --project=mobile -g "pilot form"
npm run build                                     # check:content, check:seo, check:business, then next build
```

- `npm run lint` is broken: it calls `next lint`, which this Next.js version no longer has. Use typecheck and tests.
- `.npmrc` points the npm cache at a path on the owner's Mac. Elsewhere, pass `--cache <dir>`.
- Cloud containers may set `NODE_ENV=production` (npm then skips dev dependencies) and `PORT` (the e2e config needs 3000). Unset or override them.
- Before `npm run dev` or `npm run test:e2e`, make sure `MONGODB_URI` and `RESEND_API_KEY` are not set in the shell or `.env.local`. The pilot form test submits an application, so with real values it writes to that database and sends emails. With them unset the form uses its memory fallback and the test passes.
- `check:content` fails the build on any em dash character in any `.ts`, `.tsx`, `.md`, `.mdx`, `.json`, or `.css` file in the repo, including comments, docs, and this file.

## Architecture

Next.js App Router on Vercel, with three concerns sharing one codebase: the marketing site, pilot applications, and a single-product store with an admin area. Domain logic lives in `src/lib`; routes and server actions are thin wrappers around it.

### Store and payments

- `src/lib/store.ts` is the only source of price, GST, box contents, and checkout validation. Amounts are integers in paise and `unitPricePaise` includes GST. It is what live customers are charged, so check it for leftover test prices before any deploy.
- Checkout flow: `POST /api/orders` expires stale orders, reserves stock atomically, saves the order, then creates the Razorpay order. Stock is held for `RESERVATION_MINUTES`.
- Payment is confirmed by two independent paths, the browser (`/api/orders/verify`) and the webhook (`/api/webhooks/razorpay`). Both must go through `confirmPaidOrder`, which relies on `markOrderPaid` being idempotent so stock and emails are handled once. Never mark an order paid from browser data alone.
- Refunds likewise arrive from the admin action or the Razorpay dashboard webhook, and both go through `applyRefund`.
- `src/lib/orders.ts` holds the order state machine. Change status with conditional updates on the current status (`transitionOrder` and similar) and append to `events`. Problems that need a person set `needs_attention`, which the admin area shows.
- Webhook event ids are stored to drop duplicates. On failure the id is deleted and a 500 returned so that Razorpay retries.
- Customers have no accounts. `/order/[orderNumber]?t=...` uses a private token; only its hash is stored, so emails sent from the webhook path cannot include the status link.
- `isStoreEnabled()` is always true outside Vercel production. In production it needs `STORE_ENABLED`.

### Admin

`/admin` uses emailed single-use sign-in links, restricted to `ADMIN_EMAILS`. There is no middleware protection: every admin page, server action, and route must do its own session check (`requireAdmin()` in pages and actions). `src/proxy.ts` only adds noindex headers on non-production deployments.

### Data and email

- `getDatabase()` in `src/lib/mongodb.ts` returns null without `MONGODB_URI` and creates all indexes on first connection, including the TTL indexes that enforce data retention. Add new indexes there.
- Without a database, the pilot form falls back to memory outside production. The store has no fallback and returns 503 without MongoDB and Razorpay keys.
- The daily cron `/api/cron/retry-notifications` retries pilot emails, deletes old applications, and expires unpaid orders. It does not retry order emails.
- `GET /api/health` reports the deployed commit and which settings are present, without values. Use it first when production misbehaves.
- `.env.example` is incomplete. The code also reads `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `STORE_ENABLED`, `STORE_INITIAL_STOCK` (only used to create the first stock record), `ADMIN_EMAILS`, and `ORDER_NOTIFICATION_EMAIL`.

### Content and SEO

- `src/lib/business.ts` holds the public contact details and store policy terms used across pages. Values like `"[PLACEHOLDER]"` fail the build. Update `storePolicy.lastUpdated` when terms change.
- `src/lib/site.ts` provides metadata and JSON-LD helpers. A new public page needs `pageMetadata`, plus manual entries in `src/app/sitemap.ts` and, where relevant, `src/lib/llms.ts`.
- Insights are MDX files in `content/insights`. Drafts show in development but not in production. Publishing one (`draft: false`) requires a named reviewer, `reviewedAt`, and a source, unless it is tagged `Company update`. Do not invent these to pass the check.
- The legal name is spelled `AiraLexo Solutions Private Limited` in `business.ts`, which says it must match the Certificate of Incorporation, but `Aira Lexo Solutions Private Limited` in AGENTS.md, the README, `llms.ts`, and several pages. Ask the owner before unifying them.

### Styling and tests

- Styles are mostly semantic classes in `src/app/globals.css` built on custom properties (`--violet`, `--mint`, `--porcelain`), not Tailwind utilities in the markup.
- Database tests use `src/test/fake-mongo.ts`, which supports only the Mongo operators already in use and throws on others. Extend it when a query needs a new one.
- The e2e tests assert exact headings, policy text, and dates, so copy changes often need matching test changes.
