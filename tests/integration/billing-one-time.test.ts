import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { approvePaypalOrder, authMock, call, count, createProfile, createUser, env, installFetchMock, one, outbound, PAYPAL, paypalWebhook, setSubscription, setupTestPlatform, teardownTestPlatform } from './harness';

vi.mock('@/server/auth', () => authMock());

import { POST as captureRoute } from '@/app/api/billing/paypal/capture/route';
import { POST as orderRoute } from '@/app/api/billing/paypal/order/route';
import { POST as webhook } from '@/app/api/webhooks/paypal/route';
import { runSubscriptionMaintenance } from '@/server/billing';
import { getEntitlements } from '@/server/entitlements';

const DAY = 86_400_000;
let userCounter = 0;

async function buyer() {
  const user = `once${++userCounter}`;
  await createUser(user);
  await createProfile(user);
  return user;
}
const startOrder = (user: string | null, interval: unknown = 'monthly') => call(orderRoute, { as: user, body: { interval } });
const capture = (user: string | null, orderId: string) => call(captureRoute, { as: user, body: { orderId } });
/** Create an order, approve it as the buyer, and let the server take the money. */
async function pay(user: string, interval: 'monthly' | 'annual' = 'monthly') {
  const orderId = String((await startOrder(user, interval)).data.orderId);
  approvePaypalOrder(orderId);
  const response = await capture(user, orderId);
  return { orderId, response, captureId: outbound.paypalOrders.get(orderId)!.purchase_units![0]!.payments!.captures![0]!.id };
}
const subscription = (user: string) =>
  one<{ status: string; interval: string; price_amount: number; current_period_start: number; current_period_end: number; cancel_at_period_end: number; provider_subscription_id: string | null }>('SELECT * FROM subscriptions WHERE user_id = ?', user);
const payment = (orderId: string) => one<{ status: string; amount: number; fee: number; net_amount: number; provider_payment_id: string | null; period_start: number | null; period_end: number | null }>('SELECT * FROM payments WHERE checkout_session_id = ?', orderId);
const plan = async (user: string) => (await getEntitlements(user)).plan;
const refundEvent = (id: string, captureId: string, value: string) =>
  paypalWebhook({ id, type: 'PAYMENT.CAPTURE.REFUNDED', resource: { id: `REFUND-${id}`, amount: { value, currency_code: 'PHP' }, links: [{ rel: 'up', href: `${PAYPAL.api}/v2/payments/captures/${captureId}` }] } });

beforeAll(async () => {
  await setupTestPlatform();
  installFetchMock();
});
afterAll(teardownTestPlatform);
beforeEach(() => {
  outbound.emails.length = 0;
  outbound.paypalCaptures = 0;
  outbound.paypalDown = false;
});

describe('one-time payment: starting an order', () => {
  it('creates the order on the server at the plan price and grants nothing yet', async () => {
    const user = await buyer();
    const response = await startOrder(user, 'annual');
    expect(response.status).toBe(200);
    const orderId = String(response.data.orderId);
    expect(outbound.paypalOrders.get(orderId)?.purchase_units?.[0]?.amount).toEqual({ currency_code: 'PHP', value: '3990.00' });
    expect(await payment(orderId)).toMatchObject({ status: 'pending', amount: 399_000, provider_payment_id: null });
    expect(await plan(user)).toBe('free');
    expect(await subscription(user)).toBeNull();
  });

  it('refuses guests, unknown periods and a PayPal outage without recording anything', async () => {
    const user = await buyer();
    expect((await startOrder(null)).status).toBe(401);
    expect((await startOrder(user, 'weekly')).status).toBe(422);
    outbound.paypalDown = true;
    expect((await startOrder(user)).status).toBe(502);
    expect(await count('SELECT COUNT(*) AS n FROM payments WHERE user_id = ?', user)).toBe(0);
  });

  it('does not sell a one-time period to a member who is already on automatic renewal', async () => {
    const user = await buyer();
    await setSubscription(user, { endsInDays: 20 });
    await env.DB.prepare("UPDATE subscriptions SET provider_subscription_id = 'I-AUTORENEWS77' WHERE user_id = ?").bind(user).run();
    expect((await startOrder(user)).status).toBe(409);
  });
});

describe('one-time payment: taking the money', () => {
  it('grants nothing until the buyer has approved in PayPal', async () => {
    const user = await buyer();
    const orderId = String((await startOrder(user)).data.orderId);
    const response = await capture(user, orderId);
    expect(response.status).toBe(200);
    expect(response.data.status).toBe('pending');
    expect(outbound.paypalCaptures).toBe(0);
    expect(await plan(user)).toBe('free');
  });

  it('activates Premium for exactly one period, with no PayPal subscription behind it', async () => {
    const user = await buyer();
    const before = Date.now();
    const { orderId, response, captureId } = await pay(user);
    expect(response.data.status).toBe('active');

    const row = await subscription(user);
    expect(row).toMatchObject({ status: 'active', interval: 'monthly', price_amount: 39_900, provider_subscription_id: null, cancel_at_period_end: 0 });
    const days = (row!.current_period_end - before) / DAY;
    expect(days).toBeGreaterThan(27.9);
    expect(days).toBeLessThan(31.1);
    expect(await payment(orderId)).toMatchObject({ status: 'paid', amount: 39_900, fee: 1796, net_amount: 38_104, provider_payment_id: captureId, period_end: row!.current_period_end });
    expect(outbound.emails.map((e) => e.subject)).toEqual(['Your Tibay PH Premium is active']);
    expect(await plan(user)).toBe('premium');
  });

  it('applies a payment exactly once across repeat calls and the webhook', async () => {
    const user = await buyer();
    const { orderId, captureId } = await pay(user);
    const end = (await subscription(user))!.current_period_end;

    expect((await capture(user, orderId)).data.status).toBe('active');
    const event = { id: 'WH-once-dup', type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: captureId, supplementary_data: { related_ids: { order_id: orderId } } } };
    expect((await webhook(paypalWebhook(event))).status).toBe(200);
    expect((await webhook(paypalWebhook(event))).status).toBe(200);

    expect(outbound.paypalCaptures).toBe(1);
    expect((await subscription(user))!.current_period_end).toBe(end);
    expect(await count("SELECT COUNT(*) AS n FROM payments WHERE user_id = ? AND status = 'paid'", user)).toBe(1);
    expect(outbound.emails).toHaveLength(1);
  });

  it('finishes from the webhook when the browser never came back', async () => {
    const user = await buyer();
    const orderId = String((await startOrder(user)).data.orderId);
    // The money was taken at PayPal, but our own response to it was lost.
    const order = approvePaypalOrder(orderId);
    order.status = 'COMPLETED';
    order.purchase_units![0]!.payments = { captures: [{ id: 'CAPTURELOST0001', status: 'COMPLETED', amount: { currency_code: 'PHP', value: '399.00' } }] };
    expect(await plan(user)).toBe('free');

    expect((await webhook(paypalWebhook({ id: 'WH-once-lost', type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAPTURELOST0001', supplementary_data: { related_ids: { order_id: orderId } } } }))).status).toBe(200);
    expect(await plan(user)).toBe('premium');
    expect(await payment(orderId)).toMatchObject({ status: 'paid', provider_payment_id: 'CAPTURELOST0001' });
  });

  it('does not let one member finish or claim another member’s order', async () => {
    const owner = await buyer();
    const thief = await buyer();
    const orderId = String((await startOrder(owner)).data.orderId);
    approvePaypalOrder(orderId);
    expect((await capture(thief, orderId)).status).toBe(404);
    expect((await capture(null, orderId)).status).toBe(401);
    expect((await capture(thief, 'ORDERDOESNOTEXIST')).status).toBe(404);
    expect((await capture(thief, "x'; DROP TABLE payments;--")).status).toBe(422);
    expect(outbound.paypalCaptures).toBe(0);
    expect(await plan(thief)).toBe('free');
    expect(await plan(owner)).toBe('free');
  });

  it('refuses a payment that is lower than the price, or in another currency', async () => {
    const cheap = await buyer();
    const cheapOrder = String((await startOrder(cheap)).data.orderId);
    approvePaypalOrder(cheapOrder).purchase_units![0]!.amount = { currency_code: 'PHP', value: '1.00' };
    expect((await capture(cheap, cheapOrder)).status).toBe(409);
    expect(await plan(cheap)).toBe('free');

    const foreign = await buyer();
    const foreignOrder = String((await startOrder(foreign)).data.orderId);
    approvePaypalOrder(foreignOrder).purchase_units![0]!.amount = { currency_code: 'USD', value: '399.00' };
    expect((await capture(foreign, foreignOrder)).status).toBe(409);
    expect(await plan(foreign)).toBe('free');
  });

  it('ignores capture events for orders this site did not create', async () => {
    const response = await webhook(paypalWebhook({ id: 'WH-once-foreign', type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAPTUREOTHER001', supplementary_data: { related_ids: { order_id: 'ORDERFROMELSEWHERE' } } } }));
    expect(response.status).toBe(200);
  });
});

describe('one-time payment: renewing is always the member’s choice', () => {
  it('adds the new time after the Premium the member still has', async () => {
    const user = await buyer();
    await setSubscription(user, { endsInDays: 10 });
    const oldEnd = (await subscription(user))!.current_period_end;

    const { orderId } = await pay(user, 'annual');
    const row = await subscription(user);
    const added = (row!.current_period_end - oldEnd) / DAY;
    expect(added).toBeGreaterThan(364.9);
    expect(added).toBeLessThan(366.1);
    expect(await payment(orderId)).toMatchObject({ period_start: oldEnd, period_end: row!.current_period_end });
    expect(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'subscription.extended' AND actor_id = ?", user)).toBe(1);
  });

  it('never charges again: the period ends, a reminder is sent first, and the account returns to Free', async () => {
    const user = await buyer();
    await pay(user);
    outbound.emails.length = 0;

    await env.DB.prepare('UPDATE subscriptions SET current_period_end = ? WHERE user_id = ?').bind(Date.now() + 3 * DAY, user).run();
    await runSubscriptionMaintenance();
    await runSubscriptionMaintenance();
    expect(outbound.emails.filter((e) => e.to[0] === `${user}@tibay.test` && e.subject === 'Your Tibay PH Premium ends soon')).toHaveLength(1);

    await env.DB.prepare('UPDATE subscriptions SET current_period_end = ? WHERE user_id = ?').bind(Date.now() - DAY, user).run();
    await runSubscriptionMaintenance();
    expect((await subscription(user))?.status).toBe('expired');
    expect(await plan(user)).toBe('free');
    expect(outbound.paypalCaptures).toBe(1); // only the payment the member made themselves
  });

  it('lets a lapsed member pay again, starting a fresh period from today', async () => {
    const user = await buyer();
    await setSubscription(user, { status: 'expired', endsInDays: -40 });
    const before = Date.now();
    await pay(user);
    const row = await subscription(user);
    expect(row?.status).toBe('active');
    expect(row!.current_period_start).toBeGreaterThanOrEqual(before);
    expect((row!.current_period_end - before) / DAY).toBeGreaterThan(27.9);
    expect(await plan(user)).toBe('premium');
  });
});

describe('one-time payment: refunds', () => {
  it('removes Premium on a full refund and counts it once', async () => {
    const user = await buyer();
    const { orderId, captureId } = await pay(user);
    await webhook(refundEvent('WH-once-refund', captureId, '399.00'));
    await webhook(refundEvent('WH-once-refund', captureId, '399.00')); // redelivery
    expect(await one('SELECT status, refunded_amount FROM payments WHERE checkout_session_id = ?', orderId)).toEqual({ status: 'refunded', refunded_amount: 39_900 });
    expect((await subscription(user))?.status).toBe('revoked');
    expect(await plan(user)).toBe('free');
  });

  it('keeps Premium on a partial refund', async () => {
    const user = await buyer();
    const { captureId } = await pay(user);
    await webhook(refundEvent('WH-once-partial', captureId, '100.00'));
    expect(await plan(user)).toBe('premium');
  });

  it('takes back only the refunded time when the payment was made early', async () => {
    const user = await buyer();
    await setSubscription(user, { endsInDays: 10 });
    const oldEnd = (await subscription(user))!.current_period_end;
    const { captureId } = await pay(user);
    expect((await subscription(user))!.current_period_end).toBeGreaterThan(oldEnd);

    await webhook(refundEvent('WH-once-early-refund', captureId, '399.00'));
    expect(await subscription(user)).toMatchObject({ status: 'active', current_period_end: oldEnd });
    expect(await plan(user)).toBe('premium');
  });
});
