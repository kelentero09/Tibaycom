import { z } from 'zod';
import { captureOneTimeOrder } from '@/server/billing';
import { parseBody, route } from '@/server/http';

const schema = z.object({ orderId: z.string().min(3).max(64) });

/** Called after the buyer approves a one-time payment in the PayPal window. Premium is granted only once PayPal confirms the money was captured. */
export const POST = route({ access: 'user', limit: { name: 'paypal-capture', max: 60, windowSeconds: 3600 } }, async ({ request, user, ip }) => {
  const { orderId } = await parseBody(request, schema);
  return captureOneTimeOrder(user, orderId, ip);
});
