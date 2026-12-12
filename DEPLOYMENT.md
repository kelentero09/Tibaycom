# Deployment

> **Nothing has been deployed.** Production deployment and live payments require the owner's explicit approval. Follow these steps in order; steps marked **(approval)** are the points of no return.

## What you need

| Service | Plan | Used for |
|---|---|---|
| Cloudflare | Free (see *Costs*) | Workers, D1, R2, Turnstile, DNS |
| A domain on Cloudflare | — | Custom domain, HTTPS, email sender domain |
| PayPal | Business account (the one that owns the two billing plans) | Subscription payments (fees per transaction) |
| Resend | Free (100 emails/day, 3,000/month at the time of writing) | Transactional email |

## 1. Create Cloudflare resources

```bash
pnpm exec wrangler login
pnpm exec wrangler d1 create tibay              # copy the database_id it prints
pnpm exec wrangler r2 bucket create tibay-media
```

Put the `database_id` into `wrangler.jsonc` (`d1_databases[0].database_id`). Keep the R2 bucket **private** — do not enable public access or an r2.dev URL; images are served through the Worker.

Create a **Turnstile** widget (Cloudflare dashboard → Turnstile) for your domain and note the site key and secret key.

## 2. Production configuration

Edit `wrangler.jsonc` → `vars` (non-secret values only):

```jsonc
"vars": {
  "APP_ENV": "production",
  "PUBLIC_SITE_URL": "https://your-domain.ph",
  "SUPPORT_EMAIL": "support@your-domain.ph",
  "EMAIL_FROM": "Tibay PH <no-reply@your-domain.ph>",
  "TURNSTILE_SITE_KEY": "<your real site key>",
  "PAYPAL_ENV": "sandbox",              // "sandbox" for the rehearsal (step 7), "live" at go-live (step 8)
  "PAYPAL_PLAN_MONTHLY": "P-…",         // plan ids from the SAME environment as PAYPAL_ENV
  "PAYPAL_PLAN_ANNUAL": "P-…"
}
```

The repository's `wrangler.jsonc` currently holds `PAYPAL_ENV: "live"` and the two **live** plan ids. Live plan ids do not exist in the sandbox, so the rehearsal needs sandbox values here (see step 6).

Tip: to keep local development unchanged, put production values in a Wrangler environment (`"env": { "production": { "vars": { … }, "d1_databases": [ … ], "r2_buckets": [ … ] } }`) and deploy with `--env production`.

Set secrets (each command prompts for the value; nothing is written to disk):

```bash
pnpm exec wrangler secret put BETTER_AUTH_SECRET        # openssl rand -base64 32
pnpm exec wrangler secret put CRON_SECRET               # openssl rand -hex 32
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
pnpm exec wrangler secret put RESEND_API_KEY
pnpm exec wrangler secret put PAYPAL_CLIENT_ID          # from step 6 — sandbox app first; live app only at go-live
pnpm exec wrangler secret put PAYPAL_CLIENT_SECRET      # from step 6
pnpm exec wrangler secret put PAYPAL_WEBHOOK_ID         # from step 6
# Optional integrations
pnpm exec wrangler secret put GOOGLE_CLIENT_ID          # enables "Continue with Google"
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put ALERT_WEBHOOK_URL         # Slack / Discord / Google Chat incoming webhook for failure alerts
```

### Google sign-in

In Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Client (type *Web application*):

- **Authorised JavaScript origins:** `http://localhost:3000` and `https://your-domain.ph`
- **Authorised redirect URIs:** `http://localhost:3000/api/auth/callback/google` and `https://your-domain.ph/api/auth/callback/google`

The redirect URI must be the full callback path — the site root alone is rejected by Google with `redirect_uri_mismatch`. On the OAuth consent screen, add the scopes `email` and `profile` and publish the app (or add test users while it is in testing). Never commit the downloaded `client_secret_….json`; it is git-ignored and can be deleted once the two values are stored as secrets. Facebook works the same way with `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` and the callback `/api/auth/callback/facebook`.

Administrator accounts cannot be linked to Google or Facebook and must sign in with password + two-factor.

### Failure alerts

Tibay PH notifies you when emails fail, renewal charges fail, a refund or a PayPal subscription needs manual attention, webhooks are invalid or error, the daily job fails, or an unexpected server error occurs — at most once per hour per problem. Alerts go to `ALERT_EMAIL` (a `vars` entry; defaults to `SUPPORT_EMAIL`) and, if set, to `ALERT_WEBHOOK_URL`. Configure the webhook: it is the only channel that still works when email itself is down. Use *Send test alert* on `/admin/system` after deploying.

`APP_ENV=production` matters: it turns on secure cookies and makes missing email configuration an error instead of a console log.

## 3. Email (Resend)

Add and verify your sending domain in Resend (SPF and DKIM records in Cloudflare DNS). `EMAIL_FROM` must use that domain. Without a verified domain, verification and reset emails will not be delivered and nobody can register.

## 4. Database migration **(approval)**

```bash
pnpm db:migrate:production
```

This applies every pending migration to the **production** database (`env.production` in `wrangler.jsonc`), including `0005_paypal_subscriptions.sql` (adds `subscriptions.provider_subscription_id`, which the PayPal integration requires) and `0006_lookup_indexes.sql` (indexes only). `pnpm db:migrate:remote` without `:production` targets the top-level development configuration, not the live site.

Never run `pnpm db:seed` against production — the script is hard-wired to `--local` and refuses `--remote`.

## 5. Deploy **(approval)**

```bash
pnpm deploy:production   # opennextjs-cloudflare build && deploy --env production
pnpm check:bundle        # size against the Workers limit, and no secrets inside the bundle
```

Use `deploy:production`, never plain `pnpm deploy`: without `--env production` the build is deployed with the development settings at the top of `wrangler.jsonc` (and `pnpm deploy` on its own is also a built-in pnpm command, not this script).

Before the first real deploy, check two things in `wrangler.jsonc` → `env.production.vars`: `SUPPORT_EMAIL` and `EMAIL_FROM` must be real addresses on your verified sending domain (they ship as `example.com` placeholders, with which no verification email is delivered and nobody can register), and there must be no `.env` file with secrets in the project folder (see SECURITY.md → Secrets).

Then in the Cloudflare dashboard: Workers → `tibay` → Settings → Domains & Routes → add your custom domain. Confirm the Cron Trigger (`15 18 * * *`, 02:15 Manila) is listed under Triggers.

Create the first Super Admin: register normally on the live site, verify the email, then:

```bash
pnpm admin:promote you@your-domain.ph --remote   # --remote targets the production database
```

Sign in, open *Account settings*, enable two-factor authentication and store the backup codes. `/admin` opens only after that.

## 6. PayPal setup

Sandbox and live are separate worlds at PayPal: each has its own REST app, credentials, webhook and billing plans. Do everything below once for **sandbox** (for the rehearsal in step 7) and again for **live** at go-live (step 8). Until all three secrets and both plan ids are set, the Subscribe button stays hidden and the subscription page shows "Online payment is not available right now".

1. **Create a REST app.** At [developer.paypal.com](https://developer.paypal.com) → *Apps & Credentials*, choose *Sandbox* or *Live* and create an app under the **same PayPal business account that owns the billing plans**. Copy its **Client ID** and **Secret**.
2. **Billing plans.** Tibay PH needs one monthly and one annual plan, priced in **PHP**, in the same environment as the app. The two live plans already exist and are named in `wrangler.jsonc`. Sandbox plans must be created separately (in the sandbox business account) — live plan ids do not exist in the sandbox. Put the matching ids in `PAYPAL_PLAN_MONTHLY` / `PAYPAL_PLAN_ANNUAL` and set `PAYPAL_ENV` to `sandbox` or `live` accordingly.
3. **Add a webhook** on that same app with the URL `https://your-domain.ph/api/webhooks/paypal`, subscribed to these events:
   - `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED` (one-time payments)
   - `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED` (auto-renewing subscriptions)
   - `BILLING.SUBSCRIPTION.ACTIVATED`, `BILLING.SUBSCRIPTION.RE-ACTIVATED`, `BILLING.SUBSCRIPTION.UPDATED`, `BILLING.SUBSCRIPTION.CANCELLED`, `BILLING.SUBSCRIPTION.SUSPENDED`, `BILLING.SUBSCRIPTION.EXPIRED`, `BILLING.SUBSCRIPTION.PAYMENT.FAILED`

   Copy the **Webhook ID** PayPal shows for it.
4. **Store the three secrets** and deploy the `vars` change:
   ```bash
   pnpm exec wrangler secret put PAYPAL_CLIENT_ID
   pnpm exec wrangler secret put PAYPAL_CLIENT_SECRET
   pnpm exec wrangler secret put PAYPAL_WEBHOOK_ID
   pnpm deploy:production
   ```
5. **Migration.** Make sure `0005_paypal_subscriptions.sql` has been applied (`pnpm db:migrate:production`, step 4).
6. `/admin/system` should now show *PayPal* as "Sandbox credentials" (or "LIVE credentials") instead of "Not configured".

The credentials, the webhook id, the plan ids and `PAYPAL_ENV` must all belong to the same app and environment. A mismatch shows up as `webhook.signature_invalid` in `/admin/audit` (wrong `PAYPAL_WEBHOOK_ID` or `PAYPAL_ENV`) or as activations that never complete.

## 7. Sandbox payment rehearsal (required before live)

With a **sandbox** app's secrets, sandbox plan ids and `PAYPAL_ENV=sandbox` deployed:

0. **One-time payment first** (the default choice, not yet run against real PayPal): from *Subscription* choose *Pay once* with a sandbox buyer account. Confirm the account becomes Premium with an end date and "does not renew automatically", the payment appears in `/admin/transactions` with fee and net, no subscription is created in the sandbox PayPal account, and *Extend Premium* adds a second period after the first. Refund one of the payments in the PayPal dashboard and confirm only that period is taken back.
1. Then the opt-in path: choose *Renew automatically*, tick the consent box, and subscribe a test account from *Subscription* using a PayPal sandbox buyer account (developer.paypal.com → *Sandbox accounts*).
2. Confirm the account becomes Premium, the page shows the next payment date, and the payment appears in `/admin/transactions` with fee and net amounts.
3. `/admin/audit` must show `payment.paid` and **no** `webhook.signature_invalid`.
4. **Open item to verify here** (not yet confirmed against real PayPal): that subscriptions created through the Subscribe button are readable with the REST app's credentials — which requires the plans and the app to be in the same PayPal account — and that the client id used by the Subscribe button (`PAYPAL_CLIENT_ID`) is that same REST app's client id. If the server cannot read the subscription, activation ends with "could not reach PayPal" or stays pending and `[billing] PayPal lookup failed` appears in the Worker logs.
5. Cancel from the *Subscription* page. The subscription must show as cancelled in the sandbox PayPal account, and the Tibay PH account must keep Premium until the end of the paid period.
6. Subscribe again with another test account, then refund that payment from the PayPal dashboard. Confirm Premium is revoked, the PayPal subscription is cancelled, and the refund appears in the admin overview.
7. `/admin/system` should show every check as OK, including a recent *PayPal webhook* event, a recent *Daily maintenance* run after the first night, and *Problems and alerts* should read "All clear".

## 8. Go live **(approval)**

1. Repeat step 6 with a **live** REST app: replace `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` and `PAYPAL_WEBHOOK_ID` with the live app's values (the webhook must be added again on the live app).
2. Set `PAYPAL_ENV` to `live` and `PAYPAL_PLAN_MONTHLY` / `PAYPAL_PLAN_ANNUAL` to the live plan ids, then `pnpm deploy:production`.
3. Check that the prices on the live PayPal plans match the prices in `/admin/settings`.
4. Make one small real purchase, then refund it and confirm Premium is revoked.

## Costs and free-tier limits

Figures below are Cloudflare's published free allowances at the time of writing — confirm current numbers in the dashboard.

| Resource | Free allowance | What uses it |
|---|---|---|
| Workers requests | 100,000 / day | Every page view, API call and `/img` request (static JS/CSS are free) |
| Workers CPU time | 10 ms / request | See the note below |
| Worker size | 3 MiB gzipped | Currently 2.34 MiB |
| D1 | 5 GB, 5 M rows read / day, 100 k rows written / day | All data, sessions, rate limits |
| R2 | 10 GB, 1 M writes and 10 M reads / month | Images (≈ 200–350 KB each after compression) |
| Resend | 100 emails / day | Verification, resets, inquiries, reminders |

**CPU-time note (the one likely reason to pay):** password hashing (scrypt) is deliberately expensive and can exceed the free plan's 10 ms CPU limit on sign-up, sign-in and password change. Cloudflare may terminate such requests on the free plan under load. If sign-ins fail with "exceeded CPU" errors in the Worker logs, move to **Workers Paid (US$5 / month)**, which raises the limit to 30 s and the bundle limit to 10 MiB. Do not weaken the hash to fit the free plan.

Rough capacity on free tiers: Premium projects are unlimited, with up to 10 photos each. A Premium portfolio of 50 projects is up to 500 photos, roughly 150 MB, so 10 GB holds about 65 accounts of that size — in practice far more, since few members add that many. Watch R2 usage, because nothing now caps a single Premium account. A Free account tops out near 1.5 MB. Several thousand page views a day fit in the request allowance. The first limit most sites hit is the 100,000 requests/day; putting `/img` behind an R2 custom domain with Cloudflare caching is the natural next optimisation.

`/admin/system` shows database size and tracked photo storage against these limits.

## Backups and recovery

**D1**
- *Time Travel* is built in: point-in-time restore to any minute in the retention window (30 days on paid, 7 days on free at the time of writing).
  ```bash
  pnpm exec wrangler d1 time-travel info tibay
  pnpm exec wrangler d1 time-travel restore tibay --timestamp=2026-11-23T02:00:00Z
  ```
- Take an off-platform export on a schedule (weekly is reasonable) and before every migration:
  ```bash
  pnpm exec wrangler d1 export tibay --remote --output=backup-$(date +%F).sql
  ```
  Store exports encrypted, outside Cloudflare. They contain personal data and password hashes.

**R2** has no automatic backup. Images are user-replaceable content; if that risk is not acceptable, mirror the bucket periodically (e.g. `rclone sync`) to another bucket or provider.

**Restore drill** (do once before launch): export production → `wrangler d1 execute tibay --local --file=backup.sql` into an empty local database → run `pnpm dev` and confirm you can sign in and see profiles.

**Rollback of a bad deploy:** `pnpm exec wrangler rollback` returns to the previous Worker version. Schema changes are not rolled back by this — keep migrations backward compatible (add columns first, remove later).

## Operations

- **Logs:** Workers → `tibay` → Logs (observability is enabled in `wrangler.jsonc`). Search for `[api]`, `[billing]`, `[webhook]`, `[email]`, `[maintenance]`.
- **Changing limits:** `/admin/settings` — no deploy needed.
- **Changing prices:** `/admin/settings` sets the price shown on the site **and the amount charged for one-time payments**. For auto-renewing subscriptions the amount actually charged is set on the PayPal plan, so change it there too (or create new plans and update `PAYPAL_PLAN_MONTHLY` / `PAYPAL_PLAN_ANNUAL`).
- **Refunds:** issue in the PayPal dashboard; Tibay PH updates itself from the webhook. A full refund of the current period removes Premium and cancels the PayPal subscription.
- **Cancellations:** members cancel from *Subscription* or from their PayPal account; either way Premium lasts until the end of the paid period and cannot be resumed (they subscribe again afterwards).
- **Manual / offline payment:** `/admin/users` → *Grant 30 days / 1 year Premium* (recorded in the audit log, counted as ₱0 in MRR).
- **Rotating secrets:** `wrangler secret put <NAME>` again. Rotating `BETTER_AUTH_SECRET` signs everyone out and invalidates existing 2FA enrolments.
- **CI:** `.github/workflows/ci.yml` builds and tests only. There is intentionally no automatic deploy job.
