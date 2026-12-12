# Tibay PH — Website Improvement Plan

Audit date: 10 December 2026 · Scope: whole repository at commit `9a328ec` · Status: **first implementation round applied to the working tree (not committed, not deployed) — see "Implementation status" below**

---

## Implementation status (10 December 2026)

A first round of fixes has been applied after the plan was approved. Nothing is committed or deployed.

**Verification of this round:** lint and type check clean · 205 unit and integration tests pass (16 new) · production build and Worker build succeed · Worker bundle 2.33 MiB compressed (limit 3 MiB) · 30 browser tests pass on desktop and phone profiles (10 new, 2 stale ones repaired) · phone screenshots of the changed screens reviewed at 360 px. Not done: PayPal sandbox rehearsal, real-device and in-app-browser checks, Lighthouse measurements.

### Done

| Item | What changed |
|---|---|
| P0-1 | Deleting an account cancels its PayPal subscription first; deletion is refused if PayPal cannot be reached. A charge for an account that no longer exists now alerts the owner. |
| P0-2 | Admin revoke and ban cancel at PayPal and unlink. Revoke is refused if PayPal is unreachable; a ban goes ahead and alerts. A banned account's payments are rejected. Member-facing wording corrected. |
| P0-3 (part) | The first payment of a new subscription is checked against the plan's price read from PayPal; an underpayment is rejected and alerted. A second subscription for an account that already has a live one is cancelled automatically and the first is kept. **Not done:** creating the subscription on the server (needs a sandbox rehearsal). |
| P0-6 | The project timeline is built into the project page: visitors see it (capped by plan), owners add, edit and delete updates. |
| P1-1 | `/api/auth/admin/*` answers 404. |
| P1-3 | Nightly image cleanup chunks correctly; tested with 120 objects. |
| P1-4 (part) | Webhook requests without PayPal's signature headers are refused before any database access. **Not done:** first-tier rate limiting, custom domain. |
| P1-5 | `src/instrumentation.ts` reports page render failures as owner alerts; error pages show a reference code. |
| P1-6 | The daily job asks PayPal before expiring a PayPal-backed subscription; one failure no longer stops the sweep. |
| P1-7 | `DEPLOYMENT.md`, `README.md` and `make-admin.mjs` target the production environment. |
| P1-8 | Print rule scoped to site chrome; a printed quotation keeps its header and footer. |
| P1-9 | `URLSearchParams.size` removed (five places). |
| P1-10 | Login distinguishes unverified, banned and failed-check cases; an existing-email sign-up now receives an email; "Check your email" has Resend and "Use a different email". |
| P1-11 | The return destination is carried through login, register, social sign-in and the confirmation link. |
| P1-12 | The security check shows a failure message with a Try again button. |
| P1-13 | The photo step stays open after creating the project that fills the last slot. |
| P1-14 (part) | Every form error scrolls into view and takes focus (ten forms). `Field` wires `aria-invalid`, `aria-describedby` and `aria-required` itself. **Not done:** mapping server errors to individual fields. |
| P1-15 | One-row phone header with a menu; header height is a CSS variable used by the profile section nav. |
| P1-16 | Phone inbox: full-screen conversation, actions folded into one menu, Enter is a new line on touch keyboards, Back returns to the list. |
| P1-17 | Post type badges moved under the author name. |
| P1-18 | Quotation builder: phone layout for line items, fixed total-and-Save bar, draft kept on the device for new quotations, warning before leaving with unsaved changes, plain-language checks for price, quantity, discount and tax. |
| P1-19 | Directory filters stay mounted and open, replace history instead of adding to it, and announce the result count. |
| P1-20 | Focus outline is yellow on navy and dark surfaces. |
| P1-21 | Loading states for community, inbox, quotations, account and pricing; error and 404 pages render inside the site and admin layouts with a heading; `global-error.tsx` added. Profile, project and post pages deliberately have none, so they still answer 404. |
| P1-26 | Unused Radix code removed from visitor downloads (`optimizePackageImports`). |
| P1-27 | Font preloads reduced from 12 to 6. |
| P1-29 | Profession and province pages are their own canonical with a matching heading; other filter combinations are `noindex`. |
| P2-1 | Facebook is no longer a trusted linking provider. |
| P2-2 (part) | Each refund is claimed by its own id before it is counted. |
| P2-3 | A member can always switch off a client link and delete a quotation, including ones their plan can no longer open; such quotations are listed. The locked count is now correct. |
| P2-6 | Inbox no longer shows a success toast after a failed action; a new client reply shows as unread again. |
| P2-7 | Over-long directory query strings and built-in object names as provinces no longer cause a 500. |
| P2-9 (part) | The PDF keeps phone-typed punctuation; its footer shows the real site address. Still prints "PHP" rather than ₱. |
| P2-14 | Pricing table fits a phone. |
| P2-17, P2-18 | Heading levels corrected; star rating uses real radio inputs. |
| P2-20 | Admin skip link; input borders now 3.7:1. |
| P2-21 | Page entrance no longer fades content in or anchors fixed bars; first project photo loads first. |
| P2-27 (part) | `pnpm check:bundle` enforces a 2.8 MiB budget in CI and reports secrets baked into a build. |
| P2-28 (part) | Real site icon and web manifest. The old `public/favicon.svg` was a leftover logo from another framework and nothing referenced it. **Not done:** touch icon and default social image (both need PNG artwork). |
| P2-29 (part) | Sitemap lists professionals only and only professions with someone listed. |
| P2-30 (part) | A review hidden by a moderator cannot be deleted and re-posted. The "verified" rule is unchanged. |
| P2-31 | Homeowners get no Requests inbox and cannot be sent requests; a signed-in requester is emailed replies at their account address. |
| P2-34 | `SECURITY.md` corrected (eleven claims), deployment docs updated. |
| P2-36 (part) | A scheduled job that does not run is logged. |
| P2-37 | Migration `0006_lookup_indexes.sql` (12 indexes, additive); usage counters pruned. **Must be applied to production with `pnpm db:migrate:production` before the next deploy.** |
| P3-2, P3-4 (part), P3-6 (part) | Tokens redacted from logs and alerts; `/r/` in robots; looping animations stop under reduced motion; star contrast raised. |

**Found and fixed while verifying** (not in the original audit): on a 320 px phone the directory was 47 px too wide (a long location line on one card widened all of them) and the profile's bottom action bar was 13 px too wide. Two existing browser tests had been failing since before this work because they looked for text removed in an earlier redesign.

### Needs the owner (not done)

| Item | What is needed |
|---|---|
| P0-4 | Real `SUPPORT_EMAIL` and `EMAIL_FROM` in `wrangler.jsonc` → `env.production.vars`, on a verified sending domain. Until then, email sign-up on production probably does not work. |
| P0-5 | The local `.env` file still exists; `TURNSTILE_SECRET_KEY` and the retired `PAYMONGO_SECRET_KEY` from it are in every build. It was not deleted because it is your file: remove the secrets from it (the build already reads `.dev.vars`), rotate anything real, and rebuild. `pnpm check:bundle --strict` fails while secrets are bundled. |
| P0-3 remainder | A PayPal sandbox rehearsal of the whole billing lifecycle, including a modified-price attempt, before going live. |

### Not started

P1-2 (emails without message body — changes what clients receive, so left for a decision), P1-22, P1-23, P1-24, P1-25, P1-28, P2-4, P2-5, P2-8 (outside the builder), P2-10, P2-11, P2-12, P2-13, P2-15, P2-16, P2-19 (remainder), P2-22, P2-23, P2-24, P2-25 (remainder), P2-26, P2-32, P2-33, P2-35 (remainder), the remaining P3 items, and all feature recommendations.

---

## How to read this document

**Method.** Four independent read-only reviews covered (1) security and server code, (2) UI/UX, mobile, desktop and accessibility, (3) performance, SEO and architecture, (4) functionality and user journeys. Each read its files in full and cited file and line. The highest-impact findings were then re-checked against the code a second time (marked ✔ below).

**What was not done.** Nothing was run in a browser, on a phone, or against the deployed Worker. There are no Lighthouse scores, no real-device checks and no production metrics in this audit. Pixel widths quoted for mobile layouts are arithmetic from Tailwind classes, not measurements. Cloudflare plan limits are taken from the project's own `DEPLOYMENT.md`, not re-checked against Cloudflare's current documentation. Step 0 of the roadmap collects the missing measurements.

**Status labels**

| Label | Meaning |
|---|---|
| **Verified** | The code path was read end to end and the behaviour follows from the code. ✔ means it was confirmed a second time. |
| **Suspected** | The mechanism is in the code, but the real-world effect needs a runtime, device or sandbox check. The item says which. |
| **Recommendation** | Not a defect. An improvement with a clear benefit. |
| **Optional** | A refinement or future opportunity. |

**Priority**

| | Meaning |
|---|---|
| **P0** | Wrong charges, broken sign-up, exposed secrets, or a paid feature that does not exist. Fix before PayPal is switched to live and before the next production deploy. |
| **P1** | Major usability, accessibility, performance, reliability or security-hardening work. |
| **P2** | Medium design, functionality and maintainability improvements. |
| **P3** | Optional refinements and future opportunities. |

**Complexity:** S = up to half a day · M = one to three days · L = more than three days. These are estimates.

**Product decisions treated as fixed** (not questioned here): Next.js on Cloudflare Workers; Free 2 projects / 2 photos / 2 quotations per month; Premium 50 / 10 / unlimited at ₱399 or ₱3,990; PayPal Subscriptions only; four account intents; no job posts; multi-select professions with "Other"; `?view=public` preview.

---

## 1. Executive summary

Tibay PH is in better shape than most projects at this stage. Ownership checks are in every query, plan limits are race-safe, money is integer centavos, text contrast passes AA everywhere, dialogs and menus are keyboard-accessible, and heavy libraries are lazy-loaded. No remotely exploitable vulnerability was found.

The problems that matter fall into five groups.

1. **Billing can charge people who should not be charged (P0).** Deleting an account, an admin revoking Premium, and banning a user all leave the PayPal subscription running. A revoke is also silently undone by the next renewal. The server never checks that the amount paid equals the plan price. Production is on PayPal sandbox today, so no real money is affected yet; these must be closed before going live.
2. **Production configuration is not launch-ready (P0).** The production block still has `support@example.com` and `no-reply@example.com`, which probably stops verification emails and therefore email sign-up. Secrets from a local `.env` file, including retired PayMongo keys, are baked into the built Worker. The default (non-production) config points at live PayPal plans while production points at sandbox.
3. **A paid feature is advertised but unreachable (P0).** "Project timeline updates" is listed on the pricing table and in upgrade prompts, but the editor component is not used on any screen.
4. **The phone experience has real layout failures (P1).** The header does not fit at 320–390 px, especially in Filipino; "Log in" can sit off-screen; the profile section nav hides under the header; the inbox and community card headers squeeze names to nothing; the quotation builder's price field clips what is typed; the directory filter panel closes after every choice. Form errors appear only at the top of long forms, out of view.
5. **Every page is rendered from scratch on every request (P1).** Nothing is cached, the directory query scans every profile, every visitor downloads about 264 KB of compressed JavaScript (about 44 KB of it unused), 12 font files are preloaded, and images are served at one size for every use. This costs speed on mobile data and pushes against Workers Free quotas.

Smaller but notable: printing a quotation removes its own header and footer; directory filters do nothing on iOS 16; login misreports banned or captcha-failed users as "check your email"; sign-up always lands on onboarding and forgets where the user came from; server-render errors are reported nowhere; profession landing pages in the sitemap are canonicalised away, so they cannot rank.

**Totals:** 6 P0 · 29 P1 · 37 P2 · 12 P3, plus 12 feature recommendations. Roughly half are S-sized.

**Recommended order:** billing and config (Phase 0) → small verified bug fixes (Phase 1) → mobile, forms and accessibility (Phase 2) → performance and SEO (Phase 3) → maintainability, translation and features (Phase 4).

---

## 2. Current website assessment

### 2.1 What the site is

A directory and toolset for Filipino construction professionals: public profiles with projects and photos, a quotation builder with share links and PDF export, client inquiries with a guest reply link, reviews, a community feed, PayPal subscriptions, and an admin panel. About 17,000 lines of TypeScript. Next.js 16 App Router on Cloudflare Workers through OpenNext, D1 with Drizzle, R2 for images, Better Auth, Tailwind 4, Radix.

### 2.2 Scorecard

| Area | Rating | One-line reason |
|---|---|---|
| Security | Good, with billing gaps | Solid authorisation, CSRF and upload handling; billing lifecycle and admin plugin endpoints are the gaps |
| Functionality | Good | Core flows work; a handful of real bugs at the edges (auth states, limits, print) |
| Mobile experience | Needs work | Several header and card layouts do not fit at 320–390 px |
| Desktop experience | Good | Sensible max-widths; admin tables and profile contact area under-use the space |
| Accessibility | Good base, specific failures | Text contrast and primitives are sound; focus ring on navy, form errors and a few widgets fail |
| Performance | Needs work | No caching, heavy shared bundle, 12 preloaded fonts, single-size images |
| SEO | Fair | Canonicals, noindex and 404s are right; landing pages, icons, OG image and sitemap coverage are missing |
| Code quality | Good | Strict types, uniform route wrapper, real-database tests; some layering drift and dead PayMongo code |
| Error handling | Fair | API errors are uniform; page errors are unreported and most routes have no loading state |
| Translation | Partial | About 10–15% of the interface follows the language toggle |

### 2.3 Strengths to preserve

Do not regress these while fixing other things.

- **Authorisation:** every mutating route has the owner in the `WHERE` clause; admin needs role plus 2FA in the layout, pages and API; same-origin check on all mutations (`src/server/http.ts`).
- **Limits and money:** plan limits are single-statement inserts with the count in the condition; quotas are atomic; totals are recomputed on the server in integer centavos; month and day windows use Asia/Manila.
- **PayPal intake:** webhook signature verified through PayPal, subscription always re-fetched, plan id, currency and user checked, payment ids unique.
- **Uploads:** server-generated keys, magic-byte type detection, SVG and HTML rejected, `nosniff`, R2 objects deleted with their rows.
- **Auth:** email verification required, generic sign-up and reset responses, open-redirect guard on `next`, social login blocked for admins.
- **Accessibility base:** all text and background token pairs pass 4.5:1; skip link; labelled inputs; Radix focus management; reduced-motion rule; 16 px inputs on mobile (no iOS zoom); `dvh` units and safe-area inset.
- **Performance base:** jsPDF, QR code, the locations file, Turnstile and the PayPal SDK all load on demand; no polling; feed uses keyset pagination; card tags and ratings are batched.
- **SEO base:** canonicals, `noindex` on private and token pages, real 404s for missing profiles, safely escaped JSON-LD.

### 2.4 Rendering and data cost per route

From code reading; excludes Better Auth's own session lookup (+S).

| Route | Mode | D1 queries, anonymous / signed-in | Cache |
|---|---|---|---|
| `/` marketing | dynamic | 8–12 / — | none |
| `/` member home | dynamic | — / 22–26 +S | none |
| `/directory` | dynamic, streams | 5 / 10 +S | none |
| `/p/[username]` | dynamic | 10–12 / 16–19 +S | none |
| `/p/[username]/projects/[id]` | dynamic | 7 / 12 +S | none |
| `/community` | dynamic | 3–7 / up to 17 +S | none |
| `/inbox` | dynamic | — / 8 +S | none |
| About, privacy, terms, contact, pricing | dynamic | 1 / 5 +S | none |
| `/sitemap.xml` | dynamic | 1 (up to 40,000 rows) | none |
| `/img/*` | Worker route | 0 D1, 1 R2 read | browser 1 year; no edge cache |
| `/_next/static/*` | static assets | 0 | 1 year immutable |

---

## 3. Identified issues and root causes

Most findings trace back to ten underlying causes. Fixing the cause removes several symptoms at once.

| # | Root cause | Symptoms it produces | Items |
|---|---|---|---|
| R1 | **Billing state lives in two systems and only syncs one way.** PayPal → Tibay PH is handled well; Tibay PH → PayPal (delete, revoke, ban) is not, and the subscription is created in the browser. | Charges after deletion or revoke; revoke undone by renewal; price not verified; subscription link can be re-pointed | P0-1, P0-2, P0-3, P1-6, P3-1 |
| R2 | **The default environment is the unsafe one and placeholders were never replaced.** | Placeholder emails in production; live plan ids in dev; shared Worker name; `.env` baked into the bundle; deploy docs point at the wrong target | P0-4, P0-5, P1-7 |
| R3 | **`force-dynamic` at the root plus cookies and session in shared layouts, with no cache configured.** | Every page rendered per request; no navigation feedback; high D1 and CPU use | P1-21, P1-24, P2-25, P2-27 |
| R4 | **One two-row mobile header and fixed-width flex children that cannot shrink.** | Header overflow, hidden "Log in", sticky nav under header, squeezed names in inbox and post cards | P1-15, P1-16, P1-17 |
| R5 | **Forms show one alert at the top; the `Field` error prop is never used.** | Errors off-screen, nothing announced, no `aria-invalid`, raw validation text | P1-14, P2-8 |
| R6 | **One image size for every use.** | Phone downloads a 1920 px file for a 64 px avatar | P1-28 |
| R7 | **Errors are only reported through the API wrapper.** | Page render failures are invisible; cron failures are silent | P1-5, P2-36 |
| R8 | **Global element selectors and whole-package imports.** | Print rule hides the quotation's own header; 44 KB of unused Radix code | P1-8, P1-26 |
| R9 | **Tests mock authentication and never render most pages.** | A crash on a long search string, the auth-state bugs and the account-deletion gap went unnoticed | P2-7, P2-35 |
| R10 | **Translation was added to the shell only.** | Toggle changes about 10–15% of text; `lang` attribute is wrong for the rest | P1-23 |

---

## 4. Recommended solutions

Each item has: the current issue, the proposed solution, the expected impact, complexity, and acceptance criteria ("Done when").

### P0 — Critical

#### P0-1 · Deleting an account leaves its PayPal subscription billing
- **Status:** Verified ✔ · **Complexity:** S · **Files:** `src/server/auth.ts:77-80`, `src/server/billing.ts:78-80`
- **Issue:** `beforeDelete` removes images and writes an audit row. It never cancels at PayPal. The subscription row is deleted with the user, so the PayPal id is lost and later charges are rejected as `unknown_user` with only an audit entry.
- **Solution:** In `beforeDelete`, load the subscription and call `cancelPaypalSubscription` when a provider id exists. If PayPal fails, stop the deletion with a clear message. Raise an owner alert on every `unknown_user` reject. Update the delete-account copy.
- **Impact:** Prevents charging former members; avoids disputes and PayPal account risk.
- **Done when:** An integration test deletes a subscribed account and asserts the PayPal cancel call was made; a simulated PayPal failure blocks deletion; an `unknown_user` webhook raises an alert.

#### P0-2 · Admin "Revoke Premium" and "Ban user" do not cancel at PayPal, and revoke undoes itself
- **Status:** Verified ✔ · **Complexity:** S–M · **Files:** `src/server/admin/actions.ts:41-56,126-131`, `src/server/billing.ts:102-112`, `src/app/(site)/account/subscription/page.tsx:59`
- **Issue:** Revoke sets `status: 'revoked'` but keeps the provider id and makes no PayPal call. The member keeps being charged. The next renewal webhook, or the member re-posting their subscription id to the activate route, sets the status back to active. Ban has the same gap. The member-facing text says the plan "was refunded", which is not what happened.
- **Solution:** On revoke and ban, cancel at PayPal, clear `providerSubscriptionId`, then set the status (the refund path at `billing.ts:221-228` already does this). Use separate wording for revoked and refunded.
- **Impact:** Admin actions stick; no charges on revoked or banned accounts.
- **Done when:** Tests cover revoke then renewal webhook, and revoke then activate call, and Premium stays off in both; the PayPal cancel call is asserted; the subscription page shows the correct reason.

#### P0-3 · The amount paid is never compared with the plan price
- **Status:** Suspected — the missing server check is verified; whether PayPal accepts a browser-supplied price override must be tried in sandbox · **Complexity:** M · **Files:** `src/components/account/paypal-subscribe.tsx:84`, `src/server/billing.ts:74-112`, `src/server/paypal.ts`
- **Issue:** The subscription is created in the browser with the plan id and the user id as `custom_id`. The server checks plan id, currency, `custom_id` and that the amount is above zero, but not that it equals the plan price. If PayPal honours a price override passed from the browser, Premium could be bought for ₱1.
- **Solution:** Create the subscription on the server (`POST /v1/billing/subscriptions` with a server-set `custom_id`) and hand only its id to the PayPal button. In `syncPaypalSubscription`, reject and alert when the last payment differs from the plan's real price (fetch the plan once and cache it). Never overwrite an existing live subscription link with a different one.
- **Impact:** Closes the price gap and the related link re-pointing issue (P3-1); makes the claim in `SECURITY.md` true.
- **Done when:** A sandbox attempt with a modified price is rejected and alerted; a normal monthly and annual purchase still activate; tests cover amount mismatch.
- **Risk:** Billing path. Needs a full sandbox rehearsal before release.

#### P0-4 · Production configuration has placeholder addresses and an unsafe default environment
- **Status:** Config verified ✔; effect on email delivery suspected — check Resend logs and `/admin/system` alerts · **Complexity:** S · **Files:** `wrangler.jsonc:24-33,44-57`, `src/server/email.ts:30-32`
- **Issue:** Production sets `SUPPORT_EMAIL` to `support@example.com` and `EMAIL_FROM` to `no-reply@example.com`. A mail provider will normally refuse that sender, and because email verification is required, email sign-up, password reset and inquiry notifications would all fail. Contact-form messages go to example.com. Separately, the top-level (development) config uses the same Worker name `tibay`, sets `PAYPAL_ENV` to live with live plan ids, while production uses sandbox.
- **Solution:** Set real addresses on a verified sending domain. Rename the top-level Worker (for example `tibay-dev`) and make its PayPal values sandbox. Add a startup check that refuses to run in production with `example.com` addresses or the Turnstile test key.
- **Impact:** Sign-up and notifications work; a mistaken deploy cannot overwrite production with development settings.
- **Done when:** A real sign-up on production receives its verification email; the contact form reaches the support inbox; a production boot with a placeholder address fails loudly.
- **Owner input needed:** the real support and sender addresses, and a verified Resend domain.

#### P0-5 · Local `.env` secrets are baked into the built Worker
- **Status:** Verified ✔ (key names only; values were not read) · **Complexity:** S · **Files:** `.env`, `.open-next/cloudflare/next-env.mjs`
- **Issue:** The build copies `.env` into the Worker bundle. The current build contains `BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `CRON_SECRET`, and the retired `PAYMONGO_SECRET_KEY` and `PAYMONGO_WEBHOOK_SECRET`. They are applied as fallbacks, so if a production secret were ever missing, the local value would be used silently. `.env` is git-ignored, so the repository itself is clean.
- **Solution:** Delete `.env` and keep local secrets only in `.dev.vars`. Rotate any real value that was in it. Remove the PayMongo keys everywhere. Add a build check that fails if `next-env.mjs` contains secret-looking keys.
- **Impact:** No secrets inside the deployed script; no silent fallback to development secrets.
- **Done when:** A fresh build's `next-env.mjs` has no secret keys; rotated secrets are set with `wrangler secret put`; login and cron still work on a preview deploy.

#### P0-6 · "Project timeline updates" is sold but has no screen
- **Status:** Verified ✔ · **Complexity:** S (remove the claim) or M (ship the feature) · **Files:** `src/components/profile/timeline-editor.tsx`, `src/app/(site)/p/[username]/projects/[projectId]/page.tsx`, `src/components/pricing-table.tsx:17`, `src/components/upgrade-prompt.tsx:32`, `src/app/(site)/account/subscription/page.tsx:63`
- **Issue:** `TimelineUpdateEditor` is imported nowhere and the project page shows no timeline. The API routes and limits work. The feature is listed as a Premium benefit in three places.
- **Solution:** Either render the timeline and the editor on the project page (visitors capped at the plan limit), or remove the three mentions until it ships. Removing the claim is the minimum before going live.
- **Impact:** Paying members get what the pricing page promises.
- **Done when:** A member can add, edit and delete an update and a visitor sees it; or no page mentions the feature.
- **Owner decision needed:** build or remove.

---

### P1 — High

#### Security and reliability

**P1-1 · Better Auth admin endpoints bypass the 2FA rule and the audit log**
- **Status:** Verified (endpoints registered and reachable; not exercised live) · **Complexity:** S · **Files:** `src/server/auth.ts:123`, `src/app/api/auth/[...all]/route.ts`
- **Issue:** The `admin()` plugin exposes `/api/auth/admin/*` (set role, impersonate, set password, remove user). Those check role only. The app's own rule (role plus 2FA) and its audit log apply only to `/api/admin/*`. Nothing in the UI calls `authClient.admin`.
- **Solution:** Block `/api/auth/admin/*` in the catch-all route, keeping the plugin only for the `role` and `banned` fields.
- **Impact:** One audited admin path; an admin session without 2FA cannot change roles or impersonate.
- **Done when:** Every `/api/auth/admin/*` path returns 404 for an admin session; existing admin actions still work.

**P1-2 · The site emails user-written text to unverified addresses**
- **Status:** Verified · **Complexity:** M · **Files:** `src/server/inquiries.ts:99-127`, `src/lib/validation.ts:91`, `src/app/api/inquiries/[username]/route.ts:33`, `src/server/reviews.ts:143`
- **Issue:** A visitor's contact email and a profile's contact email are never verified, yet both receive mail containing free text. Someone can put a victim's address in an inquiry to their own profile and send up to 60 replies an hour from Tibay PH's domain.
- **Solution:** Send reply notifications without the message body ("You have a new reply" plus the link), at most one per thread per several minutes. Use a profile's contact email as a recipient only after it is confirmed; otherwise use the account email.
- **Impact:** Removes a phishing channel; protects sender reputation.
- **Done when:** Notification emails contain no user-written body; an unconfirmed contact email is never a recipient; throttling is tested.
- **Risk:** Changes what guests see in email. Keep the link prominent.

**P1-3 · Nightly orphan-image cleanup exceeds D1's 100-parameter limit**
- **Status:** Verified ✔ by reading; not executed · **Complexity:** S · **Files:** `src/server/maintenance.ts:28-35`
- **Issue:** Keys are chunked by 90, but the profiles query binds each chunk three times (avatar, logo, cover), giving 270 parameters. Once a page holds 34 or more objects older than a day, the job fails every night and the cursor never advances.
- **Solution:** Chunk the profiles query by 30, or run three separate queries. Add a test with more than 40 objects.
- **Impact:** Cleanup keeps working as the bucket grows; no nightly failure alerts.
- **Done when:** A test with 100 old objects passes and the cursor is saved.

**P1-4 · Unauthenticated traffic can exhaust the D1 quota, which then breaks the rate limiter itself**
- **Status:** Verified in code; impact depends on the Cloudflare plan · **Complexity:** M · **Files:** `src/server/http.ts:34-45`, `src/app/api/webhooks/paypal/route.ts:40-43`, `src/server/reviews.ts:170-174`, `wrangler.jsonc:47`
- **Issue:** Every rate-limited request, including blocked ones, writes a D1 row. Unsigned webhook deliveries write an audit row and alert rows with no limit. Once the daily write allowance is used, the limiter throws, so every API route and sign-in returns 500. The site is on a `workers.dev` address, which cannot use the WAF rules `SECURITY.md` recommends.
- **Solution:** Put the Workers Rate Limiting binding in front as a first tier, before any D1 access. Drop webhook requests that lack PayPal's signature headers before touching the database. Cache the home page statistics for a few minutes. Move to a custom domain.
- **Impact:** A simple script can no longer take the site down by burning quota.
- **Done when:** A flood of unsigned webhook posts causes no D1 writes; blocked requests cause no D1 writes.
- **Owner input needed:** a custom domain.

**P1-5 · Errors while rendering pages are reported nowhere**
- **Status:** Verified · **Complexity:** S · **Files:** `src/app/error.tsx`, (new) `src/instrumentation.ts`, (new) `src/app/global-error.tsx`
- **Issue:** `reportProblem` is reached only from API routes, webhooks, email, billing and cron. A crash in a server component shows the error page and leaves no trace for the owner.
- **Solution:** Add `src/instrumentation.ts` with `onRequestError` calling `reportProblem`. Show the error digest on the error page so a user can quote it.
- **Impact:** Page failures become visible within minutes instead of through user complaints.
- **Done when:** A forced render error creates an alert row and the page shows a reference code.

**P1-6 · A missed renewal webhook downgrades a paying member**
- **Status:** Code path verified; frequency suspected · **Complexity:** M · **Files:** `src/server/billing.ts:266-282`, `src/server/paypal.ts:9`
- **Issue:** The daily job expires any active subscription past its end date and sends "Your Premium has ended" without asking PayPal first. The grace period is three days. The loop has no limit and emails one by one, so a failure part-way loses the rest.
- **Solution:** Before expiring a PayPal-linked row, fetch the subscription from PayPal and sync. Process in bounded batches and continue past individual failures.
- **Impact:** Paying members are not downgraded by a delivery glitch.
- **Done when:** A test with a renewed subscription and no webhook keeps Premium after the job runs.

**P1-7 · Deployment docs and scripts target the wrong environment**
- **Status:** Text verified; effect suspected · **Complexity:** S · **Files:** `DEPLOYMENT.md:87,97,126,148`, `scripts/make-admin.mjs:15`, `package.json`
- **Issue:** The guide uses `pnpm deploy` and `db:migrate:remote`, which target the top-level config, not `env.production`. `make-admin.mjs` has no `--env production`. `pnpm deploy` is also a built-in pnpm command that shadows the script.
- **Solution:** Rewrite the steps around the `:production` scripts, rename the script to avoid the built-in, add `--env` to `make-admin`.
- **Impact:** Following the guide deploys the right thing.
- **Done when:** A dry run of each documented command targets the production Worker and database.

#### Functionality

**P1-8 · Printing a quotation removes its own header and footer**
- **Status:** Verified ✔ · **Complexity:** S · **Files:** `src/app/globals.css:331-337`, `src/components/quotations/quotation-document.tsx:15,137`
- **Issue:** The print rule hides every `header`, `footer` and `nav` element. The quotation document uses `<header>` for the business name, number, date and validity, and `<footer>` for payment terms and notes. A printed quotation has none of them.
- **Solution:** Scope the rule to the site chrome with `data-no-print` on the site header, footer, admin sidebar and toaster. Add `@page { margin: 12mm }`, avoid row breaks, remove shadows in print, and mark upgrade banners as non-printing.
- **Impact:** Browser print and "Save as PDF" produce a complete, professional document.
- **Done when:** Print preview of `/q/<token>` shows business details, number, validity, items, totals and terms, and no site chrome or banners.

**P1-9 · Directory filters do nothing on browsers without `URLSearchParams.size`**
- **Status:** Verified in code ✔; needs an iOS 16 device to confirm · **Complexity:** S · **Files:** `src/components/directory-filters.tsx:23`, `src/components/admin/data-table.tsx:107,163`
- **Issue:** `params.size` arrived in Safari 17. On older browsers it is `undefined`, so every filter change navigates to plain `/directory`.
- **Solution:** Use `const qs = params.toString()` and test that instead.
- **Impact:** Search and filters work on iPhone 8 and X class devices.
- **Done when:** Filters work with `size` removed from the prototype in a test.

**P1-10 · Login and sign-up show false "check your email" states**
- **Status:** Verified ✔ · **Complexity:** S · **Files:** `src/components/auth-forms.tsx:24-36,64,156`, `src/server/auth.ts:42-58`
- **Issue:** Login treats every 403 as "unverified email", including banned accounts and failed captcha, and says a link was sent when none was. Registering with an email that already exists (for example a Google account) says a confirmation link was sent, but nothing is sent. Neither screen offers resend, back or a way to fix the address.
- **Solution:** Branch on the error code. Configure `onExistingUserSignUp` to email "you already have an account — log in or reset your password". Add Resend, Back and a spam-folder hint.
- **Impact:** Removes the most likely dead ends in sign-up.
- **Done when:** Banned, captcha-failed and unverified logins each show their own message; an existing-email sign-up receives an email; resend works and is rate-limited.

**P1-11 · The return destination is lost through sign-up and verification**
- **Status:** Verified ✔ · **Complexity:** S–M · **Files:** `src/components/auth-forms.tsx:120,146`, `src/app/(site)/login/page.tsx:14`, `src/components/social-buttons.tsx:35`
- **Issue:** Sign-up hardcodes `/onboarding` as the callback. A homeowner who clicks "Log in to review", creates an account and verifies lands on the profile form with no route back to the professional. The same happens from pricing and from "Log in to comment".
- **Solution:** Pass a validated `next` through the register link, the sign-up callback, the login callback and social buttons; make the signed-in redirect on the login page honour it; have onboarding continue to `next` when done.
- **Impact:** More completed reviews, inquiries and upgrades.
- **Done when:** Starting from a profile's review button, a new user ends on that profile after verifying.

**P1-12 · If the Turnstile check fails to load, every public form is a dead end**
- **Status:** Verified (logic) · **Complexity:** S–M · **Files:** `src/components/turnstile.tsx:65,72`, callers in `auth-forms.tsx`, `contact-form.tsx`, `profile/visitor-tools.tsx`
- **Issue:** On a script failure (weak signal, blocker, in-app browser) the token stays empty forever. Login, register, reset, contact, inquiry and report all answer "Please wait for the verification check to finish" with no retry.
- **Solution:** Track loading, ready and failed states. On failure show an inline message with a Retry button. Show "Verifying…" on the submit button while pending.
- **Impact:** Users on poor connections can recover without reloading.
- **Done when:** With the Turnstile host blocked, each form shows the retry message; unblocking and retrying lets the form submit.

**P1-13 · The "add photos" step disappears when a new project uses the last slot**
- **Status:** Verified ✔ · **Complexity:** S · **Files:** `src/components/profile/project-editor.tsx:78,179`
- **Issue:** After creating the project that reaches the plan limit, the page refreshes, `canAddProject` becomes false, and the open dialog is replaced by the upgrade button. The toast says "now add photos" as the dialog vanishes. This hits every Free member on their second project.
- **Solution:** Keep the editor mounted when a project was just created (`!project && !canAddProject && !current`).
- **Impact:** Free members can finish their second project.
- **Done when:** A Free account creates its second project and the photo step stays open.

#### UI/UX, mobile and accessibility

**P1-14 · Form errors appear only at the top of the form**
- **Status:** Verified · **Complexity:** M · **Files:** `src/components/ui/form.tsx:29-45`, `quotations/quotation-builder.tsx:88`, `profile/profile-editor.tsx:70`, `profile/project-editor.tsx:209`, `onboarding-form.tsx:49`, `auth-forms.tsx:105,161`, `profile/visitor-tools.tsx:87`, `src/lib/api-client.ts:35-39`
- **Issue:** Every form uses one alert as its first child. `Field` has an `error` prop that almost nothing passes. The API client drops the per-field details the server sends. On a phone, tapping Save at the bottom of a long form shows nothing visible. Nothing sets `aria-invalid`; `required` shows only a hidden asterisk.
- **Solution:** Keep the server's field paths in the API client and feed them to `Field`. Have `Field` set `aria-invalid`, `aria-describedby` and `aria-required` on its control. On failure, scroll to and focus the first invalid field.
- **Impact:** Users see what to fix; screen readers announce it. WCAG 3.3.1, 3.3.3.
- **Done when:** Submitting each form with one bad field scrolls to that field, shows the message beside it, and a screen reader announces it.

**P1-15 · The mobile header does not fit, and it hides the profile section nav**
- **Status:** Suspected for overflow (needs a 320 and 360 px check in both languages); sticky overlap verified by arithmetic · **Complexity:** M · **Files:** `src/components/site-shell.tsx:40-87`, `src/app/(site)/p/[username]/page.tsx:276`
- **Issue:** Row one (logo, language toggle, "Join free") needs about 306 px in English and about 359 px in Filipino, against 288–358 px available. Row two scrolls sideways with no hint, and "Log in" is last, so it can be off-screen; that is the only place it exists on a phone. The header is about 106 px tall on mobile, but the profile section nav sticks at 56 px, so it sits underneath.
- **Solution:** One-row mobile header: logo, compact language toggle, and a menu button opening a sheet with Find, Community, Pricing, Log in and Join. Expose the header height as a CSS variable and use it for sticky offsets.
- **Impact:** Log in is always reachable; about 50 px more content on every screen; section nav works.
- **Done when:** At 320 px in both languages there is no horizontal scroll, Log in is reachable in two taps, and the profile section nav is fully visible when stuck.

**P1-16 · The inbox conversation view does not work on phones**
- **Status:** Verified by arithmetic; keyboard behaviour suspected · **Complexity:** M · **Files:** `src/components/inbox-list.tsx:94,134,259-298,341-353`
- **Issue:** The conversation header has about 288 px of fixed-width buttons, leaving 0–44 px for the client's name and phone link; at 320 px the Delete button is clipped. The inbox is a fixed-height box inside a scrolling page, so the reply box is below the fold. Enter sends, and the hint says Shift+Enter for a new line, which touch keyboards do not have. Android Back leaves the inbox instead of returning to the list.
- **Solution:** On mobile: back, avatar, name and one overflow menu on the first row; call link and "Create quotation" on a second row. Make an open conversation full-viewport. Send on Enter only for fine pointers. Use `pushState` so Back returns to the list.
- **Impact:** Professionals can read and answer leads on a phone, which is the product's core loop.
- **Done when:** At 320 px the name and call link are readable, all actions are reachable, multi-line replies are possible, and Back returns to the list.

**P1-17 · Community post cards squeeze the author name to nothing**
- **Status:** Verified by arithmetic · **Complexity:** S · **Files:** `src/components/community/post-card.tsx:121-167`
- **Issue:** Avatar, a non-shrinking kind badge (up to about 167 px), and the menu button leave 0–60 px for the name on phones, and the row can overflow the card.
- **Solution:** Move the kind and Featured badges to the meta line under the name.
- **Impact:** Readable feed on small phones; no sideways scroll. WCAG 1.4.10.
- **Done when:** At 320 px with the longest badge the name shows at least 12 characters and the page does not scroll sideways.

**P1-18 · The quotation builder is cramped on phones and loses work easily**
- **Status:** Verified by arithmetic · **Complexity:** M · **Files:** `src/components/quotations/quotation-builder.tsx:124-154,184,209,240`
- **Issue:** Quantity, unit and unit price share one row at 65–78 px each; a price like 12500.00 is clipped while typing. The running total and Save are at the end of the page. Cancel goes back with no warning, and nothing protects against an accidental navigation.
- **Solution:** On mobile, put quantity and unit on one row and unit price full-width on the next with the line total beside it. Add a fixed bottom bar with total and Save. Keep a draft in `sessionStorage` and warn before leaving with unsaved changes.
- **Impact:** The main paid feature becomes comfortable on the device most members use.
- **Done when:** At 320 px a seven-digit price is fully visible; the total is always on screen; reloading mid-edit restores the draft.

**P1-19 · The directory filter panel closes and focus is lost after every change**
- **Status:** Verified · **Complexity:** S–M · **Files:** `src/app/(site)/directory/page.tsx:48`, `src/components/directory-filters.tsx:17,23-29`
- **Issue:** The filter form is keyed on the query, so each change remounts it. On a phone the panel collapses after every selection; keyboard focus returns to the top; each change adds a history entry; the new result count is not announced.
- **Solution:** Remove the key and sync from props. Use `router.replace` without scroll. Keep the panel open while filters are active. Add a polite live region with the result count.
- **Impact:** Filtering by profession and place takes one pass instead of five. WCAG 3.2.2, 4.1.3.
- **Done when:** Three filters can be set in a row without the panel closing or focus moving; Back leaves the directory in one step.

**P1-20 · Keyboard focus is invisible on navy surfaces**
- **Status:** Verified · **Complexity:** S · **Files:** `src/app/globals.css:23,125-128`
- **Issue:** The focus outline is the same navy as the hero, steps section, footer and preview bar (contrast 1.00:1). Keyboard users cannot see where they are there.
- **Solution:** A two-tone ring (navy outline plus a white outer ring), or a yellow outline on dark sections.
- **Impact:** WCAG 2.4.7 and 1.4.11 pass on every surface.
- **Done when:** Tabbing through the home page and footer shows a visible indicator on every stop.

**P1-21 · Most routes give no feedback during navigation, and error pages lose the site frame**
- **Status:** Verified · **Complexity:** M · **Files:** `src/app/(site)/` (new `loading.tsx`, `error.tsx`, `not-found.tsx`), `src/app/admin/` (new `error.tsx`), `src/app/error.tsx`, `src/app/not-found.tsx`, `src/components/ui/misc.tsx:37`
- **Issue:** Only the directory and admin have loading states. Everywhere else a tap freezes the old page until the server answers. The error and 404 pages sit at the root, so they render without header, navigation or footer, and without a heading.
- **Solution:** Add a shared `(site)/loading.tsx` and skeletons for community, inbox and quotations. Do not add one to `/p/[username]`, because that would turn missing profiles into a 200 response. Add `(site)/error.tsx`, `(site)/not-found.tsx` and `admin/error.tsx` so they render inside the layout, with an `h1` and a home link.
- **Impact:** The site feels responsive on slow connections; lost users can navigate away from an error.
- **Done when:** Navigating to community, inbox and quotations on throttled 3G shows a skeleton within 200 ms; a 404 shows the header and footer; a missing profile still returns HTTP 404.

**P1-22 · Admin tables cut off the content moderators must read**
- **Status:** Verified · **Complexity:** M · **Files:** `src/components/admin/data-table.tsx:94,165,198,207`, `src/app/admin/layout.tsx:36`
- **Issue:** Cells are truncated at 288 px with no way to expand, so post bodies, review text and report details cannot be read before acting on them. The scroll area is not keyboard-reachable, and every row menu is labelled "Row actions".
- **Solution:** A row-detail dialog for long text; three-line clamp in body columns; a focusable, labelled scroll region; row-specific menu labels; remove the width cap on list pages.
- **Impact:** Moderation decisions are made on full information.
- **Done when:** A moderator can read a full reported post before hiding it, using keyboard only.

**P1-23 · The language toggle changes only 10–15% of the interface**
- **Status:** Verified · **Complexity:** L · **Files:** `src/lib/i18n.ts`, all client components with user-facing text
- **Issue:** About 75 strings are translated: shell, guest home, auth labels, directory title, pricing cards. Onboarding, profiles, the inquiry dialog, guest reply and quotation pages, inbox, builder, community, account, toasts and all error messages stay English. With Filipino selected, `<html lang="fil-PH">` is then wrong for most of the page, so screen readers use the wrong voice.
- **Solution:** Translate in order of visitor reach: profile visitor view and inquiry dialog, `/r` and `/q` pages, onboarding, auth errors, then member tools. Until a screen is translated, mark it `lang="en"`.
- **Impact:** The toggle keeps its promise for homeowners, the audience least likely to be comfortable in English.
- **Done when:** A homeowner can go from home to a sent inquiry and read the reply entirely in Filipino.
- **Owner decision needed:** how far translation should go (see section 15).

#### Performance and SEO

**P1-24 · Nothing is cached**
- **Status:** Config verified ✔; cost suspected · **Complexity:** S for (a), S–M for (b), M for (c) · **Files:** `src/app/layout.tsx:8,28`, `src/server/entitlements.ts:9-14`, `custom-worker.ts`, `open-next.config.ts`
- **Issue:** `force-dynamic` at the root, a locale cookie read in the root layout, a session read in the header, and no cache configured mean every page is rendered and queried per request.
- **Solution, cheapest first:** (a) keep plan settings in memory for about 60 seconds; (b) cache the anonymous home page data for 60 seconds; (c) in the Worker entry, serve anonymous GET requests for a short allowlist (home, directory, profiles, community, legal pages) from the edge cache for 30–60 seconds, keyed on URL and language and never used when a session cookie is present.
- **Impact:** Lower time to first byte, fewer D1 reads and less CPU for the anonymous traffic that makes up most visits.
- **Done when:** A second anonymous request to a profile within the window causes no D1 queries; a signed-in request never receives a cached page (tested).
- **Risk:** Medium for (c). A signed-in page must never be cached. Confirm first that the cache API works on the current hostname; it may need the custom domain.

**P1-25 · The directory ranking query reads every listed profile on every view**
- **Status:** Query shape verified; row counts suspected — confirm with `EXPLAIN QUERY PLAN` · **Complexity:** M · **Files:** `src/server/profiles.ts:178`, `src/server/entitlements.ts:47`, `src/lib/validation.ts:198`
- **Issue:** Results are ordered by a sub-query on subscriptions, which no index can serve, so the database evaluates and sorts every matching profile to return 13. The same query runs on both home pages. Paging uses offsets up to page 500.
- **Solution:** Store a rank tier (or premium-until date) on the profile, updated by billing writes and the daily job. Index it with status, published flag and updated date. Move to keyset pagination.
- **Impact:** Directory cost stays flat as membership grows.
- **Done when:** The query plan shows an index scan without a temporary sort; ranking tests still pass.

**P1-26 · Every visitor downloads about 264 KB of compressed JavaScript, about 44 KB of it unused**
- **Status:** Verified from the existing build output · **Complexity:** S · **Files:** `next.config.ts`, `src/components/ui/button.tsx:2`, `ui/dialog.tsx:4`, `ui/dropdown.tsx:4`, `profile/photo-gallery.tsx:4`, `src/components/user-menu.tsx`
- **Issue:** Importing from the `radix-ui` umbrella package pulls in Select, Menubar, Slider, Tooltip and more; the app uses four primitives. Anonymous visitors also download the sign-in client because the user menu shares the layout chunk.
- **Solution:** Add `radix-ui` to `experimental.optimizePackageImports`, or import the four scoped packages. Load the auth client only when signing out.
- **Impact:** About 45–55 KB less compressed JavaScript per page; faster interaction on low-end Android; smaller Worker.
- **Done when:** A fresh build's shared chunks are at least 40 KB smaller (compressed) and dialogs and menus still work.

**P1-27 · Twelve font files are preloaded on every route**
- **Status:** Verified ✔ · **Complexity:** S · **Files:** `src/app/layout.tsx:22-23`
- **Issue:** Barlow in four weights and Barlow Condensed in two, each with two subsets, produce 12 preloaded files, about 152 KB at high priority before first paint.
- **Solution:** Preload the `latin` subset only (ñ is included; the peso sign loads on demand). Drop weight 500 and Condensed 600, or load them without preload. Aim for three preloads.
- **Impact:** About 100 KB less before first paint on mobile data.
- **Done when:** The page head has at most three font preloads and ñ and ₱ still render in Barlow.

**P1-28 · Images are served at one size for every use**
- **Status:** Verified · **Complexity:** M · **Files:** `src/lib/image-compress.ts`, `src/server/storage.ts:42`, `src/components/professional-card.tsx:16`, `src/components/community/post-card.tsx:197`, `src/app/(site)/p/[username]/page.tsx:368`, `src/components/profile/photo-gallery.tsx`
- **Issue:** Uploads are up to 1920 px. The same file is used for 64 px avatars, grid cards, feed photos and the lightbox. There is no `srcset` anywhere.
- **Solution:** When compressing in the browser, also produce a roughly 480 px version and upload it under a derived key. Use `srcset` and `sizes` on cards, feed and gallery; keep the original for the lightbox; fall back to the original for images uploaded before the change. Add width and height to avatars and logos.
- **Impact:** Several times fewer image bytes on directory, profile and feed pages; lower data cost for users.
- **Done when:** A directory page at 360 px transfers under 300 KB of images; old images still display.

**P1-29 · Profession pages in the sitemap cannot be indexed**
- **Status:** Verified ✔ · **Complexity:** S for canonicals, M for path routes · **Files:** `src/app/sitemap.ts:20`, `src/app/(site)/directory/page.tsx:28,44`
- **Issue:** The sitemap lists `/directory?profession=…` pages, but every directory variant declares `/directory` as its canonical address, so search engines fold them together. There are no location pages.
- **Solution:** Give single-facet pages (profession, province, or both) their own canonical and a matching heading such as "Electricians in Cebu". Keep search and deeper pages `noindex`. List only combinations that have results. Path routes such as `/directory/electrician/cebu` are the stronger version.
- **Impact:** Pages that can rank for "electrician in Cebu" style searches, the main organic entry for this product.
- **Done when:** A profession page's canonical is itself, its `h1` names the profession and place, and the sitemap lists only non-empty combinations.

---

### P2 — Medium

| ID | Issue (status) | Solution | Impact | Size | Done when |
|---|---|---|---|---|---|
| **P2-1** | Facebook is a "trusted" linking provider, so its email-verified flag is not required (`src/server/auth.ts:89`). Suspected; only matters once Facebook login is enabled. | Remove `facebook` from `trustedProviders`. | Prevents account takeover through an unverified Facebook email. | S | Linking with an unverified provider email is refused in a test. |
| **P2-2** | Webhook de-duplication is check-then-insert, and refund totals are read-modify-write (`api/webhooks/paypal/route.ts:47,84`, `billing.ts:208`). Verified; needs concurrent deliveries to trigger. | Claim the event first with insert-or-ignore; add refunds in SQL keyed by refund id. | Two simultaneous partial refunds cannot wrongly revoke Premium. | S | A concurrent duplicate delivery test changes state once. |
| **P2-3** | Free members cannot turn off a client link or delete a quotation once it is in locked history, while the public link keeps working (`src/server/quotations.ts:127,137-148`). Verified ✔. Edits also never consume quota, and the shared page falls back to the login email. | Let "turn off link" and "delete" bypass the history gate; show locked rows with those two actions. Decide whether locked links should expire. Drop the login-email fallback. | Members keep control of documents they have sent; no unintended email exposure. | S–M | A Free account can disable and delete last month's quotation. |
| **P2-4** | Rate limits are spent before validation, and browser validation is off, so a too-short message burns one of 3 contact or 5 inquiry attempts per hour; guests are keyed by IP, which mobile carriers share (`http.ts:84`). The single 60-per-hour upload limit also stalls a Premium portfolio after about six projects. Mechanism verified; real-world impact suspected. | Validate on the client; consume quota after validation and captcha pass; raise guest limits; scope upload limits by plan. | Fewer false "too many requests" for genuine users. | S | An invalid submission does not reduce the remaining quota. |
| **P2-5** | A community post is published before its photos upload; failed photos cannot be retried and posts cannot be edited (`community/post-composer.tsx:68-77`). Verified. | Keep failed files with a Retry action against the same post; show the real error. | A weak connection no longer costs a daily post. | S–M | A failed photo can be retried without reposting. |
| **P2-6** | Inbox shows a success toast even when the action failed; a thread opened this session stays "read" after a new reply (`inbox-list.tsx:83-114`). Verified. | Return success from `setStatus` and branch on it; clear the local-opened flag on new messages. | Honest feedback; new replies are not missed. | S | A forced failure shows only the error toast. |
| **P2-7** | `/directory?q=` longer than 60 characters crashes the page; `province: "constructor"` and similar pass an `in` check and cause a 500 (`validation.ts:68,89,138,192-196`, `admin/actions.ts:35`, `admin/queries.ts:111`). Verified ✔. | `.catch(undefined)` on the three query fields; `Object.hasOwn` in the four checks. | No crash or alert email from a hand-edited URL. | S | Both inputs return a normal page or a 422. |
| **P2-8** | Raw validation text without field names reaches users, for example "Line 2: Too small: expected number to be >=0"; a price like `12.345` or a discount typed `12,5` becomes invalid silently (`http.ts:113`, `quotation-builder.tsx:48`). Verified. | Custom messages with field labels; validate price and discount input in the builder. Builds on P1-14. | Clear, fixable errors. | S | Each listed case shows a plain-language message beside the field. |
| **P2-9** | The PDF silently drops curly quotes, dashes, bullets and emoji ("Client's" prints as "Clients"), prints "PHP" where the screen shows ₱, and its footer hardcodes `tibay.ph`, which is not the deployed address (`src/lib/quotation-pdf.ts:21,153`, `money.ts:16`). Verified ✔. | Map typographic punctuation to plain characters, or embed a font with those glyphs and the peso sign; take the footer from the site URL. | The PDF matches the screen; no dead link on a client document. | S–M | Text pasted from an iPhone prints intact; the footer shows the real address. |
| **P2-10** | Photo delete, "Turn off link" and "Remove reply" act immediately; review delete uses a native prompt while everything else uses the app's dialog (`project-editor.tsx:262`, `quotation-actions.tsx:168`, `review-actions.tsx:60`, `review-form.tsx:43`). Verified. | Confirm dialog, or an Undo toast for photos. | Fewer accidental losses; one consistent pattern. | S | Each action asks first or can be undone. |
| **P2-11** | Editor sheets discard everything on an outside tap, Escape or Cancel; the sheet shows a drag handle that does nothing; a plan-limit response closes the form and loses input (`profile-editor.tsx:54-61`, `project-editor.tsx:80,201-204,311`, `ui/dialog.tsx:26`). Verified. | When there are unsaved changes, block outside-tap close and confirm; keep the form open behind the upgrade prompt; remove or implement the handle. | No lost typing on a phone. | S–M | A changed form asks before closing. |
| **P2-12** | Upgrade prompts interrupt: any 402 opens a modal; picking extra photos fires a toast and a modal together; every Free quotation view has a banner that cannot be dismissed; `/quotations/new` redirects silently at the limit (`api-client.ts:23,37`, `project-editor.tsx:114`, `quotations/[id]/page.tsx:37`, `quotations/new/page.tsx:15`). Verified. | Inline message in context with a "See Premium" link; dismissible banners; redirect with a reason and show it. | Upselling without blocking the task. | S–M | No flow shows two prompts at once; the limit redirect explains itself. |
| **P2-13** | Community "Load more" replaces the list rather than adding to it; post photos open the raw file in a new tab although a lightbox exists (`community/page.tsx:155`, `post-card.tsx:189`). Verified. | Append on load; reuse `PhotoGallery`. | Natural feed reading. | M | Loading more keeps earlier posts and scroll position. |
| **P2-14** | The pricing comparison table has a 448 px minimum width, so it always scrolls sideways on phones (`pricing-table.tsx:91`). Verified. | Remove the minimum; narrower value columns; wrapping feature column. | Pricing readable on the device most buyers use. | S | No sideways scroll at 320 px. |
| **P2-15** | Missing input hints: phone has no `autoComplete="tel"`; contact email no `autoComplete`; the inquiry and quotation contact fields have none; the 2FA code has no length limit; the username field silently drops characters (`profile-editor.tsx:119,122`, `visitor-tools.tsx:92`, `quotation-builder.tsx:98`, `onboarding-form.tsx:74`). Verified. Landline numbers such as `(02) 8123 4567` are also rejected. | Add the attributes; explain the username rule inline; accept landlines. | Faster typing and autofill on phones. | S | Autofill offers phone and email; a landline saves. |
| **P2-16** | Primary mobile actions use the 36 px button; some links are 16–20 px tall; scrolling strips have no visual cue (`site-shell.tsx:65`, `directory-filters.tsx:51`, `visitor-tools.tsx:203`, `post-card.tsx:172`). Verified. WCAG 2.5.8 passes. | 44 px primary actions below the `sm` breakpoint; `min-h-11` on small links; edge fade on scroll strips. | Fewer mis-taps. | S | Primary mobile actions measure at least 44 px. |
| **P2-17** | No `h1` on the post page, quotation pages, error and 404 pages; the directory and pricing skip from `h1` to `h3`; post cards have no heading (`community/[postId]/page.tsx`, `quotation-document.tsx:25`, `professional-card.tsx:20`, `pricing-table.tsx:44,67`). Verified. | Correct the levels. | Screen-reader navigation by heading; clearer structure for search engines. WCAG 1.3.1, 2.4.6. | S | Every page has one `h1` and no skipped level. |
| **P2-18** | The star rating is a `radiogroup` of five buttons with no arrow-key behaviour (`review-form.tsx:79-95`). Verified. | Native radio inputs inside labels, as `intent-picker.tsx` already does. | Keyboard users can rate. WCAG 4.1.2. | S | Arrow keys change the rating; one tab stop. |
| **P2-19** | Unread state is bold text plus a label on a role-less element; the account dot counts replies its label does not mention; upload progress and directory loading are not announced; the totals list re-announces on every keystroke; focus is lost after dialogs opened from a menu (`inbox-list.tsx:184`, `user-menu.tsx:27`, `project-editor.tsx:284`, `quotation-builder.tsx:209`, `post-card.tsx:156`). Verified in code; screen-reader behaviour suspected. | Visually hidden "Unread" text; correct labels; polite live regions; announce only the grand total; return focus to the trigger. | WCAG 1.4.1, 4.1.3, 2.4.3. | S–M | A screen-reader pass over inbox and builder hears each state once. |
| **P2-20** | The admin area has no skip link (11 links before the content); text field borders are 1.84:1 against white (`admin/layout.tsx:17-37`, `globals.css:22`). Verified. | Reuse the site skip link; darken `--color-input` to about `#8a8478` (about 3.6:1). | WCAG 2.4.1, 1.4.11. | S | Skip link works in admin; input borders measure 3:1 or more. |
| **P2-21** | Page entrance animations start the main content at zero opacity; the first project photo is lazy-loaded; the fixed mobile action bar sits inside the animated wrapper, which may detach it from the viewport on some browsers (`(site)/template.tsx:6`, `globals.css:57,327`, `photo-gallery.tsx:39`, `p/[username]/page.tsx:490`). Mechanism verified; effect on load time and on Firefox Android and iOS Safari suspected. | Animate position only, not opacity; use `backwards` fill mode; load the first photo eagerly with high priority; remove the fade from cover images. | Faster largest-content paint, estimated 300–600 ms; fixed bar stays put. | S | The main image is visible in the first paint; the bar stays fixed on iOS Safari and Firefox Android. |
| **P2-22** | PDF download, QR download and preview rely on blob and data links that commonly fail inside Messenger and Facebook's in-app browsers, where clients open shared links. No supported-browser floor is declared; several CSS features need roughly Safari 16.4 (`quotation-actions.tsx:33,62`, `visitor-tools.tsx:155`). Suspected — test in those apps. | A server route that returns the PDF as a normal download, used as the fallback; declare the support floor. | Clients can save a quotation from the app they opened it in. | M | A quotation downloads from Messenger's browser on Android and iOS. |
| **P2-23** | Image compression decodes the full photo before scaling and has one decoder with no fallback; a 48–108 megapixel photo may crash a low-memory phone; HEIC from the Files app is rejected with a generic message (`image-compress.ts:20-30`). Code verified; device impact suspected. | Resize during decode where supported; fall back to an image element; specific message for HEIC. | Uploads work on budget phones. | M | A 50-megapixel photo uploads on a 3 GB Android phone. |
| **P2-24** | Every image request runs the full Next.js server (`src/app/img/[...key]/route.ts`). A directory page is 13 Worker requests. Verified. | Serve the bucket from an R2 custom domain; meanwhile handle `/img/` in the Worker entry before Next.js. | Fewer Worker requests and less CPU. | S–M | Image requests no longer appear as Next.js invocations. |
| **P2-25** | Profile and project pages load every project and every photo row then trim in code, in up to five sequential rounds; the header and pages repeat the same profile and count queries (`profiles.ts:14,101-105`, `site-shell.tsx:28`, `home/member-home.tsx:33-40`). Verified. | A cards query and a single-project query; start independent queries together; wrap the three repeated lookups in `cache()`. | Faster first byte; 3–6 fewer queries per signed-in page. | M | Query counts drop as stated and tests pass. |
| **P2-26** | Visitors to a profile download the owner's editors and the validation library, about 35 KB compressed (`image-compress.ts:3`, `plans.ts`, `p/[username]/page.tsx`). Verified from the build. | Move the shared constants to a module without `zod`; load editors with `next/dynamic` for owners only. | Lighter most-shared page. | S | The visitor profile bundle is at least 30 KB smaller. |
| **P2-27** | The Worker bundle includes client-only libraries (jsPDF, the Radix package); the last measured size was about 2.38 MiB against a 3 MiB limit and CI only prints it. Password hashing and full server rendering are likely above the Free plan's CPU limit (`.github/workflows/ci.yml:38`, `password.ts:4`). Bundle verified; CPU suspected — check `cpuTime` in Workers observability. | Exclude client-only libraries from the server build; fail CI above about 2.8 MiB; plan for Workers Paid before launch. | Deploys do not fail unexpectedly; sign-in is reliable. | S | CI fails on an oversized bundle; CPU figures are recorded. |
| **P2-28** | No favicon is wired (the file exists in `public/` but nothing references it), no touch icon or manifest; no default social image although the large-card format is declared; per-page social tags drop the site name (`layout.tsx:16-17`, `public/favicon.svg`). Verified. | `src/app/icon.svg`, `apple-icon.png`, `manifest.ts`, a default `opengraph-image.png`, a shared base for per-page tags. Check that WebP previews render in Messenger and Viber. | Proper icon in tabs and search; link previews when shared. | S | Icons load; a shared profile shows a preview image. |
| **P2-29** | The sitemap includes homeowner and empty profiles, omits project pages and posts, has no dates on static pages, and reads up to 40,000 rows on every fetch (`sitemap.ts:12-22`). Verified. | Filter to professionals with content; add projects and recent posts; cache for an hour. | Better crawl coverage; less database load. | S–M | The sitemap matches those rules and is cached. |
| **P2-30** | The author of a hidden review can delete it and post it again; the "verified" badge needs only one sent inquiry; a member whose review is hidden sees "Thanks for your review" and nothing appears (`reviews.ts:124-154`, `reviews-section.tsx:24`). Verified. | Keep a record of hidden reviews so re-posting is blocked; require a professional's reply before "verified"; tell the author their review was hidden. | Moderation holds; the badge means something. | S | Re-posting after a hide is refused; the author sees the hidden notice. |
| **P2-31** | Homeowner accounts get a Requests inbox that can never fill, and the API accepts inquiries addressed to them; a signed-in requester who typed a phone number gets no reply email (`user-menu.tsx:39`, `api/inquiries/[username]/route.ts:24`, `inquiries.ts:99`). Verified. | Gate both on professional intent; fall back to the account email; prefill name and contact when signed in. | Less confusion; replies reach the sender. | S | Homeowners see no Requests item; signed-in senders get reply emails. |
| **P2-32** | No "restore comment" admin action; hiding reported content does not close the report; no account-deletion tool for privacy requests (`admin/actions.ts:15-32`, `admin/reports/page.tsx:41`). Verified. | Add restore; resolve reports automatically on hide; add an audited delete-user action that reuses the P0-1 path. | Complete moderation loop. | S | Each action exists and is audited. |
| **P2-33** | Layering drift: 22 of 36 route files and 6 pages query the database directly; an import cycle between `http.ts`, `auth.ts` and `storage.ts`; duplicated predicates and date helpers; dead PayMongo fields, unused exports and alert kinds that are never raised (`ARCHITECTURE.md:68`, `billing.ts:311-316`). Reported by a review pass; partly re-checked. | Small shared helpers; move route bodies into `src/server`; break the cycle with an errors module; remove dead code. | Easier, safer changes. | M | No cycle; no direct database calls in route files touched. |
| **P2-34** | Documents have drifted: `README.md` and `DEPLOYMENT.md` say nothing is deployed; `PROJECT_PLAN.md` says Premium does not buy ranking, but it does; `ARCHITECTURE.md` lists reviews as out of scope; `SECURITY.md` has eleven claims that no longer hold (see section 9.3). Verified. | Update with each related fix; correct `SECURITY.md` as part of Phase 0. | Documents can be trusted again. | S | Each listed claim matches the code. |
| **P2-35** | CI has no bundle budget, no format check, and does not run the smoke scripts that are the only real sign-up, login and 2FA coverage. Tests mock authentication entirely, never render most pages, and do not cover account deletion or admin revoke. Verified. | Add the budget, a page-render smoke test for every public route, real-auth smoke in CI, and tests for each P0 fix. | The classes of bug found in this audit get caught automatically. | M | CI fails on the bugs listed in P2-7 and P0-1 when re-introduced. |
| **P2-36** | The scheduled job's response is ignored, so failures are silent; the onboarding retry reports any failure as "username taken" (`custom-worker.ts:13`, `api/profile/route.ts:53-57`). Reported by a review pass. | Alert on a failed job; retry only on a unique-constraint error. | Real errors surface. | S | A forced job failure raises an alert. |
| **P2-37** | Missing indexes on child tables used by cascading deletes and admin lists; the unread-notification count scans all of a user's notifications on every signed-in page; `audit_logs` and `usage_counters` are never pruned (`schema.ts:227-339,515-518`, `community.ts:215`, `maintenance.ts:53-63`). Verified from the schema. | One migration with the indexes and a partial index for unread notifications; prune counters older than two months. | Deletes and admin lists stay fast as data grows. | S | The migration applies cleanly; query plans use the new indexes. |

---

### P3 — Low

| ID | Issue (status) | Solution | Size | Done when |
|---|---|---|---|---|
| **P3-1** | The subscription's `custom_id` is set in the browser, so a third party paying once could re-point a member's link (`billing.ts:99-101`). Verified. | Resolved by P0-3. | — | Covered by P0-3 tests. |
| **P3-2** | Share and thread tokens can reach logs and alert messages when a request fails (`http.ts:91-94`). Verified. | Redact `/r/` and `/q/` path segments before logging. | S | Alerts show a masked path. |
| **P3-3** | Uploads without a declared length are fully buffered before the size check; no pixel-dimension limit; photo data is only stripped in the browser; images of removed content stay cached for a year (`storage.ts:10-50`, `img/[...key]/route.ts:17`). Verified. | Count bytes while reading; reject very large dimensions; accept or shorten the cache period. | S–M | An oversized streamed upload is cut off early. |
| **P3-4** | Inquiries a member sent remain in professionals' inboxes after the member deletes their account; `/r/` is not in `robots.txt`; `/q/` is both disallowed and `noindex`, so crawlers never see the `noindex` (`schema.ts:550`, `robots.ts:8`). Verified. | Anonymise sent inquiries on deletion; tidy the robots rules. | S | Deleted members' names and contacts are gone from inboxes. |
| **P3-5** | The quotation list stops at 200 and mislabels the remainder as locked for Premium; quotation numbers have no uniqueness guarantee under a rare race (`quotations.ts:39-43,78`, `schema.ts:362`). First verified, second suspected. | Pagination and a correct count; a unique index on user and number with retry. | S | A 201st quotation is reachable; duplicate numbers are impossible. |
| **P3-6** | Small accessibility items: looping animations keep running under reduced motion; stars are 2.15:1; the two chart colours have the same lightness; a disabled link stays focusable; a filter is labelled only "Filter" (`globals.css:172-180`, `reviews/stars.tsx`, `admin/charts.tsx:6-7`, `visitor-tools.tsx:154`, `data-table.tsx:146`). Verified. | One-line fixes each. | S | Each passes on re-check. |
| **P3-7** | Design drift: the page-title style is copied into five files; heading sizes vary by page; colours outside the token set (slate, amber, six avatar hues); one-off text sizes; avatar circle, count pill and tab styles repeated; rounded shapes mixed with the "squared" theme. Verified. | Extract `PageTitle`, `Avatar`, `CountPill` and `PillTabs`; add the missing tokens. | M | The repeated class strings exist in one place each. |
| **P3-8** | Desktop refinements: the profile contact area is a full-width card with empty space beside the text; the builder's six-column row starts only at the large breakpoint; the fixed mobile bar covers the last lines of the footer. Verified. | Sticky contact column on wide screens; earlier multi-column builder; footer padding. | M | Layout uses the width at 1280 px. |
| **P3-9** | Home pages fetch about three times the rows they show; the inbox ships up to 100 threads with all messages to the browser; the chart library loads on every admin page; links to many filtered directory pages may each prefetch. First three verified, last suspected. | Pass limits; load messages when a thread opens; lazy-load charts; turn off prefetch on filter chips. | S–M | Payload and query counts drop. |
| **P3-10** | Structured data is limited to the business and rating on profiles; the home page has no canonical; `robots.ts` disallows a `/dev/` path that does not exist. The hero line "Joined by 5,000+ members" is a fixed marketing figure, noted in the code as the owner's choice and not the real count. Verified. | Add `WebSite`, `Organization` and breadcrumb data; small fixes. For the member line, consider the real count or wording without a number; a stated figure that is not true is a consumer-protection and trust risk. | S | Rich-result test passes. |
| **P3-11** | Filipino content is not reachable by search engines because the language is a cookie on the same address. Verified. | Only if Tagalog search matters: a `/fil` prefix for translated public pages with language alternates. | M–L | Optional. |
| **P3-12** | Hygiene: a sample PDF (`Q-202612-001-Michael.pdf`) is tracked in git; success response shapes vary; logs are unstructured; `audit()` swallows write failures; a project-id list would exceed the parameter limit if the admin limit were raised above 100. Reported by a review pass. | Remove the file; add a request id to logs; cap the admin limit or chunk the query. | S | Each addressed. |

---

## 5. Proposed UI/UX improvements

These consolidate the items above into what a user would notice. No redesign is proposed; the visual identity (blueprint navy, hard-hat yellow, Barlow) is distinctive and works.

1. **Errors where the mistake is** (P1-14, P2-8). Messages beside the field, the page scrolls to the first one, plain wording with the field name.
2. **No dead ends in sign-up** (P1-10, P1-11, P1-12). Honest messages, resend, back, retry for the verification check, and return to where the user started.
3. **Never lose typing** (P1-18, P2-11). Drafts for the quotation builder, a confirmation before closing a changed form, forms that stay open behind an upgrade prompt.
4. **Feedback for every action** (P1-21, P2-6, P2-19). Skeletons during navigation, truthful toasts, announced progress.
5. **Confirm or undo destructive actions, one pattern** (P2-10).
6. **Upsell without blocking** (P2-12). Inline messages and dismissible banners.
7. **Readable documents** (P1-8, P2-9). A complete printed quotation and a PDF that matches the screen.
8. **Consistent components** (P3-7). One page title, avatar, pill and tab component.
9. **Translation that follows the visitor's path** (P1-23).

---

## 6. Mobile and desktop optimization strategies

### 6.1 Mobile first

Design and test at **360 × 640** as the baseline and **320 px** as the floor, in both languages, because Filipino labels are 30–60% longer.

| Strategy | Items |
|---|---|
| One-row header with a menu sheet; header height as a CSS variable for all sticky offsets | P1-15 |
| Rows with many actions collapse to name plus an overflow menu; badges move below the name | P1-16, P1-17 |
| Long forms get a fixed bottom bar with the primary action and key figure | P1-18 |
| Filters stay open while in use and apply without remounting | P1-19 |
| 44 px primary actions; visible cue on horizontal scroll strips | P2-16 |
| No table wider than the screen unless it is genuinely tabular data | P2-14 |
| Correct keyboard and autofill hints on every input | P2-15 |
| Small images for small slots | P1-28 |
| Less JavaScript and fewer fonts before first paint | P1-26, P1-27, P2-26 |
| Works inside Messenger and Facebook's browsers | P2-22 |
| Uploads that survive budget phones and large camera sensors | P2-23 |

### 6.2 Desktop

| Strategy | Items |
|---|---|
| Admin list pages use the full width; long text opens in a detail view | P1-22 |
| Profile page: sticky contact and inquiry column beside the content on wide screens | P3-8 |
| Quotation builder: multi-column line items from the medium breakpoint | P3-8 |
| Keyboard focus visible on every surface | P1-20 |
| Directory landing pages with specific headings | P1-29 |

### 6.3 Cross-browser

Declare a support floor (suggested: Safari 16.4, Chrome 111, Firefox 128, with graceful behaviour on iOS 16.0–16.3). Remove the one confirmed incompatibility (P1-9). Test the suspected ones on real devices (P2-21, P2-22, P2-23).

---

## 7. Recommended feature enhancements

All are **recommendations**, not defects. Each solves an observed gap without adding a new area to the product. None reverses an owner decision.

| ID | Feature | Problem it solves | Priority | Size | Done when |
|---|---|---|---|---|---|
| FEAT-01 | Create a quotation from a request: client details prefilled, the share link posted into the thread | Retyping; lost context between inbox and builder | P2 | M | A quotation started from a request has the client filled in and appears in the thread |
| FEAT-02 | Quotation status (draft, sent, viewed, accepted) with an Accept button on the shared page | Professionals cannot tell whether a client saw or agreed | P2 | M | Status updates when the client opens and accepts |
| FEAT-03 | Resend verification and change email on the "check your email" screen | Sign-up dead ends (pairs with P1-10) | P1 | S | Both work and are rate-limited |
| FEAT-04 | Bell notifications for new requests, client replies and reviews | The bell covers only hearts and comments | P2 | S | Each event creates a notification |
| FEAT-05 | Profile completeness checklist; thin profiles ranked lower or held out of the directory | New profiles are listed immediately, even when empty | P2 | S–M | Empty profiles are not in the directory or sitemap |
| FEAT-06 | Reorder projects and choose which stay visible on Free | After a downgrade the oldest projects are shown, not the best | P2 | S–M | The owner's order decides visibility |
| FEAT-07 | Edit a post; add or retry photos | Typos and failed uploads cost a daily post (pairs with P2-5) | P2 | S–M | Author can edit text and photos |
| FEAT-08 | Saved line items and "use as template" for quotations | Repeated typing on a phone | P3 | M | A saved item can be inserted in two taps |
| FEAT-09 | Switch between monthly and annual, and resubscribe during a cancelled period | Members cannot change plan or avoid a lapse | P3 | M | Both work in sandbox |
| FEAT-10 | "Ask for a review" link or QR from a completed request or quotation | New professionals have no reviews | P3 | S | Link opens the review form for that professional |
| FEAT-11 | Account basics: change name and email, list and sign out other sessions | The reviewer display name cannot be edited | P3 | S–M | Each is available under Account |
| FEAT-12 | Directory search across profession labels, services and service areas; optional licence number (PRC, PCAB) shown as a badge | Search matches only business names and stored slugs | P3 | M | Searching "aircon" finds matching professionals |

---

## 8. Affected files and components

| Area | Files | Items |
|---|---|---|
| Billing | `src/server/billing.ts`, `src/server/paypal.ts`, `src/server/auth.ts`, `src/server/admin/actions.ts`, `src/components/account/paypal-subscribe.tsx`, `src/app/api/billing/**`, `src/app/api/webhooks/paypal/route.ts` | P0-1, P0-2, P0-3, P1-6, P2-2 |
| Configuration and deploy | `wrangler.jsonc`, `.env`, `next.config.ts`, `custom-worker.ts`, `open-next.config.ts`, `package.json`, `DEPLOYMENT.md`, `scripts/make-admin.mjs`, `.github/workflows/ci.yml` | P0-4, P0-5, P1-7, P1-24, P1-26, P2-27, P2-35 |
| Request handling | `src/server/http.ts`, `src/lib/api-client.ts`, `src/lib/validation.ts`, (new) `src/instrumentation.ts` | P1-4, P1-5, P1-14, P2-4, P2-7, P2-8, P3-2 |
| Auth and onboarding | `src/components/auth-forms.tsx`, `social-buttons.tsx`, `turnstile.tsx`, `onboarding-form.tsx`, `src/app/(site)/login/page.tsx`, `src/app/api/auth/[...all]/route.ts`, `src/app/api/profile/route.ts` | P1-1, P1-10, P1-11, P1-12, P2-1, P2-36 |
| Site shell and styles | `src/components/site-shell.tsx`, `user-menu.tsx`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/(site)/template.tsx`, `src/components/ui/*` | P1-8, P1-15, P1-20, P1-27, P2-20, P2-21, P3-6, P3-7 |
| Error and loading | `src/app/error.tsx`, `not-found.tsx`, (new) `(site)/loading.tsx`, `(site)/error.tsx`, `(site)/not-found.tsx`, `admin/error.tsx`, `global-error.tsx` | P1-5, P1-21 |
| Directory and SEO | `src/app/(site)/directory/page.tsx`, `src/components/directory-filters.tsx`, `professional-card.tsx`, `src/server/profiles.ts`, `src/server/entitlements.ts`, `src/app/sitemap.ts`, `robots.ts`, (new) `icon.svg`, `manifest.ts`, `opengraph-image.png` | P1-9, P1-19, P1-25, P1-29, P2-28, P2-29, P3-10 |
| Profile and projects | `src/app/(site)/p/[username]/**`, `src/components/profile/*`, `src/lib/image-compress.ts`, `src/server/storage.ts`, `src/app/img/[...key]/route.ts` | P0-6, P1-13, P1-28, P2-10, P2-11, P2-23, P2-24, P2-25, P2-26 |
| Quotations | `src/components/quotations/*`, `src/lib/quotation-pdf.ts`, `src/lib/money.ts`, `src/server/quotations.ts`, `src/app/(site)/quotations/**`, `src/app/q/[token]/page.tsx` | P1-8, P1-18, P2-3, P2-9, P2-22, P3-5 |
| Inbox and inquiries | `src/components/inbox-list.tsx`, `profile/visitor-tools.tsx`, `src/server/inquiries.ts`, `src/app/api/inquiries/**` | P1-2, P1-16, P2-6, P2-31 |
| Community and reviews | `src/components/community/*`, `src/components/reviews/*`, `src/server/community.ts`, `src/server/reviews.ts` | P1-17, P2-5, P2-13, P2-18, P2-30 |
| Admin | `src/components/admin/*`, `src/app/admin/**`, `src/server/admin/*` | P1-22, P2-32 |
| Maintenance and schema | `src/server/maintenance.ts`, `src/server/db/schema.ts`, new migration | P1-3, P1-25, P2-37 |
| Translation | `src/lib/i18n.ts` and every client component with visible text | P1-23 |
| Tests | `tests/integration/*`, `tests/e2e/app.spec.ts`, `scripts/smoke*.mjs` | all P0, P2-35 |

---

## 9. Technical implementation guidelines

### 9.1 Rules for every change

- **Read the bundled Next.js docs first** (`node_modules/next/dist/docs/`). This version differs from earlier ones, as `AGENTS.md` states.
- **One concern per change**, each with its test. Billing changes go in alone.
- **Authorisation stays in `route()`** and ownership stays in the `WHERE` clause. Do not add a route that bypasses the wrapper without an equivalent check.
- **Limits stay single-statement.** Do not replace an insert-with-condition by a count followed by an insert.
- **Money stays in integer centavos**, computed by `calculateQuotation` only.
- **No new dependencies** are needed for any P0 or P1 item. The Workers Rate Limiting binding (P1-4) is platform configuration, not a package.
- **Keep the Worker under budget.** Build with `next build --webpack` and check the size on every change that adds an import.
- **Use `pnpm`**, not `npm`. Do not seed or reset the local development database; use the isolated end-to-end environment (`pnpm e2e:prepare`, `pnpm e2e:serve`).
- **No production deploy and no switch to live payments without explicit approval.**

### 9.2 Specific guidance

- **Billing (P0-1 to P0-3).** Order operations as: cancel at PayPal, clear the provider id, then change local status. If PayPal fails, stop and report; do not leave a local state that says cancelled while PayPal keeps charging. Rehearse monthly, annual, cancel, revoke, ban, delete and refund in sandbox before release.
- **Edge caching (P1-24c).** Decide cacheability in the Worker entry before Next.js runs. Bypass when any session cookie is present, for non-GET requests, and for paths outside the allowlist. Key on full URL, language cookie and the server-component request variant. Store with an explicit short lifetime because Next.js marks dynamic pages as not cacheable.
- **Loading states (P1-21).** A `loading.tsx` on a route makes missing records return 200 instead of 404. Keep `/p/[username]`, project and post pages without one, or resolve the record before the boundary.
- **Form errors (P1-14).** The server already returns `details` with a path and message per issue. Keep that array in `ApiRequestError` and map paths to field names in one helper; do not write per-form parsing.
- **Image variants (P1-28).** Derive the small key from the original key so no schema change is needed. Validate it with the same key pattern and count both files as one photo against plan limits. Delete both together.
- **Print (P1-8).** Use an opt-out attribute on site chrome. Do not use element selectors in the print rule.
- **Migrations.** Additive only. Generate with `pnpm db:generate`; apply locally in the test environment first.
- **Translation (P1-23).** Pass the dictionary into client components as props, as the auth forms already do. Do not ship the whole dictionary to every page.

### 9.3 `SECURITY.md` claims to correct

| Line | Claim | Reality |
|---|---|---|
| 20 | Linking requires the provider's verified email | Trusted providers skip that check (P2-1) |
| 26 | Every API route is wrapped in `route()` | The auth catch-all, cron and webhook are not |
| 27, 29 | Admin needs role and 2FA; every admin action is audited; promotion needs database access | Not true for `/api/auth/admin/*` (P1-1) |
| 40 | The price is never taken from the client | The subscription is created in the browser and the amount is unchecked (P0-3) |
| 45 | Duplicate deliveries are no-ops | Not for concurrent partial refunds (P2-2) |
| 79 | Images are re-encoded, which removes photo metadata | Only through the site's own uploader (P3-3) |
| 80 | Plan limits cap total storage | Post photos have no account-wide cap |
| 102 | Enable WAF rate limiting on the zone | Not available on the current `workers.dev` address (P1-4) |
| 106 | `.env.example` has no values | It contains the Turnstile test secret |
| 124 | The contact email is never displayed | It, or the login email, appears on quotations (P2-3) |
| 125 | Deleting an account erases everything | The PayPal subscription and sent inquiries remain (P0-1, P3-4) |

---

## 10. Expected user and business benefits

| Group | Benefit | From |
|---|---|---|
| Homeowners and clients | Find a professional on a small phone, in their language, and reach them without dead ends; open and save a quotation from Messenger | P1-9, P1-15, P1-19, P1-23, P2-22 |
| Professionals | Answer leads and write quotations comfortably on a phone; printed and PDF documents are complete and correct; get what Premium promises | P0-6, P1-8, P1-13, P1-16, P1-18, P2-9 |
| New members | Sign-up that tells the truth, can be retried, and returns them to what they were doing | P1-10, P1-11, P1-12 |
| People using assistive technology | Visible focus, announced errors, operable widgets | P1-14, P1-20, P2-17 to P2-20 |
| The business: revenue | No wrongful charges, disputes or refunds; price integrity; fewer lost upgrades | P0-1, P0-2, P0-3, P1-6, P1-11 |
| The business: growth | Indexable profession and place pages; link previews; faster pages on mobile data | P1-24 to P1-29, P2-28, P2-29 |
| The business: cost and resilience | Fewer database reads and Worker requests; an attacker cannot exhaust the quota; failures are reported | P1-3, P1-4, P1-5, P1-24, P1-25 |
| The business: trust | Moderation that holds; no phishing through the site's email; accurate documentation | P1-1, P1-2, P2-30, P2-34 |

Measurable targets are in section 12. No baseline exists yet, so they are targets, not predicted gains.

---

## 11. Implementation risks and dependencies

### 11.1 Risks

| Risk | Where | Mitigation |
|---|---|---|
| A billing change breaks activation or renewal | P0-1 to P0-3, P1-6, P2-2 | Tests for every path; full sandbox rehearsal; release alone; watch alerts for a week |
| A signed-in page is served from cache to someone else | P1-24c | Bypass on any session cookie; explicit test; start with legal pages only |
| Ranking changes when the rank column is introduced | P1-25 | Existing ranking tests; backfill in the migration; compare results before and after |
| A loading boundary turns 404s into 200s | P1-21 | Exclude record pages; assert the status in tests |
| Guest reply emails without the message body reduce replies | P1-2 | Clear subject and link; measure reply rate |
| Old images lack the small variant | P1-28 | Fall back to the original; optional backfill later |
| Visual regressions from font and header changes | P1-15, P1-27 | Screenshot comparison at 320, 360, 768 and 1280 px in both languages |
| Bundle-import changes break dialogs or menus | P1-26 | End-to-end tests already cover them; manual check of each dialog |
| Translation adds strings faster than they are reviewed | P1-23 | Translate by journey; have a native speaker review each batch |
| Uncommitted findings are wrong | All "Suspected" items | Each names the check that confirms it; do that first |

### 11.2 Dependencies on the owner

| Needed | For |
|---|---|
| Real support and sender email addresses; verified Resend domain and key | P0-4 |
| Rotation of any real secret that was in `.env` | P0-5 |
| Build or remove the timeline feature | P0-6 |
| PayPal sandbox rehearsal, then live credentials and webhook id | P0-1 to P0-3 |
| A custom domain | P1-4, P1-24, P2-24, and the Google sign-in redirect address |
| Workers Free or Paid | P2-27 |
| Scope of Filipino translation | P1-23, P3-11 |
| Minimum supported browsers | Section 6.3 |
| The member-count line on the home page | P3-10 |

### 11.3 Order dependencies

- P0-3 before P3-1. P0-1 before the admin delete tool in P2-32.
- P1-14 before P2-8. P1-10 with FEAT-03. P2-5 with FEAT-07.
- P1-15 before any other sticky-offset work.
- Baseline measurement (step 0) before P1-24 to P1-28, so gains can be shown.
- P2-35 (tests and CI) alongside Phase 0, so each P0 fix lands with its test.

---

## 12. Acceptance criteria

Each item has its own "Done when". The plan as a whole is complete when the following hold.

**Billing and security**
- No path (delete, revoke, ban, refund, cancel) leaves an active PayPal subscription attached to an account that is not Premium. Proven by tests and a sandbox rehearsal.
- A payment that does not match the plan price never grants Premium.
- The built Worker contains no secrets; production configuration contains no placeholders.
- All admin capability goes through the audited, 2FA-gated path.

**Functionality**
- Every feature named on the pricing page exists.
- No user-reachable input produces a 500.
- Every public route renders in an automated test.

**Mobile** (360 × 640 baseline, 320 px floor, English and Filipino)
- No horizontal page scroll on any route.
- Every primary action is at least 44 px and reachable without scrolling sideways.
- The sign-up, inquiry, reply and quotation journeys can each be completed on a phone.

**Accessibility** (WCAG 2.2 AA)
- Zero critical or serious automated findings on the main routes.
- Every journey can be completed by keyboard with a visible focus indicator.
- Form errors are announced and tied to their field.

**Performance** (targets on a mid-range Android profile with 4G throttling; to be confirmed against the baseline)
- Largest Contentful Paint at or under 2.5 s, Interaction to Next Paint at or under 200 ms, Cumulative Layout Shift at or under 0.1 on home, directory and profile.
- Shared JavaScript for an anonymous page at or under 210 KB compressed.
- At most three font preloads.
- Directory page images under 300 KB at 360 px.
- Worker bundle under 2.8 MiB compressed, enforced in CI.

**SEO**
- Profession and place pages have their own canonical and heading and appear in the sitemap only when non-empty.
- Icons, manifest and a default social image are present.
- Private and token pages remain `noindex`.

**Reliability**
- A page render error, a failed scheduled job and a rejected payment each raise an owner alert.

---

## 13. Testing and validation checklist

### Step 0 — baseline (before any change)
- [ ] Lighthouse mobile on `/`, `/directory`, a profile, a project page and `/community`; record LCP, INP, CLS, total bytes
- [ ] Workers observability: `cpuTime` for a profile page and for sign-in
- [ ] D1 rows read for one directory view; `EXPLAIN QUERY PLAN` for the directory query
- [ ] `/admin/system` alerts and the mail provider's log for email failures
- [ ] Screenshots at 320, 360, 390, 768 and 1280 px in both languages for home, directory, profile, inbox, builder, community, pricing

### Automated
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration` pass
- [ ] `pnpm e2e:prepare` then `pnpm test:e2e` pass on desktop and mobile projects
- [ ] New tests: account deletion cancels PayPal; revoke then renewal; revoke then activate; ban; amount mismatch; concurrent webhook; cleanup with 100 objects; missed renewal webhook
- [ ] New test: every public route renders with status 200, and missing records return 404
- [ ] New test: `/directory` with a 100-character query; `province: "constructor"`
- [ ] Automated accessibility scan (axe) on the main routes
- [ ] Bundle-size check in CI

### Billing rehearsal (PayPal sandbox)
- [ ] Subscribe monthly; subscribe annual
- [ ] Renewal extends the period
- [ ] Member cancel; access lasts to the period end
- [ ] Admin revoke; PayPal shows cancelled; renewal does not restore
- [ ] Ban; PayPal shows cancelled
- [ ] Delete account; PayPal shows cancelled
- [ ] Full refund; partial refund
- [ ] Modified-price attempt is rejected

### Devices and browsers
- [ ] Android Chrome on a low-memory phone (3–4 GB)
- [ ] iOS Safari on current iOS and on iOS 16
- [ ] Firefox Android
- [ ] Messenger and Facebook in-app browsers on Android and iOS: open a profile, send an inquiry, open and download a quotation
- [ ] Desktop Chrome, Safari, Firefox, Edge at 1280 and 1920 px
- [ ] Upload a 50-megapixel photo and a HEIC file

### Accessibility, manual
- [ ] Keyboard-only pass through sign-up, inquiry, review, quotation and inbox
- [ ] Screen reader pass (TalkBack and VoiceOver) through the same journeys
- [ ] 200% zoom and 320 px reflow
- [ ] Reduced-motion setting

### Content and output
- [ ] Print preview of a quotation: all sections present, no site chrome
- [ ] PDF with curly quotes, dashes, ñ and the peso sign
- [ ] Link preview of a profile in Messenger and Viber
- [ ] Rich-results test on a profile; sitemap and robots fetched and checked
- [ ] Real sign-up on the preview deployment receives its email

### After release
- [ ] Watch alerts and email failures for a week
- [ ] Repeat step 0 and compare

---

## 14. Prioritized implementation roadmap

Durations assume one developer and are estimates. Nothing here is deployed to production without approval.

### Phase 0 — Safe to charge and safe to deploy (about one week)
Goal: no wrongful charges, working email, clean configuration.

P0-1, P0-2, P0-3, P0-4, P0-5, P0-6 (at minimum remove the claim), P1-1, P1-3, P1-5, P1-7, plus the tests from P2-35 that cover them and the `SECURITY.md` corrections (P2-34). Ends with the sandbox rehearsal.

### Phase 1 — Verified bugs, small fixes (about one week)
Goal: remove every confirmed defect that is S-sized.

P1-8, P1-9, P1-10, P1-11, P1-12, P1-13, P1-20, P2-6, P2-7, P2-9, P2-10, P2-14, P2-15, P2-17, P2-18, P2-20, P2-28, P2-31, P2-36, P3-6, FEAT-03.

### Phase 2 — Mobile, forms and accessibility (about two weeks)
Goal: every core journey is comfortable on a 360 px phone.

P1-14, P1-15, P1-16, P1-17, P1-18, P1-19, P1-21, P1-22, P2-8, P2-11, P2-12, P2-16, P2-19, P2-21, P2-22, P2-23.

### Phase 3 — Performance, SEO and resilience (about two weeks)
Goal: fast on mobile data, discoverable, hard to knock over. Starts with the step 0 baseline.

P1-26, P1-27 (quick wins first), P1-24, P1-25, P1-28, P1-29, P1-4, P1-6, P1-2, P2-2, P2-24, P2-25, P2-26, P2-27, P2-29, P2-37.

### Phase 4 — Maintainability, translation and features (ongoing)
Goal: keep the codebase easy to change and extend what members can do.

P1-23 (by journey), P2-1, P2-3, P2-4, P2-5, P2-13, P2-30, P2-32, P2-33, P2-34, P2-35 (remainder), all P3 items, FEAT-01, FEAT-02, FEAT-04 to FEAT-12 as chosen.

---

## 15. Actionable task checklist

### Decisions needed before work starts
- [ ] Timeline feature: build it or remove the claim (P0-6)
- [ ] Real support and sender email addresses (P0-4)
- [ ] Custom domain: yes or no, and when (P1-4, P1-24)
- [ ] Workers Free or Paid (P2-27)
- [ ] How far Filipino translation should go (P1-23, P3-11)
- [ ] Minimum supported browsers (section 6.3)
- [ ] Keep or change the "5,000+ members" line (P3-10)
- [ ] Which feature recommendations to pursue (section 7)

### Phase 0
- [ ] P0-1 Cancel PayPal on account deletion; alert on `unknown_user`
- [ ] P0-2 Cancel PayPal and unlink on admin revoke and ban; correct the wording
- [ ] P0-3 Create subscriptions on the server; verify the amount; sandbox test of a modified price
- [ ] P0-4 Real addresses; rename the dev Worker; sandbox as default; startup check
- [ ] P0-5 Delete `.env`; rotate secrets; remove PayMongo keys; build check
- [ ] P0-6 Ship the timeline or remove the three mentions
- [ ] P1-1 Block `/api/auth/admin/*`
- [ ] P1-3 Fix the cleanup query chunking; add the test
- [ ] P1-5 Add `instrumentation.ts` error reporting; show the digest
- [ ] P1-7 Correct deploy docs and scripts
- [ ] Tests for every item above; correct `SECURITY.md`
- [ ] Sandbox billing rehearsal

### Phase 1
- [ ] P1-8 Scope the print rule; print styles for the quotation
- [ ] P1-9 Replace `params.size`
- [ ] P1-10 Honest login and sign-up states; resend and back (with FEAT-03)
- [ ] P1-11 Carry `next` through sign-up, verification and onboarding
- [ ] P1-12 Turnstile retry and pending state
- [ ] P1-13 Keep the photo step open at the last slot
- [ ] P1-20 Two-tone focus ring
- [ ] P2-6 Truthful inbox toasts
- [ ] P2-7 Query-string and prototype-key fixes
- [ ] P2-9 PDF characters, peso sign, footer address
- [ ] P2-10 Confirm or undo destructive actions
- [ ] P2-14 Pricing table width
- [ ] P2-15 Input attributes; landline numbers
- [ ] P2-17 Heading levels
- [ ] P2-18 Star rating as radio inputs
- [ ] P2-20 Admin skip link; input border contrast
- [ ] P2-28 Icons, manifest, default social image
- [ ] P2-31 Homeowner inbox gating; reply email fallback
- [ ] P2-36 Alert on failed scheduled job; onboarding retry
- [ ] P3-6 Small accessibility fixes

### Phase 2
- [ ] P1-14 Field-level errors with scroll and focus
- [ ] P1-15 One-row mobile header; header-height variable
- [ ] P1-16 Mobile inbox conversation view
- [ ] P1-17 Post card header
- [ ] P1-18 Mobile quotation builder; draft and leave warning
- [ ] P1-19 Directory filters without remount
- [ ] P1-21 Loading states; error and 404 inside the layout
- [ ] P1-22 Admin table detail view
- [ ] P2-8 Plain-language validation messages
- [ ] P2-11 Unsaved-changes protection in sheets
- [ ] P2-12 Non-blocking upgrade prompts
- [ ] P2-16 Tap targets and scroll cues
- [ ] P2-19 Live regions, labels, focus return
- [ ] P2-21 Entrance animations and first-image priority
- [ ] P2-22 Server PDF download; in-app browser test
- [ ] P2-23 Image decode fallback; HEIC message

### Phase 3
- [ ] Step 0 baseline measurements
- [ ] P1-26 Trim the Radix import; lazy auth client
- [ ] P1-27 Reduce font preloads
- [ ] P1-24 Plan-settings memo; home data cache; edge cache for anonymous pages
- [ ] P1-25 Rank column, index, keyset pagination
- [ ] P1-28 Small image variant and `srcset`
- [ ] P1-29 Indexable profession and place pages
- [ ] P1-4 First-tier rate limiting; drop unsigned webhooks early
- [ ] P1-6 Reconcile with PayPal before expiring
- [ ] P1-2 Notification emails without message body; confirmed contact email
- [ ] P2-2 Atomic webhook claim and refund totals
- [ ] P2-24 Images outside the Next.js server
- [ ] P2-25 Leaner profile queries; `cache()` on repeated lookups
- [ ] P2-26 Editors and `zod` out of the visitor bundle
- [ ] P2-27 Bundle budget in CI; CPU check
- [ ] P2-29 Sitemap coverage and caching
- [ ] P2-37 Index migration; counter pruning
- [ ] Repeat baseline and compare

### Phase 4
- [ ] P1-23 Translate by journey
- [ ] P2-1, P2-3, P2-4, P2-5, P2-13, P2-30, P2-32
- [ ] P2-33 Layering, duplication, dead code
- [ ] P2-34 Remaining documentation updates
- [ ] P2-35 Remaining CI and test work
- [ ] P3-1 to P3-12 as time allows
- [ ] Chosen feature recommendations

---

*This plan is for review. No application code, configuration or data was changed in producing it; the only file added to the repository is this document.*
