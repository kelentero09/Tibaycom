'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { Button } from './ui/button';

/**
 * Meta (Facebook) Pixel, loaded only after the visitor accepts.
 *
 * - Nothing is requested from Meta until consent is given; the choice is remembered in this browser.
 * - Only public pages are reported. Signed-in screens and pages whose address carries a private token
 *   (password reset, shared quotations, review invitations) never send anything.
 * - Meta's automatic collection of button text and page metadata is switched off, and so is its own
 *   tracking of page changes; page views are sent from here, for the pages listed below only.
 */

type Consent = 'granted' | 'denied' | null;
type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue: unknown[]; push: unknown; loaded: boolean; version: string; disablePushState: boolean };
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

const STORAGE_KEY = 'tibay:ads-consent';
const CHANGE_EVENT = 'tibay:ads-consent';

const PUBLIC_PATHS = /^\/(?:$|directory(?:\/|$)|pricing$|about$|contact$|community(?:\/|$)|p\/|register$|login$|privacy$|terms$)/;
const isPublicPath = (path: string) => PUBLIC_PATHS.test(path);

function readConsent(): Consent {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null; // storage blocked: ask again next time, never track without an answer
  }
}

export function setAdsConsent(value: Exclude<Consent, null>) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // The choice still applies to this page through the event below.
  }
  const fbq = (window as PixelWindow).fbq;
  if (value === 'denied') {
    fbq?.('consent', 'revoke');
    document.cookie = '_fbp=; path=/; max-age=0';
  } else fbq?.('consent', 'grant');
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
}

let override: Consent = null; // the answer given on this page when storage is unavailable
function subscribe(onChange: () => void) {
  const onEvent = (event: Event) => {
    override = (event as CustomEvent<Consent>).detail;
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onEvent);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onEvent);
    window.removeEventListener('storage', onChange);
  };
}

/** 'pending' while rendering on the server and during hydration, so nothing flashes or loads early. */
export function useAdsConsent(): Consent | 'pending' {
  return useSyncExternalStore<Consent | 'pending'>(
    subscribe,
    () => readConsent() ?? override,
    () => 'pending',
  );
}

function loadPixel(pixelId: string) {
  const w = window as PixelWindow;
  if (w.fbq) return;
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.queue = [];
  fbq.disablePushState = true;
  w.fbq = fbq;
  w._fbq = fbq;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);
  fbq('set', 'autoConfig', false, pixelId);
  fbq('init', pixelId);
}

/** Sends a standard Meta event (for example `Lead`). Does nothing unless the visitor accepted and the pixel is loaded. */
export function trackPixel(event: 'CompleteRegistration' | 'Lead') {
  if (readConsent() !== 'granted') return;
  (window as PixelWindow).fbq?.('track', event);
}

export type ConsentLabels = { message: string; accept: string; decline: string; privacy: string };

export function MetaPixel({ pixelId, labels }: { pixelId: string; labels: ConsentLabels }) {
  const pathname = usePathname();
  const consent = useAdsConsent();
  const allowed = isPublicPath(pathname);

  useEffect(() => {
    if (consent !== 'granted' || !allowed) return;
    loadPixel(pixelId);
    (window as PixelWindow).fbq?.('track', 'PageView');
  }, [consent, allowed, pathname, pixelId]);

  if (consent !== null || !allowed) return null;
  return (
    <section data-no-print aria-label="Advertising cookies" className="fixed inset-x-0 bottom-0 z-50 border-t bg-background shadow-float">
      <div className="container-page flex flex-col gap-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {labels.message}{' '}
          <Link href="/privacy#cookies" className="font-medium text-foreground underline underline-offset-4">
            {labels.privacy}
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => setAdsConsent('denied')}>
            {labels.decline}
          </Button>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => setAdsConsent('granted')}>
            {labels.accept}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** On the privacy page: shows the current choice and lets the visitor change it. */
export function AdsConsentControl() {
  const consent = useAdsConsent();
  if (consent === 'pending') return null;
  return (
    <p className="flex flex-wrap items-center gap-3">
      <span>{consent === 'granted' ? 'You have accepted the Meta Pixel on this browser.' : consent === 'denied' ? 'You have declined the Meta Pixel on this browser.' : 'You have not made a choice on this browser yet.'}</span>
      <Button size="sm" variant="outline" onClick={() => setAdsConsent(consent === 'granted' ? 'denied' : 'granted')}>
        {consent === 'granted' ? 'Turn it off' : 'Turn it on'}
      </Button>
    </p>
  );
}
