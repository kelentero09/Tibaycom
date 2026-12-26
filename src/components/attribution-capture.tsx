'use client';

import { useEffect } from 'react';
import { ATTRIBUTION_COOKIE, ATTRIBUTION_DAYS, attributionFromQuery, encodeAttribution } from '@/lib/attribution';

/**
 * Remembers how a visitor first reached the site (`?ref=` and `?src=` / `?utm_source=`), so a later sign-up can be
 * credited to the right channel and inviter. First touch wins: a cookie that is already there is never replaced.
 * It holds a channel name and a username only, nothing about the visitor.
 */
export function AttributionCapture() {
  useEffect(() => {
    const attribution = attributionFromQuery(new URLSearchParams(window.location.search));
    if (!attribution || document.cookie.split('; ').some((part) => part.startsWith(`${ATTRIBUTION_COOKIE}=`))) return;
    document.cookie = `${ATTRIBUTION_COOKIE}=${encodeURIComponent(encodeAttribution(attribution))}; path=/; max-age=${ATTRIBUTION_DAYS * 86_400}; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`;
  }, []);
  return null;
}
