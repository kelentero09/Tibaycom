'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api-client';
import { Button } from '../ui/button';
import { Field, Input } from '../ui/form';
import { FormError } from '../ui/form-error';

type Accepted = { acceptedAt: number; acceptedName: string };
type Props = { token: string; businessName: string; defaultName: string; expired: boolean; initial: Accepted | null };

const formatDate = (ms: number) => new Date(ms).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });

/** On the client's link: one button to tell the professional "yes, go ahead". Not shown on print or in the PDF. */
export function AcceptQuotation({ token, businessName, defaultName, expired, initial }: Props) {
  const [accepted, setAccepted] = useState(initial);
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function accept(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setAccepted(await api<Accepted>(`/api/q/${token}/accept`, { method: 'POST', body: { name } }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (accepted)
    return (
      <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft p-4 text-success" role="status" data-no-print>
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p className="text-sm leading-relaxed">
          <span className="font-semibold">Accepted by {accepted.acceptedName}</span> on {formatDate(accepted.acceptedAt)}. {businessName} has been told and will contact you about the next steps.
        </p>
      </div>
    );

  if (expired)
    return (
      <p className="rounded-xl border bg-background p-4 text-sm text-muted-foreground" data-no-print>
        This quotation is past its validity date. Contact {businessName} for an updated quotation.
      </p>
    );

  return (
    <form onSubmit={accept} className="grid gap-3 rounded-xl border bg-background p-4 shadow-card" data-no-print noValidate>
      <div className="grid gap-1">
        <p className="font-semibold">Happy with this quotation?</p>
        <p className="text-sm text-muted-foreground">Accepting tells {businessName} that you agree to it and want to go ahead. It is not a payment, and nothing is charged.</p>
      </div>
      <FormError message={error} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Your name" htmlFor="accept-name" required>
            <Input id="accept-name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Button type="submit" variant="accent" size="lg" loading={busy}>
          <CheckCircle2 aria-hidden /> Accept quotation
        </Button>
      </div>
    </form>
  );
}
