import { z } from 'zod';
import { parseBody, route } from '@/server/http';
import { MAX_STAY_SECONDS, recordProfileEvent, recordQuotationOpen, recordStay } from '@/server/stats';

const bodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['view', 'contact']), username: z.string().min(1).max(64) }),
  z.object({ kind: z.literal('stay'), username: z.string().min(1).max(64), seconds: z.number().int().min(1).max(MAX_STAY_SECONDS), first: z.boolean() }),
  z.object({ kind: z.literal('quotation_open'), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
]);

/**
 * Counts a visit to a professional's page, time spent on it, a tap on their contact details or an open of a shared quotation.
 * Sent by the browser after the page has loaded, so link previews and crawlers (which do not run scripts) are not
 * counted. The answer is the same whether or not anything was recorded.
 */
export const POST = route({ access: 'public', limit: { name: 'stats', max: 120, windowSeconds: 600 } }, async ({ request, user }) => {
  const body = await parseBody(request, bodySchema, 1000);
  if (body.kind === 'quotation_open') await recordQuotationOpen(body.token, user?.id ?? null);
  else if (body.kind === 'stay') await recordStay(body.username, body.seconds, body.first, user?.id ?? null);
  else await recordProfileEvent(body.username, body.kind, user?.id ?? null);
  return { ok: true };
});
