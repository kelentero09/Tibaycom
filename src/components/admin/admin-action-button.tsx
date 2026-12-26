'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { Button } from '../ui/button';

type Props = { action: string; body: Record<string, string | number>; label: string; done: string; variant?: 'primary' | 'outline' };

/** One administrative action as a button on a detail page (posted to /api/admin/actions/{action}, audited on the server). */
export function AdminActionButton({ action, body, label, done, variant = 'primary' }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await api(`/api/admin/actions/${action}`, { method: 'POST', body });
      toast.success(done);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant={variant} size="sm" loading={busy} onClick={() => void run()}>
      {label}
    </Button>
  );
}
