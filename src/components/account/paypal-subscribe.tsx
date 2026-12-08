'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { Alert } from '../ui/misc';

type PaypalButtons = { render: (target: HTMLElement) => Promise<void>; close: () => Promise<void> };
type PaypalSdk = {
  Buttons: (options: {
    style?: Record<string, string>;
    createSubscription: (data: unknown, actions: { subscription: { create: (input: { plan_id: string; custom_id: string }) => Promise<string> } }) => Promise<string>;
    onApprove: (data: { subscriptionID?: string | null }) => void | Promise<void>;
    onError?: (error: unknown) => void;
  }) => PaypalButtons;
};
declare global {
  interface Window {
    paypal?: PaypalSdk;
  }
}

let sdk: Promise<void> | null = null;
function loadSdk(clientId: string) {
  if (window.paypal) return Promise.resolve();
  sdk ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&vault=true&intent=subscription`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdk = null;
      script.remove();
      reject(new Error('PayPal failed to load'));
    };
    document.head.appendChild(script);
  });
  return sdk;
}

type Props = { clientId: string; planId: string; userId: string };

/**
 * PayPal's Subscribe button for one plan. Approval in the PayPal window grants nothing by itself:
 * the server asks PayPal about the subscription and only then turns Premium on.
 */
export function PaypalSubscribe({ clientId, planId, userId }: Props) {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable' | 'confirming' | 'pending'>('loading');

  useEffect(() => {
    let disposed = false;
    let buttons: PaypalButtons | undefined;

    async function confirm(subscriptionId: string) {
      setPhase('confirming');
      // PayPal can take a few seconds to show the first charge; the webhook finishes the job if we stop waiting.
      for (let attempt = 0; attempt < 8 && !disposed; attempt++) {
        try {
          const { status } = await api<{ status: string }>('/api/billing/paypal/activate', { method: 'POST', body: { subscriptionId } });
          if (status === 'active') {
            toast.success('Payment confirmed. Premium is now active — thank you!');
            router.refresh();
            return;
          }
        } catch (err) {
          toast.error(errorMessage(err));
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      if (!disposed) setPhase('pending');
    }

    loadSdk(clientId)
      .then(async () => {
        if (disposed || !container.current || !window.paypal) return;
        buttons = window.paypal.Buttons({
          style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'subscribe' },
          // custom_id ties the PayPal subscription to this account; the server refuses to activate it for anyone else.
          createSubscription: (_data, actions) => actions.subscription.create({ plan_id: planId, custom_id: userId }),
          onApprove: (data) => {
            if (data.subscriptionID) void confirm(data.subscriptionID);
          },
          onError: () => toast.error('PayPal could not complete the payment. You have not been charged — please try again.'),
        });
        await buttons.render(container.current);
        if (!disposed) setPhase('ready');
      })
      .catch(() => {
        if (!disposed) setPhase('unavailable');
      });

    return () => {
      disposed = true;
      void buttons?.close().catch(() => undefined);
    };
  }, [clientId, planId, userId, router]);

  if (phase === 'confirming')
    return (
      <Alert>
        <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden /> Confirming your payment with PayPal…
      </Alert>
    );
  if (phase === 'pending') return <Alert variant="warning">We have not received confirmation of your payment yet. If you completed it, Premium will activate automatically within a few minutes — you can safely leave this page.</Alert>;

  return (
    <div className="grid gap-2">
      {phase === 'loading' && (
        <p className="text-sm text-muted-foreground">
          <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden /> Loading PayPal…
        </p>
      )}
      {phase === 'unavailable' && <Alert variant="warning">PayPal could not be loaded. Check your connection or ad blocker, then reload this page.</Alert>}
      {/* PayPal renders its own (white-background) button frame here. */}
      <div ref={container} className="min-h-12 max-w-md" />
    </div>
  );
}
