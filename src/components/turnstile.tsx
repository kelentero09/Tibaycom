'use client';

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Button } from './ui/button';

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<void> | null = null;

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('Turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** Shown by forms when someone submits before the check has produced a token. */
export const CAPTCHA_PENDING_MESSAGE = 'The security check has not finished yet. Wait a moment and try again — if it shows an error below the form, tap “Try again” there first.';

export type TurnstileHandle = { reset: () => void };
type Props = { siteKey: string; onToken: (token: string | null) => void; ref?: Ref<TurnstileHandle> };

/**
 * Cloudflare Turnstile widget. Tokens are single-use: call `reset()` after every submission attempt.
 * When the check cannot load (weak signal, a content blocker, some in-app browsers) the form would otherwise be a
 * dead end, so the failure is shown with a way to retry.
 */
export function Turnstile({ siteKey, onToken, ref }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    callback.current = onToken;
  });

  useImperativeHandle(ref, () => ({
    reset: () => {
      callback.current(null);
      window.turnstile?.reset(widgetId.current);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    const fail = () => {
      callback.current(null);
      if (!cancelled) setFailed(true);
    };
    loadScript()
      .then(() => {
        if (cancelled || !container.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(container.current, {
          sitekey: siteKey,
          callback: (token: string) => {
            setFailed(false);
            callback.current(token);
          },
          'expired-callback': () => callback.current(null),
          'error-callback': fail,
        });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
    };
  }, [siteKey, attempt]);

  return (
    <div role="group" aria-label="Security check" className="grid gap-2">
      <div ref={container} className="min-h-[65px]" />
      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
          <span>The security check could not load. Check your connection, or turn off any ad blocker for this page.</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
