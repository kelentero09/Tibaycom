import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import { formatPHP } from '@/lib/money';
import type { BillingInterval } from '@/lib/plans';
import { reportProblem } from './alerts';
import { audit } from './audit';
import { getDb, getEnv, newId, schema } from './db';
import { sendEmail } from './email';
import { getPlanConfig, isSubscriptionActive } from './entitlements';
import { ApiError } from './http';
import {
  PAYPAL_GRACE_MS,
  cancelPaypalSubscription,
  getPaypalConfig,
  getPaypalSubscription,
  isPaypalSubscriptionId,
  paypalCentavos,
  paypalPlanInterval,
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

  const account = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).get();
  if (!account) return reject('unknown_user');

  const now = Date.now();
  const paidAt = last.time ? Date.parse(last.time) : now;
  const nextBilling = remote.billing_info?.next_billing_time ? Date.parse(remote.billing_info.next_billing_time) : NaN;
  const periodEnd = (Number.isFinite(nextBilling) ? nextBilling : addInterval(Number.isFinite(paidAt) ? paidAt : now, interval)) + PAYPAL_GRACE_MS;
  if (periodEnd <= now) return 'pending'; // a renewal charge is overdue: nothing new has been paid for

  const previous = await db.select({ linked: subscriptions.providerSubscriptionId }).from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  if (previous?.linked && previous.linked !== remote.id)
    await reportProblem('payment_duplicate', `User ${userId} now has two PayPal subscriptions (${previous.linked} and ${remote.id}). Cancel and refund the older one in the PayPal dashboard.`);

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
      subject: 'Your Tibay Premium is active',
      heading: 'Payment received — thank you!',
      paragraphs: [
        `We received your payment of ${formatPHP(amount)} for Tibay Premium.`,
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
  await applyRefund(row, Math.min(row.amount, row.refundedAmount + amount));
}

/** Records the running refund total; a full refund of the current period removes Premium immediately and stops future charges. */
async function applyRefund(row: PaymentRow, refunded: number) {
  if (refunded <= row.refundedAmount) return; // already recorded
  const db = getDb();
  const full = refunded >= row.amount;
  await db.update(payments).set({ refundedAmount: refunded, status: full ? 'refunded' : row.status, updatedAt: new Date() }).where(eq(payments.id, row.id));
  if (full && row.periodEnd && row.userId) {
    const subscription = await db.select().from(subscriptions).where(eq(subscriptions.userId, row.userId)).get();
    // Only roll back when this payment is what currently grants access.
    if (subscription && subscription.currentPeriodEnd.getTime() === row.periodEnd.getTime()) {
      await db.update(subscriptions).set({ status: 'revoked', currentPeriodEnd: new Date(), providerSubscriptionId: null, updatedAt: new Date() }).where(eq(subscriptions.id, subscription.id));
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
      await cancelPaypalSubscription(paypalId, 'Cancelled by the member on Tibay');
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

/** Daily sweep: mark lapsed subscriptions expired (automatic downgrade) and send ending-soon reminders. */
export async function runSubscriptionMaintenance(now = new Date()) {
  const db = getDb();
  const env = getEnv();
  const config = await getPlanConfig();

  const expired = await db
    .update(subscriptions)
    .set({ status: 'expired', updatedAt: now })
    .where(and(eq(subscriptions.status, 'active'), sql`${subscriptions.currentPeriodEnd} <= ${now.getTime()}`))
    .returning({ userId: subscriptions.userId, id: subscriptions.id });
  for (const sub of expired) {
    await audit({ actorId: sub.userId, actorType: 'system', action: 'subscription.expired', targetType: 'subscription', targetId: sub.id });
    const account = await db.select({ email: users.email }).from(users).where(eq(users.id, sub.userId)).get();
    if (account)
      await sendEmail({
        to: account.email,
        subject: 'Your Tibay Premium has ended',
        heading: 'Your account is now on the Free plan',
        paragraphs: ['Your Premium period has ended. Nothing was deleted — projects and photos above the Free limits are hidden until you subscribe again.'],
        action: { label: 'Subscribe to Premium', url: `${env.PUBLIC_SITE_URL}/account/subscription` },
      });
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
      subject: 'Your Tibay Premium ends soon',
      heading: `Premium ends on ${formatDate(sub.end)}`,
      paragraphs: ['To keep all your projects visible and your branding on quotations, subscribe to Premium from your subscription page once this period ends.'],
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
