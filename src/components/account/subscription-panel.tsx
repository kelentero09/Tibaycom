'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { formatPHP } from '@/lib/money';
import type { BillingInterval } from '@/lib/plans';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/dialog';
import { Alert } from '../ui/misc';
import { PaypalCheckout } from './paypal-subscribe';

type Props = {
  pricing: Record<BillingInterval, number>;
  isPremium: boolean;
  /** A PayPal subscription is charging this account automatically. */
  autoRenews: boolean;
  cancelAtPeriodEnd: boolean;
  userId: string;
  /** Null until PayPal is fully configured on the server. */
  paypal: { clientId: string; plans: Record<BillingInterval, string> } | null;
};

/** once = a single charge that never repeats; auto = a PayPal subscription the member has explicitly agreed to. */
type PayMode = 'once' | 'auto';

const radioCard = (selected: boolean) => `flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-4 has-[:focus-visible]:outline-2 ${selected ? 'border-primary ring-1 ring-primary' : ''}`;

/**
 * Pay / cancel controls. Nothing is ever charged automatically unless the member picks auto-renewal AND ticks the
 * consent box. Premium is only granted by the server after it confirms the payment with PayPal.
 */
export function SubscriptionPanel({ pricing, isPremium, autoRenews, cancelAtPeriodEnd, userId, paypal }: Props) {
  const router = useRouter();
  const [interval, setIntervalChoice] = useState<BillingInterval>('annual');
  const [payMode, setPayMode] = useState<PayMode>('once');
  const [consent, setConsent] = useState(false);
  const [extending, setExtending] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [updating, setUpdating] = useState(false);

  async function setCancel(cancel: boolean) {
    setUpdating(true);
    try {
      await api('/api/billing/cancel', { method: 'POST', body: { cancel } });
      toast.success(autoRenews ? 'Automatic renewal cancelled. You will not be charged again.' : cancel ? 'Reminders turned off' : 'Reminders turned back on');
      setConfirmCancel(false);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUpdating(false);
    }
  }

  const savings = pricing.monthly * 12 - pricing.annual;
  const options: { value: BillingInterval; label: string; price: number; note: string }[] = [
    { value: 'annual', label: '1 year', price: pricing.annual, note: savings > 0 ? `Save ${formatPHP(savings)} against 12 months` : 'Best value' },
    { value: 'monthly', label: '1 month', price: pricing.monthly, note: 'Pay month by month' },
  ];
  const chosen = options.find((option) => option.value === interval)!;
  const every = interval === 'annual' ? 'year' : 'month';
  // A member whose Premium is running can only add time with a one-time payment (switching to auto-renewal mid-period would charge them again today).
  const mode: PayMode = isPremium ? 'once' : payMode;
  const showCheckout = !isPremium || (extending && !autoRenews);

  return (
    <div className="grid gap-5">
      {showCheckout &&
        (paypal ? (
          <>
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-sm font-medium">{isPremium ? 'How much time do you want to add?' : 'Choose a period'}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {options.map((option) => (
                  <label key={option.value} className={radioCard(interval === option.value)}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name="interval" className="size-4 accent-[var(--color-primary)]" checked={interval === option.value} onChange={() => setIntervalChoice(option.value)} />
                      <span>
                        <span className="block font-medium">{option.label}</span>
                        <span className="block text-xs text-muted-foreground">{option.note}</span>
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatPHP(option.price)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {!isPremium && (
              <fieldset className="grid gap-3">
                <legend className="mb-1 text-sm font-medium">How do you want to pay?</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={radioCard(payMode === 'once')}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name="pay-mode" className="size-4 accent-[var(--color-primary)]" checked={payMode === 'once'} onChange={() => setPayMode('once')} />
                      <span>
                        <span className="block font-medium">Pay once</span>
                        <span className="block text-xs text-muted-foreground">No automatic charges. Renew yourself when you want to.</span>
                      </span>
                    </span>
                  </label>
                  <label className={radioCard(payMode === 'auto')}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name="pay-mode" className="size-4 accent-[var(--color-primary)]" checked={payMode === 'auto'} onChange={() => setPayMode('auto')} />
                      <span>
                        <span className="block font-medium">Renew automatically</span>
                        <span className="block text-xs text-muted-foreground">PayPal charges you every {every} until you cancel.</span>
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>
            )}

            {mode === 'once' ? (
              <>
                {/* Remounted per period so the button always pays for the period that is selected. */}
                <PaypalCheckout key={`once-${interval}`} mode="once" clientId={paypal.clientId} interval={interval} />
                <p className="text-xs text-muted-foreground">
                  Secure payment by PayPal. This is a single payment of {formatPHP(chosen.price)} for {chosen.label} of Premium. It does not renew and you will not be charged again unless you choose to pay.
                  {isPremium ? ' The new time is added after your current Premium ends.' : ' We will email you a reminder before it ends.'}
                </p>
              </>
            ) : (
              <>
                <label className="flex items-start gap-2.5 rounded-lg border bg-subtle p-4 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  <span>
                    I agree that PayPal will charge me <span className="font-semibold">{formatPHP(chosen.price)}</span> now and again every {every}, automatically, until I cancel. I can cancel any time from this page or my PayPal account.
                  </span>
                </label>
                {consent ? (
                  <PaypalCheckout key={`auto-${interval}`} mode="auto" clientId={paypal.clientId} planId={paypal.plans[interval]} userId={userId} />
                ) : (
                  <p className="text-sm text-muted-foreground">Tick the box above to continue. Without your agreement, nothing is charged automatically.</p>
                )}
              </>
            )}
          </>
        ) : (
          <Alert variant="warning">Online payment is not available right now. Please try again later or contact support.</Alert>
        ))}

      {isPremium && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {autoRenews
              ? 'Cancelling stops future PayPal charges. You keep Premium until the end of the period you already paid for.'
              : cancelAtPeriodEnd
                ? 'You will not be charged again. Reminders are off for this Premium period.'
                : 'You will not be charged again unless you choose to pay. We will email you before this Premium period ends.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {!autoRenews && !extending && (
              <Button variant="outline" size="sm" onClick={() => setExtending(true)}>
                Extend Premium
              </Button>
            )}
            {autoRenews ? (
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmCancel(true)}>
                Cancel automatic renewal
              </Button>
            ) : cancelAtPeriodEnd ? (
              <Button variant="ghost" size="sm" loading={updating} onClick={() => void setCancel(false)}>
                Remind me before it ends
              </Button>
            ) : (
              <Button variant="ghost" size="sm" loading={updating} onClick={() => void setCancel(true)}>
                Turn off the reminder
              </Button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel automatic renewal?"
        description="PayPal will not charge you again. You keep Premium until the end of the period you already paid for; after that your account returns to the Free plan unless you pay again. Projects and photos above the Free limits are hidden, not deleted."
        confirmLabel="Cancel automatic renewal"
        loading={updating}
        onConfirm={() => setCancel(true)}
      />
    </div>
  );
}
