'use client';

import { useEffect } from 'react';

type Target = { username: string } | { quotationToken: string };

/** Keep in step with MAX_STAY_SECONDS on the server: a longer stay is a tab left open, not someone reading. */
const MAX_STAY_SECONDS = 1800;

function send(body: Record<string, string | number | boolean>) {
  // keepalive lets the request finish when the tap opens the phone dialer or another app.
  void fetch('/api/stats', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
}

/** True the first time `key` is seen in this browser tab session, so a reload or going back is not counted twice. */
function firstTime(key: string) {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, '1');
  } catch {
    // Storage can be blocked (private mode, in-app browsers); count the visit anyway.
  }
  return true;
}

/**
 * Tells the server that a real visitor opened a professional's page or a shared quotation, how long the page stayed on screen, and counts taps on
 * anything inside the page marked `data-stat="contact"`. Renders nothing. The server ignores the owner.
 */
export function StatBeacon(props: Target) {
  const username = 'username' in props ? props.username : null;
  const token = 'quotationToken' in props ? props.quotationToken : null;

  useEffect(() => {
    if (token) {
      if (firstTime(`stat:q:${token}`)) send({ kind: 'quotation_open', token });
      return;
    }
    if (!username) return;
    if (firstTime(`stat:v:${username}`)) send({ kind: 'view', username });
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-stat="contact"]')) return;
      if (firstTime(`stat:c:${username}`)) send({ kind: 'contact', username });
    };
    document.addEventListener('click', onClick);

    // Time on page: only while the tab is visible, reported each time it is hidden (the last moment a phone
    // browser reliably lets a page speak) and when the visitor moves to another page.
    let visibleSince = document.visibilityState === 'visible' ? performance.now() : null;
    let reported = 0;
    const flush = () => {
      if (visibleSince === null) return;
      const seconds = Math.min(Math.round((performance.now() - visibleSince) / 1000), MAX_STAY_SECONDS - reported);
      visibleSince = null;
      if (seconds < 1) return;
      send({ kind: 'stay', username, seconds, first: reported === 0 });
      reported += seconds;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else visibleSince ??= performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      document.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [username, token]);

  return null;
}
