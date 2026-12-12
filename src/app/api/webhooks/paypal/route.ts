import { eq } from 'drizzle-orm';
import { reportProblem } from '@/server/alerts';
import { audit } from '@/server/audit';
import { recordPaypalCapture, recordPaypalFailure, recordPaypalRefund, recordPaypalSale, syncPaypalSubscription } from '@/server/billing';
import { getDb, schema } from '@/server/db';
import { getPaypalConfig, getPaypalSubscription, isPaypalSubscriptionId, verifyPaypalWebhook, type PaypalEvent, type PaypalRefund, type PaypalSale } from '@/server/paypal';

const SIGNATURE_HEADERS = ['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-id', 'paypal-transmission-sig', 'paypal-transmission-time'];
const ok = (body: Record<string, unknown> = {}) => Response.json({ received: true, ...body });

/**
 * PayPal webhook. Security model:
 *  1. PayPal's verify-webhook-signature API confirms the delivery was signed by PayPal for OUR webhook id
 *     (so a sandbox event, or one meant for another app, never passes on this deployment)
 *  2. processed-event table (replay / duplicate delivery)
 *  3. the subscription is re-fetched from PayPal's API — the webhook body is only a notification
 *  4. the handlers are idempotent and check plan, currency and owner
 * No session cookie and no Origin check apply here; the signature is the authentication.
 */
export async function POST(request: Request) {
  if (!getPaypalConfig()) return new Response('PayPal is not configured', { status: 503 });
  // Anything without PayPal's signature headers is noise from the open internet: refuse it before reading the body or
  // touching the database, so junk traffic cannot use up database writes or bury real alerts.
  if (!SIGNATURE_HEADERS.every((name) => request.headers.get(name))) return new Response('Invalid signature', { status: 401 });
  const rawBody = await request.text();
  if (rawBody.length > 500_000) return new Response('Payload too large', { status: 413 });

  let event: PaypalEvent;
  try {
    event = JSON.parse(rawBody) as PaypalEvent;
    if (typeof event?.id !== 'string' || typeof event.event_type !== 'string' || typeof event.resource !== 'object' || !event.resource) throw new Error('malformed');
  } catch {
    return new Response('Malformed payload', { status: 400 });
  }

  let genuine: boolean;
  try {
    genuine = await verifyPaypalWebhook(rawBody, request.headers);
  } catch (error) {
    // Could not ask PayPal (outage, bad credentials): answer 5xx so the delivery is retried rather than lost.
    await reportProblem('webhook_error', `PayPal webhook ${event.id} could not be verified: ${String(error).slice(0, 300)}`);
    return new Response('Verification unavailable', { status: 503 });
  }
  if (!genuine) {
    await audit({ actorType: 'system', action: 'webhook.signature_invalid', ip: request.headers.get('cf-connecting-ip') ?? undefined });
    await reportProblem('webhook_signature', 'A PayPal webhook arrived with an invalid signature. If this follows a real payment, PAYPAL_WEBHOOK_ID or PAYPAL_ENV is wrong and payments will not sync.');
    return new Response('Invalid signature', { status: 401 });
  }

  const db = getDb();
  const seen = await db.select({ id: schema.webhookEvents.id }).from(schema.webhookEvents).where(eq(schema.webhookEvents.id, event.id)).get();
  if (seen) return ok({ duplicate: true });

  try {
    const resource = event.resource;
    switch (event.event_type) {
      case 'PAYMENT.SALE.COMPLETED':
        await recordPaypalSale(resource as unknown as PaypalSale);
        break;
      case 'PAYMENT.SALE.REFUNDED':
        await recordPaypalRefund(resource as unknown as PaypalRefund);
        break;
      case 'PAYMENT.SALE.REVERSED':
        await recordPaypalRefund(resource as unknown as PaypalRefund, { full: true });
        break;
      // One-time payments (PayPal Orders).
      case 'PAYMENT.CAPTURE.COMPLETED':
        await recordPaypalCapture(resource as { id?: string; supplementary_data?: { related_ids?: { order_id?: string } } });
        break;
      case 'PAYMENT.CAPTURE.REFUNDED':
      case 'PAYMENT.CAPTURE.REVERSED': {
        // The resource is the refund; the capture it belongs to is named by its "up" link.
        const links = Array.isArray(resource.links) ? (resource.links as { rel?: string; href?: string }[]) : [];
        const captureId = links.find((link) => link.rel === 'up')?.href?.match(/\/captures\/([A-Z0-9]+)/)?.[1];
        const amount = resource.amount as { value?: string; currency_code?: string } | undefined;
        if (typeof resource.id === 'string' && captureId)
          await recordPaypalRefund({ id: resource.id, sale_id: captureId, amount: { total: amount?.value, currency: amount?.currency_code } }, { full: event.event_type === 'PAYMENT.CAPTURE.REVERSED' });
        break;
      }
      case 'BILLING.SUBSCRIPTION.ACTIVATED':
      case 'BILLING.SUBSCRIPTION.RE-ACTIVATED':
      case 'BILLING.SUBSCRIPTION.UPDATED':
      case 'BILLING.SUBSCRIPTION.CANCELLED':
      case 'BILLING.SUBSCRIPTION.SUSPENDED':
      case 'BILLING.SUBSCRIPTION.EXPIRED':
      case 'BILLING.SUBSCRIPTION.PAYMENT.FAILED':
        if (typeof resource.id === 'string' && isPaypalSubscriptionId(resource.id)) {
          const remote = await getPaypalSubscription(resource.id);
          await syncPaypalSubscription(remote, 'webhook');
          if (event.event_type === 'BILLING.SUBSCRIPTION.PAYMENT.FAILED') await recordPaypalFailure(remote);
        }
        break;
      default:
        break; // Unhandled event types are acknowledged so PayPal does not retry them.
    }
  } catch (error) {
    // Do NOT record the event: a non-2xx response makes PayPal retry, and processing is idempotent.
    await reportProblem('webhook_error', `Processing ${event.event_type} (${event.id}) failed: ${String(error).slice(0, 300)}`);
    return new Response('Processing failed', { status: 500 });
  }

  await db.insert(schema.webhookEvents).values({ id: event.id, type: event.event_type }).onConflictDoNothing();
  return ok();
}
