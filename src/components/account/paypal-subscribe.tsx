'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import type { BillingInterval } from '@/lib/plans';
import { Alert } from '../ui/misc';

type PaypalButtons = { render: (target: HTMLElement) => Promise<void>; close: () => Promise<void> };
type PaypalSdk = {
  Buttons: (options: {
    style?: Record<string, string>;
    createSubscription?: (data: unknown, actions: { subscription: { create: (input: { plan_id: string; custom_id: string }) => Promise<string> } }) => Promise<string>;
    createOrder?: () => Promise<string>;
    onApprove: (data: { subscriptionID?: string | null; orderID?: string | null }) => void | Promise<void>;
    onError?: (error: unknown) => void;
  }) => PaypalButtons;
};

/**
 * PayPal's script is built for ONE kind of payment per load (a single charge, or a subscription), so each kind is
 * loaded once under its own global name and the two can sit on the same page.
 */
const SDK = {
  once: { namespace: 'paypalOnce', query: 'intent=capture&currency=PHP' },
  auto: { namespace: 'paypalAuto', query: 'vault=true&intent=subscription' },
} as const;
type Kind = keyof typeof SDK;

const getSdk = (kind: Kind) => (window as unknown as Record<string, PaypalSdk | undefined>)[SDK[kind].namespace];
const loading: Partial<Record<Kind, Promise<void>>> = {};
function loadSdk(kind: Kind, clientId: string) {
  if (getSdk(kind)) return Promise.resolve();
  loading[kind] ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&${SDK[kind].query}`;
    script.dataset.namespace = SDK[kind].namespace;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      delete loading[kind];
      script.remove();
      reject(new Error('PayPal failed to load'));
    };
    document.head.appendChild(script);
  });
  return loading[kind];
}

type Props = { clientId: string } & (
  | { mode: 'once'; interval: BillingInterval }
  /** `planId` is the PayPal billing plan; `userId` ties the subscription to this account. */
  | { mode: 'auto'; planId: string; userId: string }
);

/**
 * PayPal's button, for either a one-time payment (`once`: one charge, never repeated) or an auto-renewing
 * subscription (`auto`). Approval in the PayPal window grants nothing by itself: the server confirms the payment
 * with PayPal and only then turns Premium on.
 */
export function PaypalCheckout(props: Props) {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable' | 'confirming' | 'pending'>('loading');
  const { clientId, mode } = props;
  const interval = props.mode === 'once' ? props.interval : null;
  const planId = props.mode === 'auto' ? props.planId : null;
  const userId = props.mode === 'auto' ? props.userId : null;

  useEffect(() => {
    let disposed = false;
    let buttons: PaypalButtons | undefined;

    async function confirm(path: string, body: Record<string, string>) {
      setPhase('confirming');
      // PayPal can take a few seconds to show the charge; the webhook finishes the job if we stop waiting.
      for (let attempt = 0; attempt < 8 && !disposed; attempt++) {
        try {
          const { status } = await api<{ status: string }>(path, { method: 'POST', body });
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

    loadSdk(mode, clientId)
      .then(async () => {
        const paypal = getSdk(mode);
        if (disposed || !container.current || !paypal) return;
        const onError = () => toast.error('PayPal could not complete the payment. You have not been charged — please try again.');
        buttons =
          mode === 'once'
            ? paypal.Buttons({
                style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'pay' },
                // The server creates the order, so the price is the server's — the browser only names the period.
                createOrder: async () => (await api<{ orderId: string }>('/api/billing/paypal/order', { method: 'POST', body: { interval } })).orderId,
                onApprove: (data) => {
                  if (data.orderID) void confirm('/api/billing/paypal/capture', { orderId: data.orderID });
                },
                onError,
              })
            : paypal.Buttons({
                style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'subscribe' },
                // custom_id ties the PayPal subscription to this account; the server refuses to activate it for anyone else.
                createSubscription: (_data, actions) => actions.subscription.create({ plan_id: planId!, custom_id: userId! }),
                onApprove: (data) => {
                  if (data.subscriptionID) void confirm('/api/billing/paypal/activate', { subscriptionId: data.subscriptionID });
                },
                onError,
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
  }, [clientId, mode, interval, planId, userId, router]);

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
