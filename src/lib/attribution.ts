/**
 * Where a sign-up came from. A visitor's first landing URL may carry `ref` (the username of the member who sent them)
 * and `src` or `utm_source` (the channel: "quotation", "profile", "invite", "fb-cebu-builders", "store"…). Both are kept
 * in one first-party cookie until the visitor creates a profile.
 */
export const ATTRIBUTION_COOKIE = 'tibay_src';
export const ATTRIBUTION_DAYS = 30;

export type Attribution = { ref: string; src: string };

const clean = (value: string | null | undefined, max: number) => (value ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, max);

/** Reads `ref` and the channel from a query string. Returns null when the URL carries neither. */
export function attributionFromQuery(params: URLSearchParams): Attribution | null {
  const ref = clean(params.get('ref'), 40);
  const src = clean(params.get('src') || params.get('utm_source'), 40);
  return ref || src ? { ref, src: src || (ref ? 'invite' : '') } : null;
}

export const encodeAttribution = ({ ref, src }: Attribution) => `${src}.${ref}`;

/** Parses the cookie value; anything unexpected is treated as "no attribution". */
export function decodeAttribution(value: string | undefined | null): Attribution | null {
  if (!value) return null;
  const [src = '', ref = ''] = value.split('.');
  const parsed = { src: clean(src, 40), ref: clean(ref, 40) };
  return parsed.src || parsed.ref ? parsed : null;
}

/** Link to the builders' sign-up page that credits `username` and names the place the link was shown. */
export const joinLink = (username: string, src: 'quotation' | 'profile' | 'conversation' | 'invite') => `/for-builders?ref=${encodeURIComponent(username)}&src=${src}`;
