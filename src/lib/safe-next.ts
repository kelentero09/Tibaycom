/** Only same-site relative paths are accepted as post-login destinations (prevents open redirects). */
export const isSafeNext = (next: string | undefined | null): next is string => !!next && /^\/(?!\/|\\)/.test(next);

/** Where to send someone after signing in: the page they came from when it is safe, otherwise onboarding (which forwards members who already have a profile). */
export const safeNext = (next: string | undefined | null, fallback = '/onboarding') => (isSafeNext(next) ? next : fallback);

/** Adds `?next=` to an auth link so the destination survives moving between the login and register pages. */
export const withNext = (path: string, next: string | undefined | null) => (isSafeNext(next) ? `${path}?next=${encodeURIComponent(next)}` : path);
