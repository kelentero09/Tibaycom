import { z } from 'zod';
import { activatePaypalSubscription } from '@/server/billing';
import { parseBody, route } from '@/server/http';

const schema = z.object({ subscriptionId: z.string().min(3).max(64) });

/** Called after the buyer approves in the PayPal window. Premium is granted only if PayPal's API confirms a payment for this user. */
export const POST = route({ access: 'user', limit: { name: 'paypal-activate', max: 60, windowSeconds: 3600 } }, async ({ request, user, ip }) => {
  const { subscriptionId } = await parseBody(request, schema);
  return activatePaypalSubscription(user, subscriptionId, ip);
});
