import 'server-only';
import type { BillingInterval } from '@/lib/plans';
import { optionalEnv } from './db';

/**
 * Access is kept for a few days past the scheduled charge: PayPal retries a failed renewal, and the
 * webhook for a successful one can land after the billing time. Without this, payers would drop to Free at renewal.
 */
export const PAYPAL_GRACE_MS = 3 * 86_400_000;

export type PaypalConfig = {
  clientId: string;
  clientSecret: string;
  webhookId: string;
  live: boolean;
  api: string;
  plans: Record<BillingInterval, string>;
};

/** Null until every PayPal setting is present — the Subscribe button is hidden rather than taking money the server cannot verify. */
export function getPaypalConfig(): PaypalConfig | null {
  const clientId = optionalEnv('PAYPAL_CLIENT_ID');
  const clientSecret = optionalEnv('PAYPAL_CLIENT_SECRET');
  const webhookId = optionalEnv('PAYPAL_WEBHOOK_ID');
  const monthly = optionalEnv('PAYPAL_PLAN_MONTHLY');
  const annual = optionalEnv('PAYPAL_PLAN_ANNUAL');
  if (!clientId || !clientSecret || !webhookId || !monthly || !annual) return null;
  const live = optionalEnv('PAYPAL_ENV') === 'live';
  return { clientId, clientSecret, webhookId, live, api: live ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com', plans: { monthly, annual } };
}

export const paypalPlanInterval = (config: PaypalConfig, planId: string | undefined): BillingInterval | null =>
  planId === config.plans.monthly ? 'monthly' : planId === config.plans.annual ? 'annual' : null;

export type PaypalSubscription = {
  id: string;
  plan_id?: string;
  status?: 'APPROVAL_PENDING' | 'APPROVED' | 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED' | (string & {});
  /** Set by our button to the Tibay PH user id when the subscription is created. */
  custom_id?: string;
  billing_info?: {
    next_billing_time?: string;
    failed_payments_count?: number;
    last_payment?: { amount?: { currency_code?: string; value?: string }; time?: string };
    last_failed_payment?: { amount?: { currency_code?: string; value?: string }; time?: string; reason_code?: string };
  };
};

/** `PAYMENT.SALE.*` resource: one charge against a subscription. */
export type PaypalSale = {
  id: string;
  state?: string;
  billing_agreement_id?: string;
  amount?: { total?: string; currency?: string };
  transaction_fee?: { value?: string; currency?: string };
  create_time?: string;
};

/** `PAYMENT.SALE.REFUNDED` / `REVERSED` resource. `sale_id` is the sale (subscription) or capture (one-time payment) that was refunded. */
export type PaypalRefund = { id: string; sale_id?: string; amount?: { total?: string; currency?: string } };

export type PaypalEvent = { id: string; event_type: string; resource: { id?: string } & Record<string, unknown> };

export class PaypalError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** "399.00" → 39900 centavos. Returns 0 for anything that is not a plain amount. */
export const paypalCentavos = (value: string | undefined) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(Math.abs(amount) * 100) : 0;
};

let cachedToken: { key: string; token: string; expiresAt: number } | null = null;

async function accessToken(config: PaypalConfig): Promise<string> {
  const key = `${config.api}|${config.clientId}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  const response = await fetch(`${config.api}/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const payload = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!response.ok || !payload?.access_token) throw new PaypalError(`PayPal sign-in failed (${response.status})`, response.status);
  cachedToken = { key, token: payload.access_token, expiresAt: Date.now() + (payload.expires_in ?? 300) * 1000 };
  return payload.access_token;
}

async function request<T>(path: string, init: { method: 'GET' | 'POST'; body?: string }): Promise<T | null> {
  const config = getPaypalConfig();
  if (!config) throw new PaypalError('PayPal is not configured.', 503);
  const response = await fetch(`${config.api}${path}`, {
    method: init.method,
    headers: { authorization: `Bearer ${await accessToken(config)}`, accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body,
  });
  if (response.status === 401) cachedToken = null;
  if (response.status === 204) return null;
  const payload = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !payload) throw new PaypalError(payload?.message ?? `PayPal request failed (${response.status})`, response.status);
  return payload;
}

export const isPaypalSubscriptionId = (id: string) => /^I-[A-Z0-9]{6,40}$/.test(id);

export async function getPaypalSubscription(id: string): Promise<PaypalSubscription> {
  const subscription = await request<PaypalSubscription>(`/v1/billing/subscriptions/${encodeURIComponent(id)}`, { method: 'GET' });
  if (!subscription?.id) throw new PaypalError('PayPal returned no subscription.', 502);
  return subscription;
}

type PaypalPlan = { billing_cycles?: { tenure_type?: string; pricing_scheme?: { fixed_price?: { value?: string; currency_code?: string } } }[] };
const planPrices = new Map<string, { centavos: number; expiresAt: number }>();

/**
 * The regular price of one of our plans, in centavos, as PayPal has it. Used to refuse a subscription whose first
 * payment is lower than the plan (a price override passed when the subscription was created in the browser).
 * Returns null when the plan has no fixed regular price to compare against.
 */
export async function getPaypalPlanPrice(planId: string): Promise<number | null> {
  const key = `${getPaypalConfig()?.api}|${planId}`;
  const cached = planPrices.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.centavos;
  const plan = await request<PaypalPlan>(`/v1/billing/plans/${encodeURIComponent(planId)}`, { method: 'GET' });
  const regular = plan?.billing_cycles?.find((cycle) => cycle.tenure_type === 'REGULAR')?.pricing_scheme?.fixed_price;
  const centavos = regular?.currency_code === 'PHP' ? paypalCentavos(regular.value) : 0;
  if (centavos <= 0) return null;
  planPrices.set(key, { centavos, expiresAt: Date.now() + 10 * 60_000 });
  return centavos;
}

/* ------------------------------------------------------------------ */
/* One-time payments (PayPal Orders): a single charge, never repeated  */
/* ------------------------------------------------------------------ */

export type PaypalCapture = {
  id: string;
  status?: 'COMPLETED' | 'PENDING' | 'DECLINED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'FAILED' | (string & {});
  amount?: { currency_code?: string; value?: string };
  seller_receivable_breakdown?: { paypal_fee?: { value?: string } };
  create_time?: string;
};

export type PaypalOrder = {
  id: string;
  status?: 'CREATED' | 'APPROVED' | 'COMPLETED' | 'VOIDED' | 'PAYER_ACTION_REQUIRED' | (string & {});
  purchase_units?: { custom_id?: string; amount?: { currency_code?: string; value?: string }; payments?: { captures?: PaypalCapture[] } }[];
};

export const isPaypalOrderId = (id: string) => /^[A-Z0-9]{10,40}$/.test(id);

/** Creates a one-time order for exactly `centavos` PHP. The price is set here, on the server, never by the browser. */
export async function createPaypalOrder(input: { centavos: number; customId: string; description: string }): Promise<PaypalOrder> {
  const order = await request<PaypalOrder>('/v2/checkout/orders', {
    method: 'POST',
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{ custom_id: input.customId, description: input.description.slice(0, 120), amount: { currency_code: 'PHP', value: (input.centavos / 100).toFixed(2) } }],
    }),
  });
  if (!order?.id) throw new PaypalError('PayPal returned no order.', 502);
  return order;
}

export async function getPaypalOrder(id: string): Promise<PaypalOrder> {
  const order = await request<PaypalOrder>(`/v2/checkout/orders/${encodeURIComponent(id)}`, { method: 'GET' });
  if (!order?.id) throw new PaypalError('PayPal returned no order.', 502);
  return order;
}

/** Takes the money for an order the buyer approved. Capturing an order that is already captured returns it as it stands. */
export async function capturePaypalOrder(id: string): Promise<PaypalOrder> {
  try {
    const order = await request<PaypalOrder>(`/v2/checkout/orders/${encodeURIComponent(id)}/capture`, { method: 'POST', body: '{}' });
    if (!order?.id) throw new PaypalError('PayPal returned no order.', 502);
    return order;
  } catch (error) {
    // 422 = already captured (a retry, or the webhook got there first) or not approved yet: PayPal's record decides.
    if (error instanceof PaypalError && error.status === 422) return getPaypalOrder(id);
    throw error;
  }
}

/** Stops future charges. Cancelling an already-cancelled subscription is treated as success. */
export async function cancelPaypalSubscription(id: string, reason: string) {
  try {
    await request(`/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason: reason.slice(0, 120) }) });
  } catch (error) {
    if (error instanceof PaypalError && error.status === 422) {
      const current = await getPaypalSubscription(id);
      if (current.status === 'CANCELLED' || current.status === 'EXPIRED') return;
    }
    throw error;
  }
}

/**
 * Asks PayPal whether a webhook delivery is genuine (signature, certificate and our webhook id).
 * The event is embedded byte-for-byte: re-serialising it can change the bytes PayPal signed and fail verification.
 */
export async function verifyPaypalWebhook(rawBody: string, headers: Headers): Promise<boolean> {
  const config = getPaypalConfig();
  if (!config) return false;
  const fields = {
    auth_algo: headers.get('paypal-auth-algo'),
    cert_url: headers.get('paypal-cert-url'),
    transmission_id: headers.get('paypal-transmission-id'),
    transmission_sig: headers.get('paypal-transmission-sig'),
    transmission_time: headers.get('paypal-transmission-time'),
    webhook_id: config.webhookId,
  };
  if (Object.values(fields).some((value) => !value)) return false;
  const head = Object.entries(fields)
    .map(([name, value]) => `${JSON.stringify(name)}:${JSON.stringify(value)}`)
    .join(',');
  const result = await request<{ verification_status?: string }>('/v1/notifications/verify-webhook-signature', { method: 'POST', body: `{${head},"webhook_event":${rawBody}}` });
  return result?.verification_status === 'SUCCESS';
}
