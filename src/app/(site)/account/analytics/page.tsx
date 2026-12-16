import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChartNoAxesColumn } from 'lucide-react';
import { AnalyticsDashboard } from '@/components/account/analytics-dashboard';
import { AnalyticsLocked } from '@/components/account/analytics-locked';
import { DirectoryPositionNote } from '@/components/directory-position';
import { Button } from '@/components/ui/button';
import { EmptyState, PageHeader } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { getAnalytics, isAnalyticsRange, type AnalyticsRange } from '@/server/analytics';
import { requireUser } from '@/server/auth';
import { getEntitlements } from '@/server/entitlements';
import { getProfileByUserId } from '@/server/profiles';
import { getDirectoryPosition, getProfileStats, STATS_WINDOW_DAYS } from '@/server/stats';

export const metadata: Metadata = { title: 'Statistics', robots: { index: false } };

const RANGES: { value: AnalyticsRange; label: string; period: string }[] = [
  { value: '7d', label: '7 days', period: 'Last 7 days' },
  { value: '30d', label: '30 days', period: 'Last 30 days' },
  { value: '3m', label: '3 months', period: 'Last 13 weeks' },
  { value: '12m', label: '12 months', period: 'Last 12 months' },
];

type Props = { searchParams: Promise<{ range?: string }> };

export default async function AnalyticsPage({ searchParams }: Props) {
  const user = await requireUser('/account/analytics');
  const profile = await getProfileByUserId(user.id);
  if (!profile) redirect('/onboarding');
  const params = await searchParams;
  const range = RANGES.find((r) => r.value === (isAnalyticsRange(params.range) ? params.range : '30d'))!;

  // Only professionals have a public page that clients look for; a homeowner has nothing to measure.
  if (profile.intent === 'seeking_contractor')
    return (
      <div className="container-page grid max-w-5xl gap-6 py-8">
        <PageHeader title="Statistics" />
        <EmptyState icon={<ChartNoAxesColumn />} title="Statistics are for professional pages" description="Visits, requests and time on page are shown to contractors, professionals and skilled workers who are listed in the directory." />
      </div>
    );

  const entitlements = await getEntitlements(user.id);
  const isPremium = entitlements.plan === 'premium';
  // The charts are a Premium feature. A free member gets the padlock and the prices; their history stays on the server.
  if (!isPremium) {
    const stats = await getProfileStats(profile.id);
    return (
      <div className="container-page grid max-w-5xl gap-6 py-8">
        <PageHeader title="Statistics" description="How many people look at your page, how long they stay and what they do next." />
        <AnalyticsLocked visits={stats.views.current} days={STATS_WINDOW_DAYS} />
      </div>
    );
  }

  const [analytics, position] = await Promise.all([getAnalytics(profile.id, range.value), getDirectoryPosition(profile, isPremium)]);

  return (
    <div className="container-page grid max-w-5xl gap-6 py-8">
      <PageHeader
        title="Statistics"
        description="How many people look at your page, how long they stay and what they do next."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/p/${profile.username}`}>Open my page</Link>
          </Button>
        }
      />

      <nav aria-label="Period" className="flex w-full min-w-0 gap-1 overflow-x-auto rounded-lg border bg-subtle p-1 sm:w-fit">
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={r.value === '30d' ? '/account/analytics' : `/account/analytics?range=${r.value}`}
            aria-current={r.value === range.value ? 'page' : undefined}
            // Changing the period keeps the reader where they are instead of jumping to the top.
            scroll={false}
            className={cn('inline-flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-md px-1.5 text-sm font-medium min-[360px]:px-3.5 sm:flex-none', r.value === range.value ? 'bg-background text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground')}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      {!profile.isPublished && <p className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">Your page is hidden, so nobody can find it and nothing is counted. Turn on “Show my profile publicly” in Edit profile.</p>}

      <AnalyticsDashboard unit={analytics.unit} periodLabel={range.period} points={analytics.points} current={analytics.current} previous={analytics.previous} />

      {position && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <DirectoryPositionNote position={position} isPremium={isPremium} className="flex-1" />
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        A visit is counted once per visitor in each browsing session; your own visits are not counted. Time on page counts only while your page is on the visitor’s screen. Each figure is compared with the same length of time just before. Days follow Philippine time.
      </p>
    </div>
  );
}
