import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import { formatPHP } from '@/lib/money';
import type { BillingInterval } from '@/lib/plans';
import { reportProblem } from './alerts';
import { audit } from './audit';
import { getDb, getEnv, newId, schema } from './db';
import { sendEmail } from './email';
import { pageValueLines } from './stats';
import { getPlanConfig, isSubscriptionActive } from './entitlements';
import { ApiError } from './http';
import {
  PAYPAL_GRACE_MS,
  cancelPaypalSubscription,
  capturePaypalOrder,
  createPaypalOrder,
  getPaypalConfig,
  getPaypalOrder,
  getPaypalPlanPrice,
  getPaypalSubscription,
  isPaypalOrderId,
  isPaypalSubscriptionId,
  paypalCentavos,
  paypalPlanInterval,
  type PaypalOrder,
  type PaypalRefund,
  type PaypalSale,
  type PaypalSubscription,
} from './paypal';

const { payments, subscriptions, user: users } = schema;
type PaymentRow = typeof payments.$inferSelect;

const INTERVAL_LABEL: Record<BillingInterval, string> = { monthly: 'month', annual: 'year' };
const formatDate = (date: Date) => date.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });

function addInterval(from: number, interval: BillingInterval) {
  const date = new Date(from);
  if (interval === 'annual') date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  return date.getTime();
}

/** active = Premium is on; pending = PayPal has not confirmed a payment yet; ended = renewal stopped; rejected = failed an integrity check. */
export type PaypalSyncResult = 'active' | 'pending' | 'ended' | 'rejected';

/**
 * Makes our subscription row match what PayPal's API reports. Idempotent: every webhook and the browser's
 * post-approval call funnel through here, in any order and any number of times.
 *
 * `remote` must come from PayPal's API (never from a request body). Premium is granted only when PayPal shows
 * a completed payment on one of OUR plans, and only to the user id the subscription was created for.
 */
export async function syncPaypalSubscription(remote: PaypalSubscription, source: 'webhook' | 'return', expectedUserId?: string): Promise<PaypalSyncResult> {
  const config = getPaypalConfig();
  if (!config) return 'rejected';
  const db = getDb();
  const reject = async (reason: string): Promise<PaypalSyncResult> => {
    await audit({ actorType: 'system', action: 'payment.rejected', targetType: 'paypal_subscription', targetId: remote.id, metadata: { reason, source } });
    return 'rejected';
  };

  const interval = paypalPlanInterval(config, remote.plan_id);
  if (!interval) return reject('unknown_plan');
  const userId = remote.custom_id;
  if (!userId || (expectedUserId && userId !== expectedUserId)) return reject('user_mismatch');

  if (remote.status === 'CANCELLED' || remote.status === 'SUSPENDED' || remote.status === 'EXPIRED') {
    // No further charges will happen: the paid period simply runs out. Unlinking makes it an ordinary fixed period.
    const ended = await db
      .update(subscriptions)
      .set({ providerSubscriptionId: null, cancelAtPeriodEnd: true, updatedAt: new Date() })
      .where(eq(subscriptions.providerSubscriptionId, remote.id))
      .returning({ id: subscriptions.id, userId: subscriptions.userId });
    if (ended[0]) await audit({ actorId: ended[0].userId, actorType: 'system', action: 'subscription.renewal_stopped', targetType: 'subscription', targetId: ended[0].id, metadata: { status: remote.status, source } });
    return 'ended';
  }
  if (remote.status !== 'ACTIVE') return 'pending';

  const last = remote.billing_info?.last_payment;
  const amount = paypalCentavos(last?.amount?.value);
  if (!last?.amount || amount <= 0) return 'pending'; // approved, but no money has moved yet
  if (last.amount.currency_code !== 'PHP') return reject('currency_mismatch');

  const account = await db.select({ email: users.email, banned: users.banned }).from(users).where(eq(users.id, userId)).get();
  if (!account) {
    // Money is still being taken for an account that no longer exists (deleted without the subscription being cancelled).
    await reportProblem('payment_rejected', `PayPal subscription ${remote.id} is charging for an account that no longer exists. Cancel it in the PayPal dashboard and refund the customer.`);
    return reject('unknown_user');
  }
  if (account.banned) {
    await reportProblem('payment_rejected', `PayPal subscription ${remote.id} belongs to a banned account (${userId}). Cancel it in the PayPal dashboard and refund the customer.`);
    return reject('banned_user');
  }

  const now = Date.now();
  const paidAt = last.time ? Date.parse(last.time) : now;
  const nextBilling = remote.billing_info?.next_billing_time ? Date.parse(remote.billing_info.next_billing_time) : NaN;
  const periodEnd = (Number.isFinite(nextBilling) ? nextBilling : addInterval(Number.isFinite(paidAt) ? paidAt : now, interval)) + PAYPAL_GRACE_MS;
  if (periodEnd <= now) return 'pending'; // a renewal charge is overdue: nothing new has been paid for

  const previous = await db.select({ linked: subscriptions.providerSubscriptionId }).from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  if (previous?.linked !== remote.id) {
    // First time this subscription is seen for the account. The subscription is created in the buyer's browser, so
    // nothing about it is trusted until PayPal's own records agree with our plan: the amount charged must not be
    // below the plan price (renewals of an already-linked subscription are not re-checked, so a later price change
    // on the plan does not cut off existing subscribers).
    const planPrice = await getPaypalPlanPrice(remote.plan_id!);
    if (planPrice === null) await reportProblem('payment_rejected', `Could not read the price of PayPal plan ${remote.plan_id}; payments on it are being accepted without a price check.`);
    else if (amount < planPrice) {
      await reportProblem('payment_rejected', `PayPal subscription ${remote.id} paid ${formatPHP(amount)} but the plan price is ${formatPHP(planPrice)}. Premium was not granted; cancel and refund it in the PayPal dashboard.`);
      return reject('amount_mismatch');
    }
    if (previous?.linked) {
      // The account already has a subscription. If that one is still charging, the newcomer is a duplicate (a double
      // click, or someone else paying with this account's id): keep the existing link and stop the new one.
      const existing = await getPaypalSubscription(previous.linked).catch(() => null);
      if (existing?.status === 'ACTIVE') {
        const stopped = await cancelPaypalSubscription(remote.id, 'Duplicate subscription').then(
          () => true,
          () => false,
        );
        await reportProblem(
          'payment_duplicate',
          `User ${userId} already has PayPal subscription ${previous.linked}; a second one (${remote.id}) was paid for. ${stopped ? 'The second one was cancelled automatically' : 'The second one could NOT be cancelled — cancel it in the PayPal dashboard'}; refund its payment.`,
        );
        return reject('duplicate_subscription');
      }
    }
  }

  // Three single-statement steps, each atomic. Concurrent deliveries (webhook retries racing the browser) can interleave
  // freely: exactly one of them creates or links the row — and so sends the welcome email — and the end date only ever
  // moves forward, so replays and out-of-order events cannot shorten or double a period.
  const created = await db.all<{ id: string }>(sql`
    INSERT INTO subscriptions (id, user_id, interval, status, price_amount, current_period_start, current_period_end, cancel_at_period_end, provider_subscription_id, created_at, updated_at)
    VALUES (${newId()}, ${userId}, ${interval}, 'active', ${amount}, ${now}, ${periodEnd}, 0, ${remote.id}, ${now}, ${now})
    ON CONFLICT(user_id) DO NOTHING
    RETURNING id`);
  const linked = created.length
    ? created
    : await db.all<{ id: string }>(sql`UPDATE subscriptions SET provider_subscription_id = ${remote.id} WHERE user_id = ${userId} AND provider_subscription_id IS NOT ${remote.id} RETURNING id`);
  await db.run(sql`
    UPDATE subscriptions SET
      interval = ${interval},
      status = 'active',
      price_amount = ${amount},
      current_period_start = CASE WHEN status = 'active' AND current_period_end > ${now} THEN current_period_start ELSE ${now} END,
      current_period_end = MAX(${periodEnd}, CASE WHEN status = 'active' THEN current_period_end ELSE 0 END),
      cancel_at_period_end = 0,
      reminder_sent_at = NULL,
      updated_at = ${now}
    WHERE user_id = ${userId}`);
  const newlyActive = linked.length > 0;

  if (newlyActive) {
    await audit({ actorId: userId, actorType: 'system', action: 'subscription.activated', targetType: 'paypal_subscription', targetId: remote.id, metadata: { interval, amount, source } });
    await sendEmail({
      to: account.email,
      subject: 'Your Tibay PH Premium is active',
      heading: 'Payment received — thank you!',
      paragraphs: [
        `We received your payment of ${formatPHP(amount)} for Tibay PH Premium.`,
        `PayPal will charge ${formatPHP(amount)} every ${INTERVAL_LABEL[interval]} until you cancel. Your next payment is on ${formatDate(new Date(periodEnd - PAYPAL_GRACE_MS))}. You can cancel any time from your subscription page.`,
      ],
      action: { label: 'View subscription', url: `${getEnv().PUBLIC_SITE_URL}/account/subscription` },
    });
  }
  return 'active';
}

/** Called by the browser right after the buyer approves in PayPal. The subscription id is only a pointer: PayPal's API is the source of truth. */
export async function activatePaypalSubscription(user: { id: string }, subscriptionId: string, ip: string): Promise<{ status: 'active' | 'pending' }> {
  if (!getPaypalConfig()) throw new ApiError(503, 'PayPal payments are not available right now.');
  if (!isPaypalSubscriptionId(subscriptionId)) throw new ApiError(422, 'That is not a PayPal subscription.');
  let remote: PaypalSubscription;
  try {
    remote = await getPaypalSubscription(subscriptionId);
  } catch (error) {
    console.error('[billing] PayPal lookup failed', error);
    throw new ApiError(502, 'We could not reach PayPal to confirm your payment. It will be confirmed automatically in a few minutes.');
  }
  const result = await syncPaypalSubscription(remote, 'return', user.id);
  if (result === 'rejected') {
    await audit({ actorId: user.id, actorType: 'user', action: 'payment.activation_refused', targetType: 'paypal_subscription', targetId: subscriptionId, ip });
    throw new ApiError(409, 'This PayPal subscription could not be linked to your account. Please contact support if you were charged.');
  }
  return { status: result === 'active' ? 'active' : 'pending' };
}

/* ------------------------------------------------------------------ */
/* One-time payments: one charge for one period, never repeated        */
/* ------------------------------------------------------------------ */

const PERIOD_LABEL: Record<BillingInterval, string> = { monthly: '1 month', annual: '1 year' };

/**
 * Starts a one-time payment. The order is created by the server at today's price and remembered as a pending
 * payment, so the amount, the plan and the buyer are ours from the start — nothing about them comes from the browser.
 */
export async function createOneTimeOrder(user: { id: string }, interval: BillingInterval): Promise<{ orderId: string }> {
  const paypal = getPaypalConfig();
  if (!paypal) throw new ApiError(503, 'PayPal payments are not available right now.');
  const db = getDb();
  const current = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id)).get();
  if (current?.providerSubscriptionId && isSubscriptionActive(current))
    throw new ApiError(409, 'Your Premium already renews automatically through PayPal. Cancel that first if you would rather pay for one period at a time.');
  const amount = (await getPlanConfig()).pricing[interval];
  let order: PaypalOrder;
  try {
    order = await createPaypalOrder({ centavos: amount, customId: `${user.id}:${interval}`, description: `Tibay PH Premium - ${PERIOD_LABEL[interval]} (one-time payment)` });
  } catch (error) {
    console.error('[billing] PayPal order could not be created', error);
    throw new ApiError(502, 'We could not reach PayPal to start your payment. You have not been charged — please try again.');
  }
  await db.insert(payments).values({ id: newId(), userId: user.id, interval, status: 'pending', amount, checkoutSessionId: order.id, paymentMethod: 'paypal', livemode: paypal.live });
  return { orderId: order.id };
}

/**
 * Applies a one-time order exactly once. `order` must come from PayPal's API. Premium time is added only when PayPal
 * shows a completed capture, in PHP, for at least the amount we asked for, on an order this server created.
 * The paid time starts where the member's current Premium ends, so paying early never loses days.
 */
export async function applyPaypalOrder(order: PaypalOrder, source: 'webhook' | 'return', expectedUserId?: string): Promise<PaypalSyncResult> {
  if (!getPaypalConfig()) return 'rejected';
  const db = getDb();
  const reject = async (reason: string): Promise<PaypalSyncResult> => {
    await audit({ actorType: 'system', action: 'payment.rejected', targetType: 'paypal_order', targetId: order.id, metadata: { reason, source } });
    return 'rejected';
  };

  const row = await db.select().from(payments).where(eq(payments.checkoutSessionId, order.id)).get();
  if (!row) return reject('unknown_order'); // not created by this server
  if (expectedUserId && row.userId !== expectedUserId) return reject('user_mismatch');
  if (row.status === 'paid') return 'active'; // already applied
  if (row.status === 'refunded') return 'ended';

  const capture = order.purchase_units?.[0]?.payments?.captures?.find((c) => c.status === 'COMPLETED');
  if (order.status !== 'COMPLETED' || !capture) return 'pending'; // approved or under review: no money has moved yet
  if (capture.amount?.currency_code !== 'PHP') return reject('currency_mismatch');
  const amount = paypalCentavos(capture.amount.value);
  if (amount < row.amount) {
    await reportProblem('payment_rejected', `PayPal order ${order.id} paid ${formatPHP(amount)} but ${formatPHP(row.amount)} was due. Premium was not granted; refund it in the PayPal dashboard.`);
    return reject('amount_mismatch');
  }
  const userId = row.userId;
  const account = userId ? await db.select({ email: users.email, banned: users.banned }).from(users).where(eq(users.id, userId)).get() : undefined;
  if (!userId || !account) {
    await reportProblem('payment_rejected', `PayPal order ${order.id} was paid for an account that no longer exists. Refund it in the PayPal dashboard.`);
    return reject('unknown_user');
  }
  if (account.banned) {
    await reportProblem('payment_rejected', `PayPal order ${order.id} was paid by a banned account (${userId}). Refund it in the PayPal dashboard.`);
    return reject('banned_user');
  }

  const interval = row.interval;
  const now = Date.now();
  const captured = capture.create_time ? Date.parse(capture.create_time) : NaN;
  const paidAt = Number.isFinite(captured) ? captured : now;
  const fee = Math.min(amount, paypalCentavos(capture.seller_receivable_breakdown?.paypal_fee?.value));

  // Claiming the payment row is the single atomic step that decides who applies this order: webhook retries and the
  // browser call can race freely, and only the one that flips the row adds time. (A row closed out as stale by the
  // daily sweep is still honoured — the money did arrive.)
  const claimed = await db.all<{ id: string }>(sql`
    UPDATE payments SET status = 'paid', amount = ${amount}, fee = ${fee}, net_amount = ${amount - fee}, provider_payment_id = ${capture.id}, paid_at = ${paidAt}, updated_at = ${now}
    WHERE id = ${row.id} AND status IN ('pending', 'expired')
    RETURNING id`);
  if (!claimed.length) return 'active';

  let start = now;
  let end = now;
  let firstPeriod = false;
  try {
    let written = false;
    for (let attempt = 0; attempt < 5 && !written; attempt++) {
      const current = await db.select({ status: subscriptions.status, end: subscriptions.currentPeriodEnd }).from(subscriptions).where(eq(subscriptions.userId, userId)).get();
      const running = !!current && current.status === 'active' && current.end.getTime() > now;
      start = running ? current.end.getTime() : now;
      end = addInterval(start, interval);
      firstPeriod = !running;
      // Guarded on the values just read: if another payment moved the period in between, read again and re-add.
      const rows = current
        ? await db.all<{ id: string }>(sql`
            UPDATE subscriptions SET interval = ${interval}, status = 'active', price_amount = ${amount},
              current_period_start = ${running ? sql`current_period_start` : sql`${now}`}, current_period_end = ${end},
              cancel_at_period_end = 0, reminder_sent_at = NULL, updated_at = ${now}
            WHERE user_id = ${userId} AND status = ${current.status} AND current_period_end = ${current.end.getTime()}
            RETURNING id`)
        : await db.all<{ id: string }>(sql`
            INSERT INTO subscriptions (id, user_id, interval, status, price_amount, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
            VALUES (${newId()}, ${userId}, ${interval}, 'active', ${amount}, ${now}, ${end}, 0, ${now}, ${now})
            ON CONFLICT(user_id) DO NOTHING
            RETURNING id`);
      written = rows.length > 0;
    }
    if (!written) throw new Error(`Could not add the paid period for PayPal order ${order.id}`);
    await db.run(sql`UPDATE payments SET period_start = ${start}, period_end = ${end} WHERE id = ${row.id}`);
  } catch (error) {
    // Hand the payment back so the next delivery (PayPal retries the webhook) applies it; nothing is lost or doubled.
    await db.run(sql`UPDATE payments SET status = 'pending', provider_payment_id = NULL, paid_at = NULL WHERE id = ${row.id}`);
    throw error;
  }

  await audit({ actorId: userId, actorType: 'system', action: 'payment.paid', targetType: 'payment', targetId: row.id, metadata: { amount, fee, interval, providerPaymentId: capture.id, orderId: order.id, oneTime: true } });
  await audit({ actorId: userId, actorType: 'system', action: firstPeriod ? 'subscription.activated' : 'subscription.extended', targetType: 'paypal_order', targetId: order.id, metadata: { interval, amount, source } });
  await sendEmail({
    to: account.email,
    subject: 'Your Tibay PH Premium is active',
    heading: 'Payment received — thank you!',
    paragraphs: [
      `We received your one-time payment of ${formatPHP(amount)} for ${PERIOD_LABEL[interval]} of Tibay PH Premium.`,
      `Premium is active until ${formatDate(new Date(end))}. It does not renew by itself and you will not be charged again unless you choose to pay. We will email you a reminder before it ends.`,
    ],
    action: { label: 'View subscription', url: `${getEnv().PUBLIC_SITE_URL}/account/subscription` },
  });
  return 'active';
}

/** Called by the browser after the buyer approves a one-time payment: takes the money, then applies it. */
export async function captureOneTimeOrder(user: { id: string }, orderId: string, ip: string): Promise<{ status: 'active' | 'pending' }> {
  if (!getPaypalConfig()) throw new ApiError(503, 'PayPal payments are not available right now.');
  if (!isPaypalOrderId(orderId)) throw new ApiError(422, 'That is not a PayPal payment.');
  // Only the member who started the order may finish it — checked before any money is taken.
  const row = await getDb().select({ userId: payments.userId, status: payments.status }).from(payments).where(eq(payments.checkoutSessionId, orderId)).get();
  if (!row || row.userId !== user.id) throw new ApiError(404, 'We could not find that payment on your account.');
  if (row.status === 'paid') return { status: 'active' };
  let order: PaypalOrder;
  try {
    order = await capturePaypalOrder(orderId);
  } catch (error) {
    console.error('[billing] PayPal capture failed', error);
    throw new ApiError(502, 'We could not reach PayPal to confirm your payment. If you were charged, Premium will activate automatically in a few minutes.');
  }
  const result = await applyPaypalOrder(order, 'return', user.id);
  if (result === 'rejected' || result === 'ended') {
    await audit({ actorId: user.id, actorType: 'user', action: 'payment.activation_refused', targetType: 'paypal_order', targetId: orderId, ip });
    throw new ApiError(409, 'This PayPal payment could not be applied to your account. Please contact support if you were charged.');
  }
  return { status: result === 'active' ? 'active' : 'pending' };
}

/** `PAYMENT.CAPTURE.COMPLETED` — the safety net for a one-time payment whose browser call never arrived. */
export async function recordPaypalCapture(capture: { id?: string; supplementary_data?: { related_ids?: { order_id?: string } } }) {
  const orderId = capture.supplementary_data?.related_ids?.order_id;
  if (!orderId || !isPaypalOrderId(orderId)) return;
  const known = await getDb().select({ id: payments.id }).from(payments).where(eq(payments.checkoutSessionId, orderId)).get();
  if (!known) return; // a different product on the same PayPal account
  const result = await applyPaypalOrder(await getPaypalOrder(orderId), 'webhook');
  // PayPal's order record can trail the capture by a moment; failing here makes PayPal redeliver the event.
  if (result === 'pending') throw new Error(`PayPal order ${orderId} does not show capture ${capture.id} as completed yet`);
}

/** `PAYMENT.SALE.COMPLETED` — a first or renewal charge. Extends the period and records the money exactly once. */
export async function recordPaypalSale(sale: PaypalSale) {
  const config = getPaypalConfig();
  if (!config || !sale.id || !sale.billing_agreement_id) return; // not a subscription charge
  if (sale.state && sale.state !== 'completed') return;

  const remote = await getPaypalSubscription(sale.billing_agreement_id);
  const result = await syncPaypalSubscription(remote, 'webhook');
  if (result === 'rejected') return; // a different product on the same PayPal account, or a failed integrity check (audited)
  // PayPal's subscription record can trail the sale by a moment; failing here makes PayPal redeliver the event.
  if (result === 'pending') throw new Error(`PayPal subscription ${remote.id} does not show the payment for sale ${sale.id} yet`);

  const interval = paypalPlanInterval(config, remote.plan_id);
  const userId = remote.custom_id;
  const amount = paypalCentavos(sale.amount?.total);
  if (!interval || !userId || amount <= 0 || sale.amount?.currency !== 'PHP') return;
  const fee = Math.min(amount, paypalCentavos(sale.transaction_fee?.value));
  const paidAt = sale.create_time && Number.isFinite(Date.parse(sale.create_time)) ? new Date(sale.create_time) : new Date();
  const db = getDb();
  const subscription = await db.select({ end: subscriptions.currentPeriodEnd }).from(subscriptions).where(eq(subscriptions.userId, userId)).get();

  // The UNIQUE provider_payment_id makes a redelivered or replayed sale a no-op.
  const inserted = await db
    .insert(payments)
    .values({ id: newId(), userId, interval, status: 'paid', amount, fee, netAmount: amount - fee, providerPaymentId: sale.id, paymentMethod: 'paypal', livemode: config.live, periodStart: paidAt, periodEnd: subscription?.end ?? null, paidAt })
    .onConflictDoNothing()
    .returning({ id: payments.id });
  if (inserted[0]) await audit({ actorId: userId, actorType: 'system', action: 'payment.paid', targetType: 'payment', targetId: inserted[0].id, metadata: { amount, fee, interval, providerPaymentId: sale.id, subscriptionId: remote.id } });
}

/** `BILLING.SUBSCRIPTION.PAYMENT.FAILED` — keep a record of the failed renewal for the admin dashboard; nothing is granted or removed. */
export async function recordPaypalFailure(remote: PaypalSubscription) {
  const config = getPaypalConfig();
  const interval = config && paypalPlanInterval(config, remote.plan_id);
  if (!interval || !remote.custom_id) return;
  const db = getDb();
  const account = await db.select({ id: users.id }).from(users).where(eq(users.id, remote.custom_id)).get();
  if (!account) return;
  const failed = remote.billing_info?.last_failed_payment;
  const reason = (failed?.reason_code ?? 'payment_failed').slice(0, 200);
  const id = newId();
  await db.insert(payments).values({ id, userId: account.id, interval, status: 'failed', amount: paypalCentavos(failed?.amount?.value), paymentMethod: 'paypal', livemode: config.live, failureReason: reason });
  await audit({ actorId: account.id, actorType: 'system', action: 'payment.failed', targetType: 'payment', targetId: id, metadata: { reason, subscriptionId: remote.id } });
  await reportProblem('payment_failed', `A renewal charge failed for PayPal subscription ${remote.id} (${reason}). PayPal retries automatically; Premium ends if it keeps failing.`);
}

/** `PAYMENT.SALE.REFUNDED` / `REVERSED`. Each event carries one refund; duplicate deliveries are filtered by the webhook's event table. */
export async function recordPaypalRefund(refund: PaypalRefund, options: { full?: boolean } = {}) {
  const saleId = refund.sale_id ?? (options.full ? refund.id : undefined);
  if (!saleId) return;
  const row = await getDb().select().from(payments).where(eq(payments.providerPaymentId, saleId)).get();
  if (!row) return;
  const amount = options.full ? row.amount : paypalCentavos(refund.amount?.total);
  if (amount === 0) {
    // Never assume a full refund from an event without amounts: that would revoke Premium wrongly.
    await reportProblem('payment_refund_unknown', `Refund event for payment ${row.id} carried no refund amount; check it in the PayPal dashboard.`);
    return;
  }
  // Each refund is counted once, whatever the delivery order or overlap: the refund's own id is claimed atomically
  // before its amount is added, so two deliveries of one partial refund can never add up to a "full" refund.
  const db = getDb();
  const claimId = `refund:${refund.id}`;
  const claimed = await db.insert(schema.webhookEvents).values({ id: claimId, type: 'refund.applied' }).onConflictDoNothing().returning({ id: schema.webhookEvents.id });
  if (!claimed.length) return;
  try {
    const updated = await db.all<{ refunded: number }>(sql`UPDATE payments SET refunded_amount = MIN(amount, refunded_amount + ${amount}) WHERE id = ${row.id} RETURNING refunded_amount AS refunded`);
    await applyRefund(row, updated[0]?.refunded ?? row.refundedAmount);
  } catch (error) {
    await db.delete(schema.webhookEvents).where(eq(schema.webhookEvents.id, claimId));
    throw error;
  }
}

/** `refunded` is the running total already stored; a full refund of the current period removes Premium immediately and stops future charges. */
async function applyRefund(row: PaymentRow, refunded: number) {
  const db = getDb();
  const full = refunded >= row.amount;
  await db.update(payments).set({ status: full ? 'refunded' : row.status, updatedAt: new Date() }).where(eq(payments.id, row.id));
  if (full && row.periodEnd && row.userId) {
    const subscription = await db.select().from(subscriptions).where(eq(subscriptions.userId, row.userId)).get();
    // Only roll back when this payment is what currently grants access.
    if (subscription && subscription.currentPeriodEnd.getTime() === row.periodEnd.getTime()) {
      // A one-time payment made early sits on top of time that was already paid for: taking it back must leave that earlier time alone.
      const earlierTime = !subscription.providerSubscriptionId && subscription.status === 'active' && row.periodStart && row.periodStart.getTime() > Date.now();
      if (earlierTime) await db.update(subscriptions).set({ currentPeriodEnd: row.periodStart!, updatedAt: new Date() }).where(eq(subscriptions.id, subscription.id));
      else await db.update(subscriptions).set({ status: 'revoked', currentPeriodEnd: new Date(), providerSubscriptionId: null, updatedAt: new Date() }).where(eq(subscriptions.id, subscription.id));
      if (subscription.providerSubscriptionId) {
        try {
          await cancelPaypalSubscription(subscription.providerSubscriptionId, 'Payment refunded');
        } catch (error) {
          await reportProblem('payment_duplicate', `Payment ${row.id} was refunded but PayPal subscription ${subscription.providerSubscriptionId} could not be cancelled (${String(error).slice(0, 200)}). Cancel it in the PayPal dashboard or the customer will be charged again.`);
        }
      }
    }
  }
  await audit({ actorId: row.userId, actorType: 'system', action: 'payment.refunded', targetType: 'payment', targetId: row.id, metadata: { refunded, full } });
}

/**
 * Cancel = stop future PayPal charges; access continues until the end of the period already paid for.
 * A cancelled PayPal subscription cannot be restarted — the member subscribes again after the period ends.
 * For periods with no PayPal subscription behind them (complimentary grants), this only toggles the ending-soon reminder.
 */
export async function setCancelAtPeriodEnd(userId: string, cancel: boolean, ip: string) {
  const db = getDb();
  const subscription = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  if (!subscription || !isSubscriptionActive(subscription)) throw new ApiError(409, 'You do not have an active Premium subscription.');
  const paypalId = subscription.providerSubscriptionId;
  if (paypalId) {
    if (!cancel) return; // still renewing: nothing to resume
    try {
      await cancelPaypalSubscription(paypalId, 'Cancelled by the member on Tibay PH');
    } catch (error) {
      console.error('[billing] PayPal cancellation failed', error);
      throw new ApiError(502, 'We could not reach PayPal to cancel your subscription. Please try again, or cancel it from your PayPal account.');
    }
  }
  await db
    .update(subscriptions)
    .set({ cancelAtPeriodEnd: cancel, ...(paypalId ? { providerSubscriptionId: null } : {}), updatedAt: new Date() })
    .where(eq(subscriptions.userId, userId));
  await audit({ actorId: userId, actorType: 'user', action: cancel ? 'subscription.cancelled' : 'subscription.resumed', targetType: 'subscription', targetId: subscription.id, metadata: paypalId ? { paypalSubscriptionId: paypalId } : undefined, ip });
}

/**
 * Stops PayPal from charging an account again and unlinks the subscription. Used whenever Tibay PH itself ends someone's
 * Premium or their account (deletion, admin revoke, ban): without it PayPal keeps billing for something we took away.
 * Throws when PayPal cannot be reached — the caller decides whether that blocks the action.
 * Returns the PayPal subscription id that was cancelled, or null when there was nothing to cancel.
 */
export async function stopPaypalBilling(userId: string, reason: string): Promise<string | null> {
  const db = getDb();
  const subscription = await db.select({ id: subscriptions.id, paypalId: subscriptions.providerSubscriptionId }).from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  if (!subscription?.paypalId) return null;
  await cancelPaypalSubscription(subscription.paypalId, reason);
  await db.update(subscriptions).set({ providerSubscriptionId: null, cancelAtPeriodEnd: true, updatedAt: new Date() }).where(eq(subscriptions.id, subscription.id));
  return subscription.paypalId;
}

/** Daily sweep: mark lapsed subscriptions expired (automatic downgrade) and send ending-soon reminders. */
export async function runSubscriptionMaintenance(now = new Date()) {
  const db = getDb();
  const env = getEnv();
  const config = await getPlanConfig();

  // A renewal webhook can be lost. Before telling a paying member that Premium has ended, ask PayPal: if the renewal
  // was paid, the sync moves the period forward and the row is no longer lapsed.
  const lapsedLinked = await db
    .select({ userId: subscriptions.userId, paypalId: subscriptions.providerSubscriptionId })
    .from(subscriptions)
    .where(and(eq(subscriptions.status, 'active'), sql`${subscriptions.currentPeriodEnd} <= ${now.getTime()}`, sql`${subscriptions.providerSubscriptionId} IS NOT NULL`))
    .limit(50);
  const unconfirmed: string[] = [];
  for (const row of lapsedLinked) {
    try {
      await syncPaypalSubscription(await getPaypalSubscription(row.paypalId!), 'webhook');
    } catch (error) {
      unconfirmed.push(row.userId); // PayPal unreachable: do not announce an ending we could not confirm
      await reportProblem('maintenance', `Could not check PayPal subscription ${row.paypalId} before expiring it: ${String(error).slice(0, 200)}`);
    }
  }

  const expired = await db
    .update(subscriptions)
    .set({ status: 'expired', updatedAt: now })
    .where(
      and(
        eq(subscriptions.status, 'active'),
        sql`${subscriptions.currentPeriodEnd} <= ${now.getTime()}`,
        unconfirmed.length ? sql`${subscriptions.userId} NOT IN (${sql.join(unconfirmed.map((id) => sql`${id}`), sql`, `)})` : undefined,
      ),
    )
    .returning({ userId: subscriptions.userId, id: subscriptions.id });
  for (const sub of expired) {
    // One member's failure (a bad address, the mail provider down) must not stop the rest of the sweep.
    try {
      await audit({ actorId: sub.userId, actorType: 'system', action: 'subscription.expired', targetType: 'subscription', targetId: sub.id });
      const account = await db.select({ email: users.email }).from(users).where(eq(users.id, sub.userId)).get();
      if (account)
        await sendEmail({
          to: account.email,
          subject: 'Your Tibay PH Premium has ended',
          heading: 'Your account is now on the Free plan',
          paragraphs: ['Your Premium period has ended. Nothing was deleted — projects and photos above the Free limits are hidden until you subscribe again. Your page is no longer listed first in the directory or marked Featured.', ...(await pageValueLines(sub.userId, false))],
          action: { label: 'Subscribe to Premium', url: `${env.PUBLIC_SITE_URL}/account/subscription` },
        });
    } catch (error) {
      console.error('[billing] expiry notice failed', sub.id, error);
    }
  }

  // Reminders are for periods that will NOT renew by themselves; PayPal-backed subscriptions are charged automatically.
  const reminderCutoff = now.getTime() + config.renewalReminderDays * 86_400_000;
  const due = await db
    .select({ id: subscriptions.id, userId: subscriptions.userId, end: subscriptions.currentPeriodEnd, email: users.email })
    .from(subscriptions)
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .where(
      and(
        eq(subscriptions.status, 'active'),
        eq(subscriptions.cancelAtPeriodEnd, false),
        sql`${subscriptions.providerSubscriptionId} IS NULL`,
        sql`${subscriptions.reminderSentAt} IS NULL`,
        sql`${subscriptions.currentPeriodEnd} <= ${reminderCutoff}`,
      ),
    )
    .limit(200);
  for (const sub of due) {
    await sendEmail({
      to: sub.email,
      subject: 'Your Tibay PH Premium ends soon',
      heading: `Premium ends on ${formatDate(sub.end)}`,
      paragraphs: [...(await pageValueLines(sub.userId, true)), 'To stay listed first in the directory with your Featured badge, and to keep all your projects visible and your branding on quotations, renew Premium from your subscription page. Nothing is charged unless you choose to pay.'],
      action: { label: 'View subscription', url: `${env.PUBLIC_SITE_URL}/account/subscription` },
    });
    await db.update(subscriptions).set({ reminderSentAt: now }).where(eq(subscriptions.id, sub.id));
  }

  // Unfinished payment records older than a day are closed out.
  const stale = await db
    .update(payments)
    .set({ status: 'expired', updatedAt: now })
    .where(and(eq(payments.status, 'pending'), sql`${payments.createdAt} < ${now.getTime() - 86_400_000}`))
    .returning({ id: payments.id });

  return { expired: expired.length, reminders: due.length, stalePayments: stale.length };
}
