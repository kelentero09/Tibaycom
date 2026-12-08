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
import { PaypalSubscribe } from './paypal-subscribe';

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

/**
 * Subscribe / cancel controls. Premium is only ever granted by the server after it confirms the payment
 * with PayPal — approving in the PayPal window does nothing by itself.
 */
export function SubscriptionPanel({ pricing, isPremium, autoRenews, cancelAtPeriodEnd, userId, paypal }: Props) {
  const router = useRouter();
  const [interval, setIntervalChoice] = useState<BillingInterval>('annual');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [updating, setUpdating] = useState(false);

  async function setCancel(cancel: boolean) {
    setUpdating(true);
    try {
      await api('/api/billing/cancel', { method: 'POST', body: { cancel } });
      toast.success(autoRenews ? 'Subscription cancelled. You will not be charged again.' : cancel ? 'Reminders turned off' : 'Reminders turned back on');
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
    { value: 'annual', label: 'Yearly', price: pricing.annual, note: savings > 0 ? `Save ${formatPHP(savings)} a year` : 'Best value' },
    { value: 'monthly', label: 'Monthly', price: pricing.monthly, note: 'Billed every month' },
  ];
  const chosen = options.find((option) => option.value === interval)!;

  return (
    <div className="grid gap-5">
      {!isPremium &&
        (paypal ? (
          <>
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-sm font-medium">Choose a plan</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {options.map((option) => (
                  <label key={option.value} className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-4 has-[:focus-visible]:outline-2 ${interval === option.value ? 'border-primary ring-1 ring-primary' : ''}`}>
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
            {/* Remounted per plan so the button always subscribes to the plan that is selected. */}
            <PaypalSubscribe key={interval} clientId={paypal.clientId} planId={paypal.plans[interval]} userId={userId} />
            <p className="text-xs text-muted-foreground">
              Secure payment by PayPal. You will be charged {formatPHP(chosen.price)} now and then every {interval === 'annual' ? 'year' : 'month'} until you cancel. Cancel any time from this page or your PayPal account.
            </p>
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
                ? 'This Premium period will not renew. You can subscribe again after it ends.'
                : 'We will email you before this Premium period ends.'}
          </p>
          {autoRenews ? (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmCancel(true)}>
              Cancel subscription
            </Button>
          ) : cancelAtPeriodEnd ? (
            <Button variant="outline" size="sm" loading={updating} onClick={() => void setCancel(false)}>
              Remind me before it ends
            </Button>
          ) : (
            <Button variant="ghost" size="sm" loading={updating} onClick={() => void setCancel(true)}>
              Turn off the reminder
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel Premium?"
        description="PayPal will not charge you again. You keep Premium until the end of the period you already paid for; after that your account returns to the Free plan. Projects and photos above the Free limits are hidden, not deleted."
        confirmLabel="Cancel subscription"
        loading={updating}
        onConfirm={() => setCancel(true)}
      />
    </div>
  );
}
