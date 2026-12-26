'use client';

import { useState } from 'react';
import { Check, Copy, Gift, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';

type Props = { url: string; rewardDays: number; invited: number; completed: number };

/** A member's personal invite link. Each builder who joins through it and completes their page earns the member Premium time. */
export function InviteCard({ url, rewardDays, invited, completed }: Props) {
  const [copied, setCopied] = useState(false);
  const message = 'I use Tibay PH for my page and quotations. It is free for builders:';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy the link.');
    }
  }
  async function share() {
    if (navigator.share) await navigator.share({ title: 'Tibay PH', text: message, url }).catch(() => undefined);
    else await copy();
  }

  return (
    <section className="grid grid-cols-1 gap-3 rounded-xl border bg-background p-4 shadow-card" aria-labelledby="invite-title">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Gift className="size-4" aria-hidden />
        </span>
        <div className="grid gap-0.5">
          <h2 id="invite-title" className="font-semibold">
            Invite a builder, get {rewardDays} days of Premium
          </h2>
          <p className="text-sm text-muted-foreground">Send your link to a contractor, foreman or skilled worker you know. When they join and complete their page, {rewardDays} days of Premium are added to your account.</p>
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-md border bg-subtle p-2 pl-3 text-sm">
        <span className="min-w-0 flex-1 truncate">{url.replace(/^https?:\/\//, '')}</span>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void share()}>
        <Share2 aria-hidden /> Send invite
      </Button>
      {invited > 0 && (
        <p className="text-xs text-muted-foreground">
          {invited} {invited === 1 ? 'builder has' : 'builders have'} joined from your link · {completed} completed their page
        </p>
      )}
    </section>
  );
}
