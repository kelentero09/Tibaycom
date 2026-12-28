'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { Button } from '../ui/button';

/** Removes the sample members for good. Asks twice, because it cannot be undone from the dashboard. */
export function RemoveDemoButton({ count }: { count: number }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await api('/api/admin/actions/demo.remove', { method: 'POST', body: {} });
      toast.success('Sample data removed. Only real members are left.');
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }
  if (!confirming)
    return (
      <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 aria-hidden /> Remove sample data
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="destructive" size="sm" loading={busy} onClick={() => void remove()}>
        Yes, remove {count.toLocaleString('en-PH')} sample members
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </div>
  );
}
