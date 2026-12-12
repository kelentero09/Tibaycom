import { z } from 'zod';
import { createOneTimeOrder } from '@/server/billing';
import { parseBody, route } from '@/server/http';

const schema = z.object({ interval: z.enum(['monthly', 'annual']) });

/** Starts a one-time Premium payment. The server sets the price; the browser only chooses the period. */
export const POST = route({ access: 'user', limit: { name: 'paypal-order', max: 30, windowSeconds: 3600 } }, async ({ request, user }) => {
  const { interval } = await parseBody(request, schema);
  return createOneTimeOrder(user, interval);
});
