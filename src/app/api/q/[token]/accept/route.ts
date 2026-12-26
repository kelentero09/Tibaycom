import { z } from 'zod';
import { ApiError, parseBody, route } from '@/server/http';
import { acceptSharedQuotation } from '@/server/quotations';

const bodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter your name')
    .max(80)
    .transform((v) => v.replace(/[\u0000-\u001F\u007F]/g, '')),
});

/** The client accepts a quotation from their private link; the secret token is the credential. */
export const POST = route<'public', { token: string }>({ access: 'public', limit: { name: 'quotation-accept', max: 10, windowSeconds: 3600 } }, async ({ request, params, user }) => {
  const { name } = await parseBody(request, bodySchema, 1000);
  const result = await acceptSharedQuotation(params.token, name, user?.id ?? null);
  if (!result) throw new ApiError(404, 'This quotation link is no longer available.');
  return result;
});
