'use client';

import { useEffect } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { promptUpgrade } from '@/components/upgrade-prompt';
import { AnalyticsDashboard } from './analytics-dashboard';

/** Made-up figures drawn behind the padlock. A free member's real history is never sent to the browser. */
const SHAPE = [6, 9, 7, 12, 15, 11, 8, 10, 14, 13, 18, 21, 16, 12, 15, 19, 17, 24, 27, 20, 16, 19, 23, 22, 29, 33, 26, 21, 25, 31];
const SAMPLE = SHAPE.map((views, i) => ({
  key: `sample-${i}`,
  label: `${i + 1}`,
  title: `Day ${i + 1}`,
  views,
  contacts: Math.round(views / 4),
  requests: Math.round(views / 9),
  quotationOpens: Math.round(views / 7),
  staySeconds: views * (60 + (i % 5) * 12),
  stayVisits: views,
}));
type Totals = Omit<(typeof SAMPLE)[number], 'key' | 'label' | 'title'>;
const total = (scale: number) =>
  SAMPLE.reduce<Totals>(
    (sum, p) => ({
      views: sum.views + Math.round(p.views * scale),
      contacts: sum.contacts + Math.round(p.contacts * scale),
      requests: sum.requests + Math.round(p.requests * scale),
      quotationOpens: sum.quotationOpens + Math.round(p.quotationOpens * scale),
      staySeconds: sum.staySeconds + Math.round(p.staySeconds * scale),
      stayVisits: sum.stayVisits + Math.round(p.stayVisits * scale),
    }),
    { views: 0, contacts: 0, requests: 0, quotationOpens: 0, staySeconds: 0, stayVisits: 0 },
  );
const CURRENT = total(1);
const PREVIOUS = total(0.8);

type Props = { visits: number; days: number };

/**
 * What a free member sees on the Statistics page: the dashboard blurred behind a padlock, and the Premium prices in a
 * pop-up as soon as the page opens. Their own visit count is the one real number shown, so they know there is
 * something behind the lock.
 */
export function AnalyticsLocked({ visits, days }: Props) {
  useEffect(() => {
    // After the first paint, so the pop-up's listener in the site layout is ready and the lock is seen first.
    const timer = window.setTimeout(() => promptUpgrade('statistics'), 500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative min-w-0">
      <div inert aria-hidden className="pointer-events-none select-none opacity-70 blur-[6px]">
        <AnalyticsDashboard unit="day" periodLabel="Last 30 days" points={SAMPLE} current={CURRENT} previous={PREVIOUS} />
      </div>
      <div className="absolute inset-0 flex items-start justify-center px-4 pt-10 sm:pt-16">
        <section aria-labelledby="locked-title" className="grid w-full max-w-md justify-items-center gap-3 rounded-2xl border bg-background p-6 text-center shadow-lift">
          <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Lock className="size-6" aria-hidden />
          </span>
          <h2 id="locked-title" className="text-lg font-semibold">
            Statistics charts are part of Premium
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {visits > 0 ? (
              <>
                Your page had <span className="font-semibold text-foreground">{visits.toLocaleString('en-PH')}</span> {visits === 1 ? 'visit' : 'visits'} in the last {days} days. Unlock the charts to see which days clients look, how long they stay and what they do next.
              </>
            ) : (
              'See how many people visit your page each day, week, month and year, how long they stay and what they do next.'
            )}
          </p>
          <Button variant="accent" size="lg" className="mt-1" onClick={() => promptUpgrade('statistics')}>
            <Sparkles aria-hidden /> Unlock with Premium
          </Button>
        </section>
      </div>
    </div>
  );
}
