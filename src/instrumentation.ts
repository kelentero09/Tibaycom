import type { Instrumentation } from 'next';
import { redactPath } from '@/lib/redact';

/**
 * Reports errors the server could not handle — above all a page that failed to render, which otherwise only the
 * visitor would ever see. API routes wrapped in `route()` report their own failures and return before this runs.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : '';
  // notFound() and redirect() travel as thrown values; they are control flow, not failures.
  if (digest.startsWith('NEXT_')) return;
  const message = error instanceof Error ? error.message : String(error);
  const where = `${request.method} ${redactPath(request.path.split('?')[0] ?? '')}`;
  console.error('[render] unhandled error', where, context.routeType, digest, error);
  try {
    const { reportProblem } = await import('@/server/alerts');
    await reportProblem('api_error', `${where} (${context.routeType}${digest ? `, ref ${digest}` : ''}): ${message.slice(0, 300)}`);
  } catch (reportError) {
    console.error('[render] could not report error', reportError);
  }
};
