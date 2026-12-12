import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authMock, call, count, createProfile, createUser, env, installFetchMock, one, outbound, PAYPAL, paypalSubscription, paypalWebhook, setSubscription, setupTestPlatform, teardownTestPlatform } from './harness';

vi.mock('@/server/auth', () => authMock());

import { POST as adminAction } from '@/app/api/admin/actions/[action]/route';
import { POST as cancelRoute } from '@/app/api/billing/cancel/route';
import { POST as activateRoute } from '@/app/api/billing/paypal/activate/route';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as webhook } from '@/app/api/webhooks/paypal/route';
import { recordPaypalRefund, runSubscriptionMaintenance, stopPaypalBilling } from '@/server/billing';
import { getEntitlements } from '@/server/entitlements';
import type { PaypalSubscription } from '@/server/paypal';

const DAY = 86_400_000;
const GRACE_DAYS = 3;
const project = { title: 'Project', description: '', location: '', year: null };
let userCounter = 0;
let saleCounter = 0;

/** Fresh Free user for each scenario. */
async function buyer() {
  const user = `buyer${++userCounter}`;
  await createUser(user);
  await createProfile(user);
  return user;
}
const activate = (user: string | null, subscriptionId: string) => call(activateRoute, { as: user, body: { subscriptionId } });
/** The charge PayPal reports for a subscription (`PAYMENT.SALE.COMPLETED` resource). */
const sale = (sub: PaypalSubscription, patch: Record<string, unknown> = {}) => ({
  id: `SALE${++saleCounter}`,
  state: 'completed',
  billing_agreement_id: sub.id,
  amount: { total: sub.plan_id === PAYPAL.annual ? '3990.00' : '399.00', currency: 'PHP' },
  transaction_fee: { value: '17.96', currency: 'PHP' },
  create_time: new Date().toISOString(),
  ...patch,
});
const saleEvent = (id: string, resource: unknown) => paypalWebhook({ id, type: 'PAYMENT.SALE.COMPLETED', resource });
const subscriptionEvent = (id: string, type: string, sub: PaypalSubscription) => paypalWebhook({ id, type: `BILLING.SUBSCRIPTION.${type}`, resource: { id: sub.id } });
const subscription = (user: string) =>
  one<{ status: string; interval: string; price_amount: number; current_period_start: number; current_period_end: number; cancel_at_period_end: number; provider_subscription_id: string | null }>('SELECT * FROM subscriptions WHERE user_id = ?', user);
const plan = async (user: string) => (await getEntitlements(user)).plan;
const paidCount = (user: string) => count("SELECT COUNT(*) AS n FROM payments WHERE user_id = ? AND status = 'paid'", user);

beforeAll(async () => {
  await setupTestPlatform();
  installFetchMock();
  await createUser('billing-admin', { role: 'admin', twoFactor: true });
});
afterAll(teardownTestPlatform);
beforeEach(() => {
  outbound.emails.length = 0;
  outbound.paypalCancelled.length = 0;
  outbound.paypalDown = false;
});

describe('approval in the browser alone never activates Premium', () => {
  it('keeps the user on Free while PayPal shows no payment', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user, { paid: false });
    const response = await activate(user, sub.id);
    expect(response.status).toBe(200);
    expect(response.data.status).toBe('pending');
    expect(await plan(user)).toBe('free');
    expect(await subscription(user)).toBeNull();
    expect((await call(createProject, { as: user, body: project })).status).toBe(200);
  });

  it('grants nothing for made-up, malformed or unauthenticated activations', async () => {
    const user = await buyer();
    expect((await activate(user, 'I-DOESNOTEXIST1')).status).toBe(502); // PayPal does not know it
    expect((await activate(user, "1'; DROP TABLE subscriptions;--")).status).toBe(422);
    expect((await activate(null, paypalSubscription(user).id)).status).toBe(401);
    expect(await plan(user)).toBe('free');
  });

  it('does not let one user claim another user’s PayPal subscription', async () => {
    const victim = await buyer();
    const thief = await buyer();
    const sub = paypalSubscription(victim);
    expect((await activate(thief, sub.id)).status).toBe(409);
    expect(await plan(thief)).toBe('free');
    expect((await one<{ metadata: string }>("SELECT metadata FROM audit_logs WHERE action = 'payment.rejected' AND target_id = ?", sub.id))?.metadata).toContain('user_mismatch');
  });

  it('activates through the browser call when the webhook is delayed, after asking PayPal', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const response = await activate(user, sub.id);
    expect(response.data.status).toBe('active');
    expect(await plan(user)).toBe('premium');
    expect((await subscription(user))?.provider_subscription_id).toBe(sub.id);
  });

  it('fails cleanly when PayPal is unavailable', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    outbound.paypalDown = true;
    expect((await activate(user, sub.id)).status).toBe(502);
    expect(await plan(user)).toBe('free');
  });
});

describe('webhook authenticity', () => {
  it('rejects forged, unsigned and tampered deliveries', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const event = { id: 'WH-forged', type: 'PAYMENT.SALE.COMPLETED', resource: sale(sub) };

    expect((await webhook(paypalWebhook(event, { signed: false }))).status).toBe(401);
    expect((await webhook(paypalWebhook(event, { headers: false }))).status).toBe(401);
    expect((await webhook(paypalWebhook(event, { tamper: true }))).status).toBe(401);

    expect(await plan(user)).toBe('free');
    expect(await paidCount(user)).toBe(0);
    // A delivery with no signature headers at all is refused before any database write, so only two are audited.
    expect(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'webhook.signature_invalid'")).toBe(2);
  });

  it('asks for a retry instead of dropping the event when PayPal cannot verify it', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    outbound.paypalDown = true;
    expect((await webhook(saleEvent('WH-outage', sale(sub)))).status).toBe(503);
    outbound.paypalDown = false;
    expect((await webhook(saleEvent('WH-outage', sale(sub)))).status).toBe(200);
    expect(await plan(user)).toBe('premium');
  });

  it('ignores a genuine event when PayPal’s API does not confirm a payment', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user, { paid: false });
    expect((await webhook(subscriptionEvent('WH-activated-unpaid', 'ACTIVATED', sub))).status).toBe(200);
    // A sale notification PayPal's own subscription record does not back up is retried, never applied.
    expect((await webhook(saleEvent('WH-sale-unbacked', sale(sub)))).status).toBe(500);
    expect(await plan(user)).toBe('free');
    expect(await paidCount(user)).toBe(0);
  });
});

describe('successful payment', () => {
  it('activates Premium, records fee and net, audits and emails the customer', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const charge = sale(sub);
    const before = Date.now();
    expect((await webhook(saleEvent('WH-ok-1', charge))).status).toBe(200);

    const row = await subscription(user);
    expect(row).toMatchObject({ status: 'active', interval: 'monthly', price_amount: 39_900, provider_subscription_id: sub.id, cancel_at_period_end: 0 });
    const days = (row!.current_period_end - before) / DAY;
    expect(days).toBeGreaterThan(29.9 + GRACE_DAYS);
    expect(days).toBeLessThan(30.1 + GRACE_DAYS);

    expect(await one('SELECT status, amount, fee, net_amount, payment_method, period_end FROM payments WHERE provider_payment_id = ?', charge.id)).toEqual({ status: 'paid', amount: 39_900, fee: 1796, net_amount: 38_104, payment_method: 'paypal', period_end: row!.current_period_end });
    expect(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'payment.paid' AND actor_id = ?", user)).toBe(1);
    expect(outbound.emails.map((e) => e.subject)).toEqual(['Your Tibay PH Premium is active']);
    expect(await plan(user)).toBe('premium');
  });

  it('gives an annual plan about a year', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user, { interval: 'annual' });
    await webhook(saleEvent('WH-ok-annual', sale(sub)));
    const row = await subscription(user);
    const days = (row!.current_period_end - Date.now()) / DAY;
    expect(days).toBeGreaterThan(364 + GRACE_DAYS);
    expect(days).toBeLessThan(366 + GRACE_DAYS);
    expect(row).toMatchObject({ interval: 'annual', price_amount: 399_000 });
  });
});

describe('duplicate and replayed payments', () => {
  it('applies a payment exactly once across webhook retries, replays and the browser race', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const charge = sale(sub);

    // Same event delivered three times concurrently, plus the browser activating at the same moment.
    const results = await Promise.all([webhook(saleEvent('WH-dup', charge)), webhook(saleEvent('WH-dup', charge)), webhook(saleEvent('WH-dup', charge)), activate(user, sub.id)]);
    expect(results.slice(0, 3).every((r) => (r as Response).status === 200)).toBe(true);
    const first = await subscription(user);

    // A later re-delivery under the same id, and a replay of the same sale under a NEW event id.
    await webhook(saleEvent('WH-dup', charge));
    await webhook(saleEvent('WH-dup-other-id', charge));
    await activate(user, sub.id);

    const after = await subscription(user);
    expect(after!.current_period_end).toBe(first!.current_period_end); // not extended twice
    expect(await paidCount(user)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'payment.paid' AND actor_id = ?", user)).toBe(1);
    expect(outbound.emails).toHaveLength(1);
  });
});

describe('payment integrity checks', () => {
  it('ignores subscriptions to plans that are not Tibay PH’s', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user, { plan_id: 'P-SOMEOTHERPRODUCT' });
    expect((await webhook(saleEvent('WH-foreign-plan', sale(sub)))).status).toBe(200);
    expect((await activate(user, sub.id)).status).toBe(409);
    expect(await plan(user)).toBe('free');
    expect(await paidCount(user)).toBe(0);
  });

  it('rejects a payment in another currency', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    sub.billing_info!.last_payment!.amount!.currency_code = 'USD';
    await webhook(saleEvent('WH-usd', sale(sub, { amount: { total: '399.00', currency: 'USD' } })));
    expect(await plan(user)).toBe('free');
    expect((await one<{ metadata: string }>("SELECT metadata FROM audit_logs WHERE action = 'payment.rejected' AND target_id = ?", sub.id))?.metadata).toContain('currency_mismatch');
  });

  it('ignores subscriptions created for accounts that do not exist', async () => {
    const sub = paypalSubscription('ghost-user');
    expect((await webhook(saleEvent('WH-ghost', sale(sub)))).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM subscriptions WHERE user_id = 'ghost-user'")).toBe(0);
  });
});

describe('renewal, cancellation, expiry and downgrade', () => {
  it('extends the period on each renewal charge and records every payment', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await webhook(saleEvent('WH-renew-1', sale(sub)));
    const before = await subscription(user);

    // A month later PayPal charges again and moves its next billing date forward.
    sub.billing_info!.next_billing_time = new Date(Date.now() + 60 * DAY).toISOString();
    await webhook(saleEvent('WH-renew-2', sale(sub)));

    const after = await subscription(user);
    const added = (after!.current_period_end - before!.current_period_end) / DAY;
    expect(added).toBeGreaterThan(29.9);
    expect(added).toBeLessThan(30.1);
    expect(after!.current_period_start).toBe(before!.current_period_start);
    expect(await paidCount(user)).toBe(2);
    expect(outbound.emails.filter((e) => e.subject === 'Your Tibay PH Premium is active')).toHaveLength(1); // welcome email only once
  });

  it('adds no time when a renewal charge fails, and records the failure', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await webhook(saleEvent('WH-before-failure', sale(sub)));
    const before = await subscription(user);

    sub.billing_info!.failed_payments_count = 1;
    sub.billing_info!.last_failed_payment = { amount: { currency_code: 'PHP', value: '399.00' }, time: new Date().toISOString(), reason_code: 'PAYMENT_DENIED' };
    expect((await webhook(subscriptionEvent('WH-failed', 'PAYMENT.FAILED', sub))).status).toBe(200);

    expect((await subscription(user))!.current_period_end).toBe(before!.current_period_end);
    expect(await one("SELECT status, amount, failure_reason FROM payments WHERE user_id = ? AND status = 'failed'", user)).toEqual({ status: 'failed', amount: 39_900, failure_reason: 'PAYMENT_DENIED' });
  });

  it('restores Premium when PayPal’s retry succeeds after the account lapsed', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await webhook(saleEvent('WH-lapse-1', sale(sub)));
    await env.DB.prepare("UPDATE subscriptions SET status = 'expired', current_period_end = ? WHERE user_id = ?").bind(Date.now() - 5 * DAY, user).run();
    expect(await plan(user)).toBe('free');

    await webhook(saleEvent('WH-lapse-2', sale(sub)));
    const row = await subscription(user);
    expect(row!.status).toBe('active');
    expect(row!.current_period_start).toBeGreaterThan(Date.now() - 60_000); // fresh period, no back-dated time
    expect(await plan(user)).toBe('premium');
  });

  it('cancels at PayPal from the site and keeps Premium until the paid period ends', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await webhook(saleEvent('WH-to-cancel', sale(sub)));

    // If PayPal cannot be reached the member is told, and nothing is marked as cancelled.
    outbound.paypalDown = true;
    expect((await call(cancelRoute, { as: user, body: { cancel: true } })).status).toBe(502);
    expect((await subscription(user))?.provider_subscription_id).toBe(sub.id);
    outbound.paypalDown = false;

    expect((await call(cancelRoute, { as: user, body: { cancel: true } })).status).toBe(200);
    expect(outbound.paypalCancelled).toEqual([sub.id]);
    expect(await subscription(user)).toMatchObject({ status: 'active', cancel_at_period_end: 1, provider_subscription_id: null });
    expect(await plan(user)).toBe('premium');

    // PayPal's own CANCELLED notification afterwards changes nothing.
    expect((await webhook(subscriptionEvent('WH-cancel-echo', 'CANCELLED', sub))).status).toBe(200);
    expect(await plan(user)).toBe('premium');
  });

  it('follows a cancellation made in the member’s PayPal account', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await webhook(saleEvent('WH-paypal-side', sale(sub)));
    sub.status = 'CANCELLED';
    await webhook(subscriptionEvent('WH-paypal-side-cancel', 'CANCELLED', sub));
    expect(await subscription(user)).toMatchObject({ status: 'active', cancel_at_period_end: 1, provider_subscription_id: null });
    expect(await plan(user)).toBe('premium');
  });

  it('downgrades automatically at period end, emails the owner and keeps their content', async () => {
    await createUser('lapser');
    await createProfile('lapser');
    await setSubscription('lapser', { endsInDays: 30 });
    for (let i = 0; i < 5; i++) expect((await call(createProject, { as: 'lapser', body: project })).status).toBe(200);

    await setSubscription('lapser', { status: 'active', endsInDays: -1 });
    const result = await runSubscriptionMaintenance();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect((await subscription('lapser'))?.status).toBe('expired');
    expect(outbound.emails.some((e) => e.to[0] === 'lapser@tibay.test' && e.subject === 'Your Tibay PH Premium has ended')).toBe(true);
    expect(await plan('lapser')).toBe('free');
    expect(await count("SELECT COUNT(*) AS n FROM projects WHERE profile_id = 'profile-lapser'")).toBe(5);
    expect((await call(createProject, { as: 'lapser', body: project })).status).toBe(402);
  });

  it('reminds only members whose period will not renew by itself, once', async () => {
    await createUser('soon'); // complimentary period, no PayPal subscription behind it
    await createUser('quitter');
    await createUser('auto');
    await setSubscription('soon', { endsInDays: 3 });
    await setSubscription('quitter', { endsInDays: 3 });
    await setSubscription('auto', { endsInDays: 3 });
    await env.DB.prepare("UPDATE subscriptions SET provider_subscription_id = 'I-AUTORENEWS01' WHERE user_id = 'auto'").run();
    expect((await call(cancelRoute, { as: 'quitter', body: { cancel: true } })).status).toBe(200);
    expect(outbound.paypalCancelled).toEqual([]); // nothing at PayPal to cancel for a complimentary period

    await runSubscriptionMaintenance();
    await runSubscriptionMaintenance();
    const reminders = outbound.emails.filter((e) => e.subject === 'Your Tibay PH Premium ends soon');
    expect(reminders.filter((e) => e.to[0] === 'soon@tibay.test')).toHaveLength(1);
    expect(reminders.filter((e) => e.to[0] === 'quitter@tibay.test')).toHaveLength(0);
    expect(reminders.filter((e) => e.to[0] === 'auto@tibay.test')).toHaveLength(0);
    expect(await plan('quitter')).toBe('premium');
    expect((await subscription('quitter'))?.cancel_at_period_end).toBe(1);
  });

  it('refuses to cancel when there is nothing active', async () => {
    await createUser('nobody-sub');
    expect((await call(cancelRoute, { as: 'nobody-sub', body: { cancel: true } })).status).toBe(409);
  });
});

describe('refunds', () => {
  it('revokes Premium on a full refund, stops future charges and records the amount once', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const charge = sale(sub);
    await webhook(saleEvent('WH-to-refund', charge));
    expect(await plan(user)).toBe('premium');

    const refund = { id: 'REFUND1', sale_id: charge.id, amount: { total: '399.00', currency: 'PHP' } };
    await webhook(paypalWebhook({ id: 'WH-refund', type: 'PAYMENT.SALE.REFUNDED', resource: refund }));
    await webhook(paypalWebhook({ id: 'WH-refund', type: 'PAYMENT.SALE.REFUNDED', resource: refund })); // redelivery

    expect(await one('SELECT status, refunded_amount FROM payments WHERE provider_payment_id = ?', charge.id)).toEqual({ status: 'refunded', refunded_amount: 39_900 });
    expect(await subscription(user)).toMatchObject({ status: 'revoked', provider_subscription_id: null });
    expect(outbound.paypalCancelled).toEqual([sub.id]);
    expect(await plan(user)).toBe('free');
    expect(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'payment.refunded' AND actor_id = ?", user)).toBe(1);

    // PayPal's cancellation notice that follows must not bring Premium back.
    await webhook(subscriptionEvent('WH-refund-cancel-echo', 'CANCELLED', sub));
    expect(await plan(user)).toBe('free');
  });

  it('keeps Premium on a partial refund', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const charge = sale(sub);
    await webhook(saleEvent('WH-partial', charge));
    await webhook(paypalWebhook({ id: 'WH-partial-refund', type: 'PAYMENT.SALE.REFUNDED', resource: { id: 'REFUND2', sale_id: charge.id, amount: { total: '-100.00', currency: 'PHP' } } }));
    expect(await one('SELECT status, refunded_amount FROM payments WHERE provider_payment_id = ?', charge.id)).toEqual({ status: 'paid', refunded_amount: 10_000 });
    expect(await plan(user)).toBe('premium');
    expect(outbound.paypalCancelled).toEqual([]);
  });
});

describe('Tibay PH ending Premium also ends the PayPal charges', () => {
  const admin = (action: string, body: unknown) => call(adminAction, { as: 'billing-admin', body, params: { action } });
  const rejection = async (subscriptionId: string) => (await one<{ metadata: string }>("SELECT metadata FROM audit_logs WHERE action = 'payment.rejected' AND target_id = ?", subscriptionId))?.metadata;
  const lapse = (user: string) => env.DB.prepare('UPDATE subscriptions SET current_period_end = ? WHERE user_id = ?').bind(Date.now() - DAY, user).run();

  it('refuses a subscription whose payment is below the plan price', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user, { amount: '1.00' });
    expect((await activate(user, sub.id)).status).toBe(409);
    await webhook(saleEvent('WH-underpaid', sale(sub, { amount: { total: '1.00', currency: 'PHP' } })));
    expect(await plan(user)).toBe('free');
    expect(await subscription(user)).toBeNull();
    expect(await rejection(sub.id)).toContain('amount_mismatch');
    expect((await one<{ last_message: string }>("SELECT last_message FROM alerts WHERE kind = 'payment_rejected'"))?.last_message).toContain(sub.id);
  });

  it('admin revoke cancels at PayPal and cannot be undone by the member or a later webhook', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    expect(await plan(user)).toBe('premium');

    expect((await admin('subscription.revoke', { userId: user })).status).toBe(200);
    expect(outbound.paypalCancelled).toEqual([sub.id]);
    expect(await subscription(user)).toMatchObject({ status: 'revoked', provider_subscription_id: null });

    await activate(user, sub.id); // the member re-posting their subscription id
    await webhook(subscriptionEvent('WH-after-revoke', 'UPDATED', sub));
    expect(await plan(user)).toBe('free');
    expect((await subscription(user))?.status).toBe('revoked');
  });

  it('changes nothing when PayPal cannot be reached for a revoke', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    outbound.paypalDown = true;
    expect((await admin('subscription.revoke', { userId: user })).status).toBe(502);
    outbound.paypalDown = false;
    expect(await plan(user)).toBe('premium');
    expect((await subscription(user))?.provider_subscription_id).toBe(sub.id);
  });

  it('banning a member stops their PayPal subscription and later charges are refused', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    expect((await admin('user.ban', { userId: user, reason: 'fraud' })).status).toBe(200);
    expect(outbound.paypalCancelled).toEqual([sub.id]);
    expect((await subscription(user))?.provider_subscription_id).toBeNull();

    const again = paypalSubscription(user); // a subscription somehow created for the banned account
    await webhook(saleEvent('WH-banned', sale(again)));
    expect(await rejection(again.id)).toContain('banned_user');
  });

  it('stops billing before an account is deleted, and alerts if a deleted account is still charged', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    expect(await stopPaypalBilling(user, 'Tibay PH account deleted')).toBe(sub.id);
    expect(outbound.paypalCancelled).toEqual([sub.id]);
    expect((await subscription(user))?.provider_subscription_id).toBeNull();
    expect(await stopPaypalBilling(user, 'Tibay PH account deleted')).toBeNull(); // nothing left to cancel

    const orphan = paypalSubscription('deleted-account');
    await webhook(saleEvent('WH-orphan', sale(orphan)));
    expect(await rejection(orphan.id)).toContain('unknown_user');
    expect((await one<{ last_message: string }>("SELECT last_message FROM alerts WHERE kind = 'payment_rejected'"))?.last_message).toContain(orphan.id);
  });

  it('leaves the PayPal link in place when the cancellation fails, so deletion can be refused', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    outbound.paypalDown = true;
    await expect(stopPaypalBilling(user, 'Tibay PH account deleted')).rejects.toThrow();
    outbound.paypalDown = false;
    expect((await subscription(user))?.provider_subscription_id).toBe(sub.id);
  });

  it('keeps the first subscription and cancels a second one paid for the same account', async () => {
    const user = await buyer();
    const first = paypalSubscription(user);
    await activate(user, first.id);
    const second = paypalSubscription(user);
    expect((await activate(user, second.id)).status).toBe(409);
    expect(outbound.paypalCancelled).toEqual([second.id]);
    expect((await subscription(user))?.provider_subscription_id).toBe(first.id);
    expect(await plan(user)).toBe('premium');
  });

  it('does not downgrade a paying member when the renewal webhook never arrived', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    await lapse(user); // our record says the period ended yesterday; PayPal's shows the renewal was paid
    outbound.emails.length = 0;
    await runSubscriptionMaintenance();
    expect((await subscription(user))?.status).toBe('active');
    expect(await plan(user)).toBe('premium');
    expect(outbound.emails.some((e) => e.to[0] === `${user}@tibay.test`)).toBe(false);
  });

  it('does not announce an ending it could not confirm with PayPal', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    await activate(user, sub.id);
    await lapse(user);
    outbound.emails.length = 0;
    outbound.paypalDown = true;
    await runSubscriptionMaintenance();
    outbound.paypalDown = false;
    expect((await subscription(user))?.status).toBe('active');
    expect(outbound.emails.some((e) => e.to[0] === `${user}@tibay.test`)).toBe(false);
  });

  it('counts one partial refund once however many times it is delivered', async () => {
    const user = await buyer();
    const sub = paypalSubscription(user);
    const charge = sale(sub);
    await webhook(saleEvent('WH-twice-refunded', charge));
    const refund = { id: 'REFUND-TWICE', sale_id: charge.id, amount: { total: '200.00', currency: 'PHP' } };
    await Promise.all([recordPaypalRefund(refund), recordPaypalRefund(refund)]);
    await recordPaypalRefund(refund);
    expect(await one('SELECT status, refunded_amount FROM payments WHERE provider_payment_id = ?', charge.id)).toEqual({ status: 'paid', refunded_amount: 20_000 });
    expect(await plan(user)).toBe('premium');
  });
});

describe('admin revenue metrics use real records', () => {
  it('separates recurring revenue from cash collected', async () => {
    const { getOverview, parseRange } = await import('@/server/admin/metrics');
    const overview = await getOverview(parseRange());
    const active = await env.DB.prepare("SELECT interval, price_amount FROM subscriptions WHERE status = 'active' AND current_period_end > ?").bind(Date.now()).all<{ interval: string; price_amount: number }>();
    const expectedMrr = active.results.reduce((sum, s) => sum + (s.interval === 'annual' ? Math.round(s.price_amount / 12) : s.price_amount), 0);
    const paid = await one<{ gross: number; fees: number; refunds: number }>("SELECT SUM(amount) AS gross, SUM(fee) AS fees, SUM(refunded_amount) AS refunds FROM payments WHERE status IN ('paid', 'refunded')");

    expect(overview.recurring.mrr).toBe(expectedMrr);
    expect(overview.recurring.arr).toBe(expectedMrr * 12);
    expect(overview.collections.lifetime).toBe(paid!.gross);
    expect(overview.collections.lifetimeNet).toBe(paid!.gross - paid!.fees - paid!.refunds);
    expect(overview.collections.lifetime).not.toBe(overview.recurring.mrr);
    expect(overview.subscriptions.active).toBe(active.results.length);
    expect(overview.users.premium + overview.users.free).toBe(overview.users.total);
    expect(overview.failedPayments).toBeGreaterThanOrEqual(1);
  });
});
