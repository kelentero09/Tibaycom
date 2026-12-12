import { readdirSync, readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';
import type { PaypalOrder, PaypalSubscription } from '@/server/paypal';
import { setTestEnv } from '../stubs/cloudflare-context';

export const SITE = 'http://localhost:3000';
export const PAYPAL = { clientId: 'paypal-client-id', secret: 'paypal-client-secret', webhookId: 'WH-INTEGRATION', monthly: 'P-TESTMONTHLY', annual: 'P-TESTANNUAL', api: 'https://api-m.sandbox.paypal.com' };
export const CRON_SECRET = 'cron_integration_secret';
export const ALERT_WEBHOOK = 'https://hooks.tibay.test/alerts';

let platform: PlatformProxy<CloudflareEnv> | undefined;
export let env: CloudflareEnv;

/** Starts real (in-memory) D1 and R2 through Miniflare, applies every migration and installs the env for server modules. */
export async function setupTestPlatform(overrides: Partial<CloudflareEnv> = {}) {
  platform = await getPlatformProxy<CloudflareEnv>({ configPath: 'wrangler.jsonc', persist: false });
  env = {
    ...platform.env,
    APP_ENV: 'test',
    PUBLIC_SITE_URL: SITE,
    SUPPORT_EMAIL: 'support@tibay.test',
    EMAIL_FROM: 'Tibay PH <no-reply@tibay.test>',
    BETTER_AUTH_SECRET: 'integration-secret-integration-secret',
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    RESEND_API_KEY: 're_test',
    CRON_SECRET,
    // Optional integrations (not part of the generated env type): chat webhook for owner alerts, PayPal sandbox.
    ...({ ALERT_WEBHOOK_URL: ALERT_WEBHOOK, PAYPAL_ENV: 'sandbox', PAYPAL_CLIENT_ID: PAYPAL.clientId, PAYPAL_CLIENT_SECRET: PAYPAL.secret, PAYPAL_WEBHOOK_ID: PAYPAL.webhookId, PAYPAL_PLAN_MONTHLY: PAYPAL.monthly, PAYPAL_PLAN_ANNUAL: PAYPAL.annual } as object),
    ...overrides,
  };
  setTestEnv(env);
  for (const file of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(`migrations/${file}`, 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await env.DB.prepare(statement).run();
    }
  }
  return env;
}

export async function teardownTestPlatform() {
  await platform?.dispose();
}

/* ------------------------------------------------------------------ */
/* Outbound HTTP (PayPal, Turnstile, Resend) is always faked           */
/* ------------------------------------------------------------------ */

export const outbound = {
  emails: [] as { to: string[]; subject: string }[],
  /** What PayPal's API "knows": the source of truth the server must consult. */
  paypalSubscriptions: new Map<string, PaypalSubscription>(),
  /** One-time orders the server created at the fake PayPal. */
  paypalOrders: new Map<string, PaypalOrder>(),
  /** How many times money was actually taken for a one-time order. */
  paypalCaptures: 0,
  /** Subscription ids the server asked PayPal to cancel. */
  paypalCancelled: [] as string[],
  paypalDown: false,
  turnstileOk: true,
  resendDown: false,
  /** Bodies posted to the alert chat webhook. */
  webhookCalls: [] as string[],
};

let paypalCounter = 0;
/** Registers a subscription at the fake PayPal: active, on the monthly plan, first payment made, created for `userId`. */
export function paypalSubscription(userId: string, patch: Partial<PaypalSubscription> & { interval?: 'monthly' | 'annual'; paid?: boolean; amount?: string } = {}) {
  const { interval = 'monthly', paid = true, amount = interval === 'annual' ? '3990.00' : '399.00', ...rest } = patch;
  const days = interval === 'annual' ? 365 : 30;
  const subscription: PaypalSubscription = {
    id: `I-TEST${String(++paypalCounter).padStart(8, '0')}`,
    plan_id: PAYPAL[interval],
    status: 'ACTIVE',
    custom_id: userId,
    billing_info: { next_billing_time: new Date(Date.now() + days * 86_400_000).toISOString(), ...(paid ? { last_payment: { amount: { currency_code: 'PHP', value: amount }, time: new Date().toISOString() } } : {}) },
    ...rest,
  };
  outbound.paypalSubscriptions.set(subscription.id, subscription);
  return subscription;
}

export function installFetchMock() {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://challenges.cloudflare.com/turnstile')) return json({ success: outbound.turnstileOk });
    if (url === ALERT_WEBHOOK) {
      outbound.webhookCalls.push(String((JSON.parse(String(init?.body)) as { text: string }).text));
      return json({ ok: true });
    }
    if (url.startsWith('https://api.resend.com/emails')) {
      if (outbound.resendDown) return json({ message: 'Service unavailable' }, 503);
      const body = JSON.parse(String(init?.body)) as { to: string[]; subject: string };
      outbound.emails.push({ to: body.to, subject: body.subject });
      return json({ id: 'email_1' });
    }
    if (url.startsWith(PAYPAL.api)) {
      if (outbound.paypalDown) return json({ message: 'Service unavailable' }, 503);
      const path = url.slice(PAYPAL.api.length);
      const headers = new Headers(init?.headers);
      if (path === '/v1/oauth2/token') return headers.get('authorization') === `Basic ${btoa(`${PAYPAL.clientId}:${PAYPAL.secret}`)}` ? json({ access_token: 'paypal-access-token', expires_in: 3600 }) : json({ error: 'invalid_client' }, 401);
      if (headers.get('authorization') !== 'Bearer paypal-access-token') return json({ message: 'Unauthorized' }, 401);
      if (path === '/v1/notifications/verify-webhook-signature') {
        // The real API checks a certificate signature; the fake accepts the marker the test helper sends, for OUR webhook id only.
        const body = JSON.parse(String(init?.body)) as { webhook_id: string; transmission_sig: string; webhook_event?: { id?: string } };
        const genuine = body.webhook_id === PAYPAL.webhookId && body.transmission_sig === `signed:${body.webhook_event?.id}`;
        return json({ verification_status: genuine ? 'SUCCESS' : 'FAILURE' });
      }
      const planMatch = path.match(/^\/v1\/billing\/plans\/([^/]+)$/);
      if (planMatch) {
        const value = planMatch[1] === PAYPAL.monthly ? '399.00' : planMatch[1] === PAYPAL.annual ? '3990.00' : null;
        if (!value) return json({ message: 'The specified resource does not exist.' }, 404);
        return json({ id: planMatch[1], billing_cycles: [{ tenure_type: 'REGULAR', sequence: 1, pricing_scheme: { fixed_price: { value, currency_code: 'PHP' } } }] });
      }
      // One-time payments (Orders API). The fake buyer "approves" when a test calls `approvePaypalOrder`.
      if (path === '/v2/checkout/orders' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { purchase_units: { custom_id?: string; amount: { currency_code: string; value: string } }[] };
        const order: PaypalOrder = { id: `ORDER${String(++paypalCounter).padStart(10, '0')}`, status: 'CREATED', purchase_units: [{ custom_id: body.purchase_units[0]!.custom_id, amount: body.purchase_units[0]!.amount }] };
        outbound.paypalOrders.set(order.id, order);
        return json(order, 201);
      }
      const orderMatch = path.match(/^\/v2\/checkout\/orders\/([^/]+)(\/capture)?$/);
      if (orderMatch) {
        const order = outbound.paypalOrders.get(decodeURIComponent(orderMatch[1]!));
        if (!order) return json({ message: 'The specified resource does not exist.' }, 404);
        if (!orderMatch[2]) return json(order);
        if (order.status !== 'APPROVED') return json({ message: 'The requested action could not be performed.' }, 422); // not approved, or already captured
        const unit = order.purchase_units![0]!;
        order.status = 'COMPLETED';
        unit.payments = { captures: [{ id: `CAPTURE${String(++paypalCounter).padStart(8, '0')}`, status: 'COMPLETED', amount: unit.amount, seller_receivable_breakdown: { paypal_fee: { value: '17.96' } }, create_time: new Date().toISOString() }] };
        outbound.paypalCaptures += 1;
        return json(order, 201);
      }
      const match = path.match(/^\/v1\/billing\/subscriptions\/([^/]+)(\/cancel)?$/);
      const subscription = match && outbound.paypalSubscriptions.get(decodeURIComponent(match[1]!));
      if (!match || !subscription) return json({ message: 'The specified resource does not exist.' }, 404);
      if (!match[2]) return json(subscription);
      outbound.paypalCancelled.push(subscription.id);
      subscription.status = 'CANCELLED';
      if (subscription.billing_info) delete subscription.billing_info.next_billing_time;
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected outbound request in test: ${url}`);
  });
}

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

type UserOptions = { role?: 'user' | 'admin'; twoFactor?: boolean; banned?: boolean };
export async function createUser(id: string, options: UserOptions = {}) {
  const now = Date.now();
  await env.DB.prepare('INSERT INTO user (id, name, email, email_verified, role, banned, two_factor_enabled, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)')
    .bind(id, `User ${id}`, `${id}@tibay.test`, options.role ?? 'user', options.banned ? 1 : 0, options.twoFactor ? 1 : 0, now, now)
    .run();
  return id;
}

export async function createProfile(userId: string, username = `pro-${userId}`) {
  const id = `profile-${userId}`;
  const now = Date.now();
  await env.DB.prepare("INSERT INTO profiles (id, user_id, username, business_name, province, city, created_at, updated_at) VALUES (?, ?, ?, ?, 'Cebu', 'Argao', ?, ?)")
    .bind(id, userId, username, `Business ${userId}`, now, now)
    .run();
  return id;
}

export async function setSubscription(userId: string, options: { status?: 'active' | 'expired' | 'revoked'; endsInDays: number; interval?: 'monthly' | 'annual'; price?: number }) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO subscriptions (id, user_id, interval, status, price_amount, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT(user_id) DO UPDATE SET status = excluded.status, current_period_end = excluded.current_period_end',
  )
    .bind(`sub-${userId}`, userId, options.interval ?? 'monthly', options.status ?? 'active', options.price ?? 39_900, now - 86_400_000, now + options.endsInDays * 86_400_000, now, now)
    .run();
}

export const one = <T = Record<string, unknown>>(query: string, ...params: unknown[]) => env.DB.prepare(query).bind(...params).first<T>();
export const count = async (query: string, ...params: unknown[]) => Number((await one<{ n: number }>(query, ...params))?.n ?? 0);

/* ------------------------------------------------------------------ */
/* Calling route handlers                                              */
/* ------------------------------------------------------------------ */

type Handler = (request: Request, segment: { params: Promise<never> }) => Promise<Response>;
type CallOptions = { as?: string | null; body?: unknown; raw?: Uint8Array; params?: Record<string, string>; origin?: string | null; headers?: Record<string, string>; method?: string; url?: string };

/** Invokes a route handler the way the Worker would. `as` sets the authenticated user (see the auth mock in each test file). */
export async function call(handler: Handler, options: CallOptions = {}) {
  const method = options.method ?? 'POST';
  const headers = new Headers(options.headers);
  if (options.origin !== null) headers.set('origin', options.origin ?? SITE);
  if (options.as) headers.set('x-test-user', options.as);
  headers.set('cf-connecting-ip', headers.get('cf-connecting-ip') ?? '203.0.113.10');
  let body: BodyInit | undefined;
  if (options.raw) {
    body = options.raw as unknown as BodyInit;
    headers.set('content-type', 'application/octet-stream');
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers.set('content-type', 'application/json');
  }
  const request = new Request(options.url ?? `${SITE}/api/test`, { method, headers, body: method === 'GET' ? undefined : body });
  const response = await handler(request, { params: Promise.resolve(options.params ?? {}) as Promise<never> });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { text };
  }
  return { status: response.status, data, headers: response.headers };
}

/** The buyer approves a one-time order in the PayPal window (nothing is charged until the server captures it). */
export function approvePaypalOrder(orderId: string) {
  const order = outbound.paypalOrders.get(orderId);
  if (!order) throw new Error(`No such PayPal order in the fake: ${orderId}`);
  order.status = 'APPROVED';
  return order;
}

/** Builds a PayPal webhook delivery. `signed: false` (or a changed body) makes the fake verification API answer FAILURE. */
export function paypalWebhook(event: { id: string; type: string; resource: unknown }, options: { signed?: boolean; tamper?: boolean; headers?: boolean } = {}) {
  const payload = JSON.stringify({ id: event.id, event_type: event.type, resource: event.resource });
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.headers !== false)
    Object.assign(headers, {
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-test',
      'paypal-transmission-id': `tx-${event.id}`,
      'paypal-transmission-time': new Date().toISOString(),
      'paypal-transmission-sig': options.signed === false ? 'forged' : `signed:${event.id}`,
    });
  return new Request(`${SITE}/api/webhooks/paypal`, { method: 'POST', headers, body: options.tamper ? payload.replace(event.id, `${event.id}x`) : payload });
}

/** Shared mock for `@/server/auth`: the session is whoever the `x-test-user` header names, loaded from the real database. */
export const authMock = () => ({
  isAdmin: (user: { role?: string | null }) => user.role === 'admin',
  getAuth: () => ({
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('x-test-user');
        if (!id) return null;
        const row = await one<{ id: string; name: string; email: string; role: string; banned: number; two_factor_enabled: number }>('SELECT * FROM user WHERE id = ?', id);
        if (!row || row.banned) return null;
        return { session: { id: `session-${id}` }, user: { id: row.id, name: row.name, email: row.email, role: row.role, twoFactorEnabled: !!row.two_factor_enabled } };
      },
    },
  }),
});

/** Minimal valid image payloads (magic bytes + padding). */
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(64).fill(1)]);
export const WEBP = new Uint8Array([...new TextEncoder().encode('RIFF'), 0, 0, 0, 0, ...new TextEncoder().encode('WEBPVP8 '), ...new Array<number>(64).fill(1)]);
