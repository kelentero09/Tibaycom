'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Link2Off, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/dialog';

type Locked = { id: string; number: string; clientName: string };

/**
 * Older quotations a Free plan can no longer open, but whose client link still works. A member must always be able
 * to withdraw a document they sent, so these two actions do not depend on the plan.
 */
export function LockedSharedQuotations({ items }: { items: Locked[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Locked | null>(null);

  async function turnOff(item: Locked) {
    setBusy(item.id);
    try {
      await api(`/api/quotations/${item.id}/share`, { method: 'POST', body: { enabled: false }, upgradeReason: false });
      toast.success(`The client link for ${item.number} no longer works`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(toDelete.id);
    try {
      await api(`/api/quotations/${toDelete.id}`, { method: 'DELETE', upgradeReason: false });
      toast.success(`${toDelete.number} deleted`);
      setToDelete(null);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (!items.length) return null;
  return (
    <section aria-labelledby="locked-shared-heading" className="grid gap-3 rounded-xl border bg-background p-4 shadow-card">
      <div className="grid gap-1">
        <h2 id="locked-shared-heading" className="font-sans text-base font-semibold tracking-normal">
          Older quotations your clients can still open
        </h2>
        <p className="text-sm text-muted-foreground">These are from earlier months, so the Free plan cannot reopen them — but the links you sent still work. You can switch a link off or delete the quotation here.</p>
      </div>
      <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
            <p className="min-w-0 text-sm">
              <span className="font-medium break-words">{item.clientName}</span> <span className="text-muted-foreground">· {item.number}</span>
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" loading={busy === item.id} onClick={() => void turnOff(item)}>
                <Link2Off aria-hidden /> Turn off link
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive" disabled={busy === item.id} onClick={() => setToDelete(item)} aria-label={`Delete ${item.number}`}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete ${toDelete?.number ?? 'this quotation'}?`}
        description="The quotation and its client link are removed for good."
        confirmLabel="Delete quotation"
        loading={busy !== null}
        onConfirm={remove}
      />
    </section>
  );
}
