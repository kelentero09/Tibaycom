# Testing

## Summary

| Suite | Tool | Count | Runs against |
|---|---|---|---|
| Unit | Vitest | 58 | Pure functions in Node |
| Integration | Vitest + Miniflare (via `wrangler`'s `getPlatformProxy`) | 83 | Real route handlers with real in-memory D1 and R2 |
| End-to-end | Playwright (Chromium, desktop + phone viewport) | 20 | The built Worker in the local Workers runtime |
| Smoke | Node scripts over HTTP | ~50 + 28 checks | The built Worker in the local Workers runtime |

```bash
pnpm lint && pnpm typecheck
pnpm test                    # unit + integration (~1.5 min)

pnpm build:worker            # e2e and smoke tests use the built Worker
pnpm e2e:prepare             # isolated database + secrets (.wrangler/e2e-state, .wrangler/e2e.env)
pnpm exec playwright install chromium   # once
pnpm test:e2e                # starts `pnpm e2e:serve` itself

# Smoke tests: start the Worker in one terminal, run the scripts in another (each expects a fresh `pnpm e2e:prepare`)
pnpm e2e:serve
node scripts/smoke-admin.mjs
node scripts/smoke.mjs
```

The browser and smoke tests run on their **own** database folder and their own secrets file with no PayPal, Resend or Google keys (so the Subscribe button is hidden there and paid features are checked with the seeded Premium account). They never touch your dev data in `.wrangler/state` and never call a real provider, whatever is in your `.dev.vars`. (`pnpm db:seed`, by contrast, replaces your dev database.)

## How the integration tests work

`tests/integration/harness.ts` starts Miniflare's D1 and R2 (no persistence), applies every file in `migrations/`, and installs that environment for the server modules. Route handlers are imported and called directly with real `Request` objects. Only two things are faked:

- **The session lookup** (`@/server/auth`): the user named by an `x-test-user` header is loaded from the real `user` table. Authorisation, ownership checks, rate limits and all SQL are the production code.
- **Outbound HTTP** (PayPal, Turnstile, Resend, the alert chat webhook): a `fetch` stub that records requests and plays PayPal's part — the OAuth token endpoint (only for the right client id and secret), subscription lookup, subscription cancel, and verify-webhook-signature (succeeds only for our webhook id and an untampered, signed delivery). Tests register what "PayPal knows" with `paypalSubscription()` and build deliveries with `paypalWebhook()`; `outbound.paypalDown` simulates an outage.

This means the SQL-level guarantees (atomic limits, idempotent subscription sync, the unique sale id) are exercised against a real SQLite engine, including under `Promise.all` concurrency.

## Coverage by requirement

### Unauthorized access
- Every protected endpoint returns 401 without a session; cross-site and Origin-less writes return 403 even with a session; banned users are rejected (integration, e2e, smoke).
- Admin endpoints return 403 for normal users **and** for admins without 2FA; admin pages redirect (integration, e2e, admin smoke).
- IDOR: a second user cannot edit, delete, duplicate or view another user's project, photo or quotation — all 404 — and cannot claim another user's PayPal subscription (409, audited as `user_mismatch`) (integration, smoke).
- Mass-assignment: extra fields such as `userId`, `status`, `username` in a profile update are ignored (integration).
- Cron endpoint is 404 without the shared secret (integration, e2e, smoke); an unsigned PayPal webhook is refused (e2e, smoke).

### Subscription bypass
- 8 parallel project creations on Free → exactly 2 succeed; same for monthly quotations; 6 parallel uploads into one project → exactly 2 land, and rejected uploads leave nothing in storage (integration).
- Premium: 10 photos per project (11th refused), 12 parallel quotations all succeed with unique numbers (unlimited), the 51st project is refused (integration).
- An admin-saved plan configuration in the old shape is rejected (422) rather than half-applied (integration).
- Deleting a quotation does not refund quota; duplicating consumes quota (integration).
- Premium-only cover photo and quotation history return 402 on Free (integration, smoke).
- A subscription whose period has ended is treated as Free immediately, even while its row still says `active` (integration).
- Approval in the browser alone never activates Premium: activating a subscription PayPal shows no payment for leaves the user on Free (`pending`); made-up, malformed (including an SQL-injection string) and unauthenticated activations grant nothing (integration); a made-up subscription id grants nothing against the built Worker (smoke).
- One user cannot claim another user's PayPal subscription (integration).
- One-time payments (`tests/integration/billing-one-time.test.ts`): the server sets the price; approval alone grants nothing; a payment is applied exactly once across repeat calls and the webhook; another member cannot finish someone's order; underpaid and foreign-currency payments are refused; paying early adds time after the current period; the period ends without any further charge (reminder first, then Free); a full refund removes only the refunded time (integration).
- Subscriptions to plans that are not Tibay PH's, payments in another currency, and subscriptions created for accounts that do not exist are ignored or rejected and audited (integration).

### Duplicate payments
- The same `PAYMENT.SALE.COMPLETED` event delivered three times concurrently, plus the browser's activate call racing it, plus a later re-delivery and a replay of the same sale under a new event id → one subscription period, one `paid` payment row, one `payment.paid` audit entry, one email (integration).

### PayPal payments and webhooks (`tests/integration/billing.test.ts`)
- Authenticity: forged, header-less (unsigned) and tampered deliveries are rejected with 401, change nothing and are each audited as `webhook.signature_invalid` (integration).
- When PayPal cannot be reached to verify a delivery the webhook answers 503 (retry) instead of dropping the event; the retry then succeeds (integration).
- A genuine event that PayPal's API does not back with a payment changes nothing; an unbacked sale notification is answered with 500 so it is retried, never applied (integration).
- Success path activates Premium, links the PayPal subscription id, records fee and net, audits and emails the customer; the period is PayPal's next billing time plus the 3-day grace for monthly and about a year for annual (integration).
- The browser's activate call alone activates Premium when the webhook is delayed — after asking PayPal; it fails cleanly (502, still Free) when PayPal is unavailable (integration).
- Full refund revokes Premium, cancels the PayPal subscription and records the amount once (re-delivery is idempotent; PayPal's later `CANCELLED` notice does not bring Premium back); a partial refund keeps Premium (integration). A refund event without an amount raises an alert instead of revoking (integration, `fixes.test.ts`).

### Renewal, cancellation and expired subscriptions
- Each renewal charge extends the period by one interval and records its own payment; the welcome email is sent only once (integration).
- A failed renewal (`BILLING.SUBSCRIPTION.PAYMENT.FAILED`) adds no time and is recorded as a `failed` payment with PayPal's reason (integration).
- Premium is restored with a fresh period when PayPal's retry succeeds after the account lapsed (integration).
- Cancelling from the site calls PayPal's cancel API and keeps Premium until the paid period ends; if PayPal is unreachable the call fails (502) and nothing is marked cancelled; PayPal's own `CANCELLED` echo changes nothing (integration).
- A cancellation made in the member's PayPal account is followed (integration).
- Daily job marks lapsed subscriptions `expired`, emails the owner, and deletes nothing; the account is back on Free limits (integration).
- Ending-soon reminders go only to periods that will not renew by themselves (e.g. complimentary grants), once; none to PayPal-backed subscriptions or after the user turns the reminder off (integration).
- Cancelling with no active subscription is refused (409) (integration).

### Malicious uploads
- SVG with script, HTML, PHP, executables, GIF, PDF, empty and oversized files are rejected regardless of claimed type (unit + integration + smoke).
- Stored keys are server-generated; `/img` rejects path traversal and foreign prefixes and serves with `nosniff` and a fixed content type (unit + integration).
- Replacing an image deletes the old object; orphan cleanup removes unreferenced objects only after the grace period (integration).

### Incorrect quotation calculations
- Integer-centavo maths for classic floating-point traps (0.1 × 3, 1.1 × 1.10), half-up rounding, percentage and fixed discounts, discount capped at subtotal, VAT on the discounted amount, 100-line no-drift check (unit).
- Invalid quotations rejected: no items, zero quantity, negative or fractional-centavo prices, >100% discount or tax, validity before issue date, absurd amounts (unit + integration).
- The server recomputes totals and ignores client-supplied totals (integration).
- Browser: a typed quotation shows ₱10,503.36 live, saves with the same total, and downloads a PDF (e2e). The PDF layout (left-aligned columns, totals under the Amount column) was checked visually from a real download.

### Admin metrics
- MRR normalises annual plans (price ÷ 12), ARR = MRR × 12, complimentary grants contribute ₱0 (unit); verified against seeded data on the rendered dashboard: ₱1,529.50 / ₱18,354.00 (admin smoke).
- Collections, fees, refunds and net are computed from `payments` and match direct SQL sums; recurring revenue and cash collected are separate figures (integration).
- CSV export escapes quotes and neutralises spreadsheet formulas (unit).

### Requests inbox, share links, photo order, alerts (integration + e2e)
- A visitor request is stored and emailed; it is still stored when the email fails; only the owning professional can read-mark, archive or delete it; requests older than 180 days are purged.
- Photo order: the first photo is the cover; incomplete, duplicated or foreign id lists and other users are rejected; new uploads append after the chosen cover.
- Share link: off by default; 256-bit token; shows the latest saved version; wrong, malformed and injected tokens return nothing; cannot be toggled by another user; turning it off kills the old link and re-enabling issues a new token; hidden while the owner is suspended; gone when the quotation is deleted.
- Alerts: first failure notifies by email and chat webhook; repeats are throttled to one per hour while still counted; a burst sends one notification; an email outage alerts through the webhook only; alerting can never break the request that reported the problem; test alerts are admin-only.
- Browser: visitor sends a request → professional sees it in the inbox → creates a quotation → shares a link → signed-out client opens it (read-only, noindex) → link turned off returns 404. Language toggle switches to Filipino and back. Hitting a plan limit opens the upgrade dialog.
- Custom professions: listed and typed values accepted, case-insensitive de-duplication, markup/junk rejected, maximum of 6 (unit).

### Admin area
- Real TOTP enrolment (script computes RFC 6238 codes), wrong code rejected, then all 12 admin pages render; ban/unban hides and restores a public profile; export and audit entries appear (admin smoke).

### Responsive and accessibility
- Ten public pages checked on desktop and a Pixel 7 viewport for: exactly one `<h1>`, a title, `lang`, no horizontal overflow, no image without `alt` (e2e).
- Built in: labelled form controls with associated hints/errors, focus-visible outlines, skip link, Radix dialogs and menus (focus trap, Escape, ARIA), table headers with scope, reduced-motion support, text contrast from the design tokens, charts with a table alternative.
- **Not done:** an automated axe scan and manual screen-reader testing. Recommended before launch.

### Performance
- Worker bundle: **2.34 MiB gzipped** (free-plan limit 3 MiB) — reported by the CI dry-run step.
- Sign-in (scrypt) measured at ~170–200 ms wall-clock in the local Workers runtime.
- Pagination uses `LIMIT n+1` instead of `COUNT(*)`; directory and admin lists are single indexed queries; PDF, QR and the location list are lazy-loaded in the browser.
- **Not done:** load testing and Lighthouse runs against a deployed environment — these need the real Cloudflare network to be meaningful.

## Regression

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit + integration tests, the Worker build and a deploy dry-run on every push and pull request, then the Playwright suite against the built Worker.

## Known gaps

- PayPal itself is faked (the `fetch` stub above); the real Subscribe button, PayPal's signature verification and real webhook payloads are not exercised by any automated test. A sandbox rehearsal must be run before going live (`DEPLOYMENT.md`, step 7) — in particular to confirm that the REST app's credentials can read subscriptions created through the button and that real webhook deliveries verify.
- There is no local payment simulator: the browser and smoke suites cannot complete a purchase. They check that payment endpoints refuse unverified input and use the seeded Premium account for paid features.
- The Playwright login relies on Cloudflare's Turnstile test widget, so e2e needs internet access.
- Google / Facebook sign-in is configured but **not** exercised by automated tests (it needs a real Google account and consent screen). Test it by hand once the redirect URI is set.
- No tests for email rendering beyond "was sent with the right subject and recipient".
