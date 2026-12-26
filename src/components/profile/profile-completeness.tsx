import Link from 'next/link';
import { Circle } from 'lucide-react';
import type { CompletenessStep } from '@/lib/completeness';

type Props = { percent: number; missing: CompletenessStep[]; className?: string };

/** Shown only to the owner while something is missing: how complete the page is and exactly what to add next. */
export function ProfileCompleteness({ percent, missing, className }: Props) {
  if (missing.length === 0) return null;
  return (
    <section className={`grid gap-3 rounded-xl border bg-background p-4 shadow-card ${className ?? ''}`} aria-label="Page completeness" data-no-print>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">Your page is {percent}% complete</p>
        <p className="text-xs text-muted-foreground">Complete pages get more requests</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Page completeness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${percent}%` }} />
      </div>
      <ul className="grid gap-1 text-sm">
        {missing.map((step) => (
          <li key={step.key}>
            <Link href={step.href} scroll={step.href.includes('#')} className="flex min-h-9 items-center gap-2.5 rounded-md px-1 text-foreground underline-offset-4 hover:bg-muted hover:underline">
              <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {step.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
