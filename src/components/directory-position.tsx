import { ListOrdered } from 'lucide-react';
import type { DirectoryPosition } from '@/server/stats';

/** One honest sentence about where the member's page is listed, and what Premium changes about that. */
export function positionText(position: DirectoryPosition, isPremium: boolean) {
  const list = position.province ? `professionals in ${position.province}` : 'professionals on Tibay PH';
  const place = position.total === 1 ? `Your page is the only one listed ${position.province ? `in ${position.province}` : 'on Tibay PH'} so far.` : `Your page is listed number ${position.position} of ${position.total} ${list}.`;
  if (isPremium) return { place, note: 'Premium keeps you ahead of every free page.' };
  if (position.premiumAhead > 0)
    return { place, note: `${position.premiumAhead} Premium ${position.premiumAhead === 1 ? 'page is' : 'pages are'} shown to clients before yours. Premium pages are always listed first.` };
  if (position.total > 1) return { place, note: `No Premium page is listed ${position.province ? `in ${position.province}` : 'here'} yet. Go Premium and yours is the first one clients see.` };
  return { place, note: 'Premium keeps your page first as more professionals join.' };
}

export function DirectoryPositionNote({ position, isPremium, className = '' }: { position: DirectoryPosition; isPremium: boolean; className?: string }) {
  const { place, note } = positionText(position, isPremium);
  return (
    <p className={`flex items-start gap-2.5 rounded-xl border bg-subtle p-4 text-sm leading-relaxed ${className}`}>
      <ListOrdered className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <span>
        <span className="font-medium">{place}</span> <span className="text-muted-foreground">{note}</span>
      </span>
    </p>
  );
}
