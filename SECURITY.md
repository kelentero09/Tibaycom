# Security

How Tibay PH protects accounts, payments and data — and what is deliberately left to the operator. Each control names where it lives so it can be audited.

## Reporting a vulnerability
Email the address configured as `SUPPORT_EMAIL` with details and reproduction steps. Please do not open a public issue for security problems.

## Authentication and sessions (`src/server/auth.ts`, `src/server/password.ts`)

- **Better Auth**, email + password. Passwords are 10–128 characters, hashed with **scrypt** (N=16384, r=16, p=1, 64-byte key, per-password random salt) using the Workers runtime's native `node:crypto`, compared in constant time.
- **Email verification is required** before a session is issued (`requireEmailVerification`). Verification and reset links are single-purpose, expiring tokens.
- Password reset revokes all sessions. Changing the password from settings revokes other sessions.
- Session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production; sessions live in D1, so banning a user or deleting their sessions takes effect on the next request (no cookie cache).
- **Two-factor authentication (TOTP + backup codes)** is available to everyone and **mandatory for administrators**: `requireAdmin()` and `route({ access: 'admin' })` both reject an admin without 2FA.
- **Brute-force protection**: Better Auth rate limits stored in D1 — sign-in 8 / 5 min, sign-up 6 / hour, password reset 4 / hour, 2FA 8 / 5 min per IP — plus Turnstile on sign-up, sign-in and password-reset requests. 2FA verification additionally locks after repeated failures.
- The forgot-password response is identical whether or not the account exists. Post-login redirects accept same-site relative paths only.

### Social sign-in
- Google / Facebook through Better Auth (authorization-code flow with state and PKCE handled by the library). Enabled only when credentials are configured.
- Account linking requires a matching email. Google is trusted outright (it always verifies addresses); a Facebook login is linked only when Facebook reports the email as verified.
- **Administrators can never use social sign-in**: a database hook blocks linking a social account to an admin, and `scripts/make-admin.mjs` deletes linked social accounts on promotion. Otherwise a Google login would bypass the mandatory TOTP step.
- Users without a password cannot be asked for one: account deletion for them requires a recent sign-in instead.

## Authorisation (`src/server/http.ts`)

- Every application API route is wrapped in `route({ access })`: `public`, `user` or `admin`. There is no client-side-only protection anywhere. Three routes authenticate differently by design: the PayPal webhook (signature), the daily cron (shared secret) and Better Auth's own handler (`/api/auth/*`).
- **Better Auth's admin plugin endpoints are blocked.** The plugin is used only for its `role` and `banned` fields; its HTTP endpoints (`/api/auth/admin/*`: set-role, impersonate, set-user-password, remove-user and the rest) check the role alone, with no 2FA requirement and no audit entry, so the auth route answers 404 for all of them.
- **RBAC**: `admin` requires `role = 'admin'` **and** 2FA. Admin pages call `requireAdmin()` in the layout and again in each page.
- **Ownership / IDOR**: mutations never trust an id alone. Queries include the owner in the `WHERE` clause (`... AND profile_id = <caller's profile>`, `... AND user_id = <caller>`), so another user's id matches nothing and returns 404.
- **Admin actions** go through one endpoint with a per-action Zod schema; each writes an `audit_logs` row with actor, target, metadata and IP. Admins cannot ban themselves or other admins from the dashboard. Promotion to admin is only possible with database access (`scripts/make-admin.mjs`).

## Subscription and limit enforcement

- Premium is computed on the server from `subscriptions` (`status = 'active' AND current_period_end > now`) on every request. Nothing in the browser can grant it.
- Project, photo and monthly quotation limits are enforced **atomically in SQL** (`INSERT … SELECT … WHERE count < limit`, conditional upsert), so parallel requests cannot slip past a limit.
- Premium-only features are refused server-side: cover upload (402), quotation history (402), logo on quotations (the logo URL is never sent to Free accounts).

## Payments (`src/server/paypal.ts`, `src/server/billing.ts`, `src/app/api/billing/paypal/activate/route.ts`, `src/app/api/webhooks/paypal/route.ts`)

- Payment details are entered in **PayPal's own window** (the JS SDK Subscribe button). Tibay PH never receives or stores card or account details (keeps the app out of PCI scope beyond SAQ-A).
- **The price is checked on the server.** The amount is fixed on the PayPal billing plan, and the server accepts a subscription only if its plan id is one of ours (`PAYPAL_PLAN_MONTHLY` / `PAYPAL_PLAN_ANNUAL`). Because the subscription is created by PayPal's button in the buyer's browser, the first time a subscription is seen the server also reads the plan's price from PayPal and refuses (and alerts on) any payment below it (`amount_mismatch`).
- **No automatic charge without consent.** The default checkout is a one-time PayPal payment that never repeats. Auto-renewal is a separate choice, and its Subscribe button is rendered only after the member ticks a box agreeing to the recurring charge.
- **One-time payments are priced and owned by the server.** `POST /api/billing/paypal/order` creates the PayPal order at the configured price and stores it as a pending payment for the signed-in member. `POST /api/billing/paypal/capture` refuses an order that is not that member's (404, before any money is taken), and time is added only when PayPal's API shows a completed PHP capture of at least the stored amount. The pending→paid flip is one atomic statement, so a payment is applied once however many times the browser or the webhook reports it.
- **One live subscription per account.** If an account that already has an active PayPal subscription pays for a second one, the existing link is kept, the second is cancelled at PayPal automatically and the owner is alerted to refund it.
- **Ending Premium ends the charges.** Deleting an account, an admin revoking Premium and banning a member all cancel the PayPal subscription first. Deletion and revoke are refused if PayPal cannot be reached; a ban goes ahead and alerts the owner to cancel by hand.
- **Approval in the browser grants nothing.** After approval the browser posts only the subscription id to `POST /api/billing/paypal/activate` (signed-in users only, id format checked, rate limited). The id is a pointer: the server fetches the subscription from PayPal's API with its own credentials and grants Premium only if all of these hold — status `ACTIVE`, plan id is ours, PayPal shows a completed payment, currency is PHP, and `custom_id` (set to the Tibay PH user id when the button created the subscription) equals the signed-in user. One user cannot claim another user's subscription.
- **Webhook authenticity**: each delivery's `Paypal-Transmission-*` / `Paypal-Auth-Algo` / `Paypal-Cert-Url` headers and raw body are sent to PayPal's **verify-webhook-signature API** together with our `PAYPAL_WEBHOOK_ID`; only `verification_status = SUCCESS` is accepted. The body is embedded byte-for-byte, so a tampered body fails. Because the check is bound to our webhook id and environment (`PAYPAL_ENV`), a sandbox event or one meant for another app does not pass on this deployment. Invalid deliveries get 401 and are audited; if PayPal cannot be reached to verify, the endpoint answers 503 so PayPal retries rather than the event being lost.
- **Replay protection**: processed event ids are stored in `webhook_events`; a repeated id is acknowledged and ignored. Each refund is additionally claimed by its own PayPal refund id before its amount is added, so one partial refund delivered twice (even at the same moment) is counted once.
- **Unsigned traffic costs nothing**: a request without PayPal's signature headers is refused before the body is read or the database is touched.
- **Server-side verification**: the webhook body is treated as a notification only. The subscription is always re-fetched from PayPal's API before anything is granted, extended or ended.
- **Idempotency**: `syncPaypalSubscription()` uses single atomic statements and only ever moves the period end forward; `payments.provider_payment_id` (the PayPal sale id) and `subscriptions.provider_subscription_id` are unique — duplicate deliveries, replays under a new event id and the webhook/browser race are no-ops.
- **Integrity checks before granting**: unknown plan, wrong currency, underpaid amount, missing or mismatched owner, banned owner, duplicate subscription and unknown user are rejected and audited (`payment.rejected` with the reason). A charge for an account that no longer exists, a banned account or an underpaid amount also alerts the owner. An overdue or not-yet-paid subscription stays pending.
- **Refunds**: a full refund (or reversal) of the payment that currently grants access revokes Premium and cancels the PayPal subscription so the customer is not charged again; a refund event without an amount never revokes anything and alerts the owner instead.
- **Cancellation** calls PayPal's cancel API; if PayPal cannot be reached nothing is marked as cancelled and the member is told to retry.
- **Expiry is confirmed with PayPal.** Before the daily job marks a PayPal-backed subscription as ended, it asks PayPal: a renewal whose webhook was lost is applied instead, and nothing is announced if PayPal cannot be reached.
- Payment events write audit entries (`subscription.activated`, `payment.paid`, `payment.failed`, `payment.refunded`, `payment.rejected`, `payment.activation_refused`, `subscription.renewal_stopped`, `subscription.cancelled`, `webhook.signature_invalid`).
- There is no payment simulator or test back door. Until `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` and both plan ids are set, the Subscribe button is hidden and the activation and webhook endpoints answer 503.

> **To confirm in the PayPal sandbox before going live:** the integration has only been exercised against a faked PayPal API. `DEPLOYMENT.md` step 7 verifies one real subscription, webhook, cancellation and refund end to end, including that the REST app's credentials can read subscriptions created through the Subscribe button.

## Shared quotation links
- The link token is 32 bytes from the platform CSPRNG (base64url). Lookups require the exact format and use a bound parameter and a unique index.
- The page is `noindex, nofollow`, sets `referrer: no-referrer` so the token is not leaked to sites the client clicks through to, and is listed in `robots.txt`.
- Only the owner (and only on a quotation their plan lets them open) can create or revoke a link; revoking nulls the token and re-enabling issues a new one.
- The link is hidden while the owner's profile is suspended. Anyone holding the link can view that one quotation — the UI tells the owner this before sharing.

## Requests inbox
- Stored requests contain a visitor's name, contact and message. Only the receiving professional can read, archive or delete them (ownership is in the SQL `WHERE`).
- Retention is 180 days, enforced by the daily job; the Privacy Policy states this.

## Input handling

- Typed ("Other") professions are restricted to letters, numbers and basic punctuation (2–40 characters), de-duplicated case-insensitively, and only ever rendered as text.
- **Validation**: every request body is parsed with Zod (`src/lib/validation.ts`, `src/lib/quotation.ts`), with length limits and a body-size cap.
- **SQL injection**: all queries use Drizzle with bound parameters. Raw SQL uses the `sql` template tag (parameterised). `LIKE` patterns escape `%`, `_` and `\`.
- **XSS**: user content is only ever rendered as React text (auto-escaped). No user HTML is accepted or rendered; the single `dangerouslySetInnerHTML` is server-built JSON-LD with `<` escaped. Social links must be `https://` on facebook.com / fb.com / m.me / messenger.com; `javascript:` and look-alike hosts are rejected. Email templates HTML-escape every value.
- **CSRF**: state-changing API requests must carry an `Origin` equal to the site (`assertSameOrigin`), on top of `SameSite=Lax` cookies. Better Auth enforces its own origin checks. The webhook and cron endpoints use a signature / shared secret instead of cookies.
- **CSV export** escapes quotes and prefixes formula-like cells (`= + - @`) to prevent spreadsheet injection.

## File uploads (`src/server/storage.ts`)

- Only JPEG, PNG and WebP, identified by **magic bytes** — the client's MIME type and filename are ignored, so SVG, HTML, GIF, PDF and executables are rejected.
- 1.5 MB hard cap, checked from `Content-Length` and again after reading.
- Object keys are generated by the server (`kind/userId/uuid.ext`); `/img` only serves keys matching that exact pattern, with a fixed allow-listed `Content-Type`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.
- The R2 bucket is **private**: no public bucket URL exists; the Worker is the only reader. Nothing sensitive is stored in R2 — only public profile and portfolio images.
- Images uploaded through the site are re-encoded in the browser first, which removes EXIF metadata (including GPS position). This is not enforced on the server: a file sent straight to the upload API is stored as received.
- Upload endpoints are rate limited (60 / hour per user). Plan limits cap projects and photos per project; community post photos are capped per post (and by the hourly limit), not per account.

## HTTP hardening (`next.config.ts`)

`Content-Security-Policy` (self-only, Turnstile allow-listed, PayPal allow-listed — `https://*.paypal.com` and `https://*.paypalobjects.com` in `script-src`, `img-src`, `connect-src` and `frame-src`, which the Subscribe button needs; Meta Pixel allow-listed — `https://connect.facebook.net` in `script-src` and `https://www.facebook.com` in `img-src` and `connect-src`, used only when `META_PIXEL_ID` is set and the visitor has accepted the banner — no framing, no objects), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and no `X-Powered-By`.

Known limitation: `script-src` and `style-src` include `'unsafe-inline'` because Next.js inlines its hydration payload and the chart/dialog libraries set inline styles. A nonce-based CSP is a possible future hardening; the absence of any user-supplied HTML is the primary XSS defence.

## Rate limiting

| Scope | Limit |
|---|---|
| Sign-in / sign-up / reset / 2FA | See *Authentication* |
| Quotation request to a professional | 5 / hour per IP + Turnstile |
| Report a profile | 5 / hour per IP + Turnstile |
| Contact form | 3 / hour per IP + Turnstile |
| Uploads | 60 / hour per user |
| Profile / project / quotation writes | 60–120 / hour per user |
| PayPal activation (confirming a subscription) | 60 / hour per user |
| Subscription cancel | 20 / hour per user |
| Admin actions / exports | 300 / 30 per hour per admin |

Counters are stored in D1 (one atomic upsert), so they hold across Worker isolates. For volumetric attacks, enable Cloudflare's WAF rate-limiting rules on the zone as an outer layer — this needs a custom domain; the free `workers.dev` address has no zone to attach rules to. Note that every rate-limit check, including a refused one, is a database write: a flood can use up the daily write allowance, which is the reason to add that outer layer before launch.

## Secrets

- Secrets are **never** in the repository: `.dev.vars` (git-ignored) locally, `wrangler secret put` in production. `.env.example` lists every name; the only value in it is Cloudflare's public always-pass Turnstile test secret, which must never be used in production.
- **Do not keep secrets in a `.env` file.** The Worker build copies `.env*` files into the bundle as fallback values, so a secret there ends up inside the deployed script. `.dev.vars` is not bundled; `pnpm check:bundle` reports any secret-looking name it finds in a build.
- `wrangler.jsonc` `vars` holds only non-secret configuration (site URL, sender address, Turnstile **site** key, `PAYPAL_ENV` and the two PayPal plan ids).
- Server modules import `server-only`, so a secret-bearing module cannot be bundled into client JavaScript.
- Required secrets: `BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `CRON_SECRET`. Needed for payments (read with `optionalEnv()`; the Subscribe button stays hidden until all three are set): `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`. The client id is also sent to the browser to load PayPal's SDK — it is a public identifier; the secret and webhook id never leave the server. Optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`, `ALERT_WEBHOOK_URL`.
- Downloaded OAuth credential files (`client_secret*.json`) are git-ignored.

## Audit logging

`audit_logs` is append-only from the application's point of view (no update or delete path exists). It records administrative actions, payment events, account deletion, exports, rejected webhooks and the daily job. Super Admins can search and export it.

## Backups and recovery

See `DEPLOYMENT.md` → *Backups and recovery* (D1 Time Travel, scheduled SQL exports, R2 considerations, restore drill).

## Philippine Data Privacy Act (RA 10173) considerations

Implemented in the product:
- **Consent and transparency**: explicit consent checkbox at registration linking to the Privacy Policy and Terms; the policy lists what is collected, why, processors and retention.
- **Data minimisation**: visitor quotation requests are kept only for the receiving professional and deleted after 180 days; the professional's contact email is not shown on their profile (it does appear on quotations they send, as the business contact); IP addresses are kept only in sessions, rate-limit counters and audit entries.
- **Data subject rights**: users can view and correct their data from their profile, hide their profile, and **delete their account** (profile, projects, photos, quotations and R2 images are erased and any PayPal subscription is cancelled first; payment rows are retained for accounting with the user link removed). Quotation requests the member sent to professionals stay in those inboxes until the normal 180-day retention removes them.
- **Security measures**: the controls in this document, including admin 2FA and audit logs.

Operator responsibilities before launch (not solvable in code):
- Appoint a **Data Protection Officer** and, if the NPC's thresholds apply, register with the National Privacy Commission.
- Complete the Privacy Policy and Terms templates with the legal entity's name and address and have them reviewed by counsel.
- Sign or accept data-processing terms with Cloudflare, PayPal and Resend (cross-border processing).
- Keep a breach-response procedure: qualifying breaches must be notified to the NPC and affected data subjects within 72 hours of knowledge.
- Professionals enter their own clients' details in quotations; the Terms place responsibility for a lawful basis on them — confirm this allocation with counsel.

## Not implemented (accepted risks / future work)

- Nonce-based CSP (see above).
- Passkeys.
- Alert messages can include short error text from providers; they are sent only to the owner's configured email and webhook.
- Automated malware scanning of uploads (mitigated by strict image-only sniffing and serving headers).
- A separate append-only store for audit logs outside D1.
