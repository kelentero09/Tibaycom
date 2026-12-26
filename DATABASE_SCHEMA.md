# Database schema

Cloudflare D1 (SQLite). The Drizzle definition in `src/server/db/schema.ts` is the source; `migrations/` holds the generated SQL.

Conventions:
- Timestamps are integers (Unix **milliseconds**, UTC). Booleans are 0/1 integers.
- Money is integer **centavos**. Percentages are **basis points** (1% = 100).
- Primary keys are text (UUIDs, or Better Auth's ids for auth tables).
- Foreign keys cascade from `user` so deleting an account removes its data — except `payments`, which is kept (see below).

## Authentication (managed by Better Auth)

| Table | Purpose | Notable columns |
|---|---|---|
| `user` | Accounts | `email` (unique), `email_verified`, `role` (`user` \| `admin`), `banned`, `ban_reason`, `two_factor_enabled` |
| `session` | Login sessions | `token` (unique), `expires_at`, `ip_address`, `user_agent`, `user_id` → user |
| `account` | Credentials | `provider_id` = `credential`, `password` (scrypt hash) |
| `verification` | Email-verification and password-reset tokens | `identifier`, `value`, `expires_at` |
| `two_factor` | TOTP secrets and backup codes (encrypted by Better Auth) | `secret`, `backup_codes`, `user_id` |
| `rate_limit` | Rate-limit counters for auth endpoints and the app's own `rateLimit()` (keys prefixed `app:`) | `key` (unique), `count`, `last_request` |

## Profiles and portfolio

### `profiles` — one per user
`user_id` (unique → user), `username` (unique, the `/p/username` slug), `business_name`, `bio`, `services` (JSON string[]), `years_experience`, `province`, `city`, `service_areas` (JSON string[] of provinces), `phone`, `contact_email` (never shown publicly), `facebook_url`, `messenger_url`, `avatar_key`, `logo_key`, `cover_key` (R2 keys), `intent` (`seeking_clients` \| `hiring` \| `seeking_work` \| `seeking_contractor`; homeowners — `seeking_contractor` — need no profession and are never listed in the directory), `is_published` (owner-controlled), `status` (`active` \| `suspended`, admin-controlled).

Added in migration 0008: `license_type` (`''` \| `pcab` \| `prc`), `license_number`, `license_verified_at` (set by an admin with `profile.verify_license`; cleared automatically when the member changes the number — the number is public only while verified), `email_updates` (opt-out for the reminder and monthly summary emails), `nudge_sent_at` (the one-time "finish your page" reminder) and `last_digest_period` (`YYYY-MM` the monthly summary was last handled for). See `src/server/lifecycle.ts`.

Indexes: `(province, city)`, `(status, is_published, updated_at)` for directory listing.

### `profile_professions`, `profile_specializations`
Join tables `(profile_id, profession)` / `(profile_id, specialization)` with composite primary keys and an index on the tag column. `profession` is either a slug from the curated list or free text the user typed under "Other". They make multi-profession filtering an indexed `EXISTS` instead of scanning JSON.

### `projects`
`profile_id` → profiles, `title`, `description`, `location`, `year` (legacy), `status` (`planning` \| `ongoing` \| `completed`), `start_date`, `end_date` (`YYYY-MM-DD` text). Index `(profile_id, created_at)`.

### `project_updates`
The project timeline: `project_id` → projects, `profile_id` → profiles, `date` (`YYYY-MM-DD`), `title`, `body`, `photo_id` (→ project_photos, `SET NULL`). The plan limit `updatesPerProject` is enforced with a guarded `INSERT … WHERE (SELECT COUNT(*)) < limit`; visitors see only that many after a downgrade.

### `project_photos`
`project_id` → projects, `profile_id` → profiles (denormalised for ownership checks and storage totals), `key` (unique R2 key), `size_bytes`, `sort_order` (display order; the first photo is the project's cover). The plan limit is counted per project.

## Quotations

### `quotations`
`user_id` → user, `number` (`Q-YYYYMM-NNN`), `title`, `client_name`, `client_address`, `client_contact`, `issue_date`, `valid_until` (ISO dates), `items` (JSON array of `{type, description, quantity, unit, unitPrice}`), `discount_type` (`none` \| `percent` \| `fixed`), `discount_value`, `tax_rate_bps`, `payment_terms`, `notes`, and server-computed `subtotal`, `discount_amount`, `tax_amount`, `total`. Index `(user_id, created_at)`.

`share_token` (unique, nullable) holds the token of the read-only client link; `NULL` means the quotation is not shared.

`view_count`, `first_viewed_at`, `last_viewed_at` record opens of the client link by anyone but the owner (reset when a new link is issued; the owner is emailed on the first open). `accepted_at` and `accepted_name` are set when the client presses Accept on the link (`POST /api/q/<token>/accept`, first acceptance wins, refused after `valid_until`) and cleared when the owner edits the quotation.

### `usage_counters`
Primary key `(user_id, period, kind)`; `period` is `YYYY-MM` in Asia/Manila; `kind` is `quotation`. Incremented by `consumeQuota()` with a conditional upsert that only succeeds below the plan limit (unconditional when the plan is unlimited — the counter also numbers the quotation).

## Billing

### `subscriptions` — at most one row per user
`user_id` (unique), `interval` (`monthly` \| `annual`), `status` (`active` \| `expired` \| `revoked`), `price_amount` (what was paid for the current period; 0 for complimentary grants — the basis for MRR/ARR), `current_period_start`, `current_period_end`, `cancel_at_period_end`, `reminder_sent_at`, `provider_subscription_id` (unique, nullable — the PayPal subscription id `I-…` while it renews automatically; `NULL` after cancellation and for complimentary grants; added in migration `0005_paypal_subscriptions.sql`). For a PayPal-backed row `current_period_end` is PayPal's next billing time plus 3 days of grace. Index `(status, current_period_end)`.

### `payments` — one row per PayPal charge (and per failed renewal)
`user_id` (**nullable, `ON DELETE SET NULL`** — payment records are retained for accounting after an account is deleted, detached from the person), `interval`, `status` (`pending` \| `paid` \| `failed` \| `expired` \| `refunded`), `amount` (what PayPal reports was charged), `fee`, `net_amount`, `refunded_amount`, `checkout_session_id` (unique; unused legacy column from the previous payment provider), `provider_payment_id` (unique — the PayPal sale id, so a charge can be recorded only once), `payment_method` (`paypal`), `livemode`, `period_start`, `period_end`, `paid_at`, `failure_reason`. Indexes `(user_id, created_at)`, `(status, paid_at)`.

### `webhook_events`
`id` = PayPal event id (primary key), `type`, `received_at`. Processed-event ledger for replay protection; pruned after 60 days.

## Moderation, audit, settings

| Table | Purpose |
|---|---|
| `inquiries` | Quotation requests sent from a public profile: `profile_id`, `name`, `contact`, `message`, `status` (`new` \| `read` \| `archived`), `email_sent`. Index `(profile_id, status, created_at)`. `thread_token` (secret for the client's private link `/r/<token>`), `sender_user_id` (set when the client was signed in), `last_message_at`, `client_read_at`. Purged 180 days after the **last** message. |
| `inquiry_messages` | Replies in a request conversation: `inquiry_id`, `sender` (`pro` \| `client`), `body`. Capped at 100 per conversation. |
| `alerts` | One row per kind of operational problem: `kind` (PK), `last_message`, `count`, `pending_count`, `first_seen_at`, `last_seen_at`, `last_notified_at` (drives the one-per-hour throttle). |
| `reviews` | Star ratings: `profile_id` (the professional), `author_user_id`, `rating` (1–5), `body`, `verified` (author had sent a signed-in quotation request), `owner_reply`, `owner_reply_at`, `status` (`active` \| `hidden`). Unique `(profile_id, author_user_id)`: one review per member, editing replaces it. Hidden reviews and reviews by banned members do not count toward ratings. |
| `reports` | Reports against a profile, or (with `review_id`) against a review: `reason`, `details`, `reporter_email`, `status` (`open` \| `resolved` \| `dismissed`), `resolved_by`, `resolved_at`. |
| `audit_logs` | Append-only trail: `actor_id`, `actor_type` (`admin` \| `user` \| `system`), `action` (e.g. `admin.user.ban`, `payment.paid`, `webhook.signature_invalid`), `target_type`, `target_id`, `metadata` (JSON), `ip`. |
| `settings` | Key/value JSON: `plans` (pricing + limits override), `r2_cleanup_cursor`. |

## Entity relationships

```
user 1─1 profiles 1─* projects 1─* project_photos
  │        ├─* profile_professions
  │        ├─* profile_specializations
  │        ├─* inquiries
  │        └─* reports
  ├─* quotations
  ├─* usage_counters
  ├─1 subscriptions
  ├─* payments            (user_id nullable)
  └─* session / account / two_factor
```

## Migrations

```bash
pnpm db:generate          # after editing src/server/db/schema.ts → new SQL file in migrations/
pnpm db:migrate:local     # apply to the local D1 used by `pnpm dev`
pnpm db:migrate:remote    # apply to production D1 (run deliberately; see DEPLOYMENT.md)
```

Review generated SQL before applying it remotely. D1 has no down-migrations: take an export first (`DEPLOYMENT.md` → Backups).
