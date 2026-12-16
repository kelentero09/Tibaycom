import 'server-only';
import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import { currentDay } from './entitlements';
import type { StatKind } from './stats';

const { profileStats } = schema;
const DAY_MS = 86_400_000;

export const ANALYTICS_RANGES = ['7d', '30d', '3m', '12m'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];
export const isAnalyticsRange = (value: unknown): value is AnalyticsRange => ANALYTICS_RANGES.includes(value as AnalyticsRange);

export type AnalyticsCounts = { views: number; contacts: number; requests: number; quotationOpens: number; staySeconds: number; stayVisits: number };
export type AnalyticsPoint = AnalyticsCounts & {
  /** First day of the period (YYYY-MM-DD), or the month (YYYY-MM). */
  key: string;
  /** Short axis label, e.g. "Dec 16" or "Dec". */
  label: string;
  /** Full label for tooltips and the table, e.g. "Tue, Dec 16", "Dec 10 – Dec 16" or "December 2026". */
  title: string;
};
export type Analytics = { range: AnalyticsRange; unit: 'day' | 'week' | 'month'; points: AnalyticsPoint[]; current: AnalyticsCounts; previous: AnalyticsCounts };

const KIND_FIELD: Record<StatKind, keyof AnalyticsCounts> = { view: 'views', contact: 'contacts', request: 'requests', quotation_open: 'quotationOpens', stay_seconds: 'staySeconds', stay_visits: 'stayVisits' };
const emptyCounts = (): AnalyticsCounts => ({ views: 0, contacts: 0, requests: 0, quotationOpens: 0, staySeconds: 0, stayVisits: 0 });

/** Midnight UTC of a stored day, used only for formatting and day arithmetic (a stored day has no time zone left in it). */
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const shiftDay = (day: string, days: number) => new Date(dayDate(day).getTime() + days * DAY_MS).toISOString().slice(0, 10);
const fmt = (day: string, options: Intl.DateTimeFormatOptions) => dayDate(day).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
/** YYYY-MM `months` months away from the given YYYY-MM. */
function shiftMonth(month: string, months: number) {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, m - 1 + months, 1)).toISOString().slice(0, 7);
}

/** Average seconds a visitor kept the page on screen, or null when no visit has been timed. */
export const averageStay = (counts: Pick<AnalyticsCounts, 'staySeconds' | 'stayVisits'>) => (counts.stayVisits > 0 ? Math.round(counts.staySeconds / counts.stayVisits) : null);

/**
 * Everything the member's dashboard draws: one point per day (last 7 or 30 days), per week (last 13 weeks) or per
 * month (last 12 months, the current one to date), plus totals for the period and for the equal period before it.
 * Days are Philippine days. Periods with nothing recorded are present as zeros, so the chart has no holes.
 */
export async function getAnalytics(profileId: string, range: AnalyticsRange, now = Date.now()): Promise<Analytics> {
  const today = currentDay(new Date(now));
  const byMonth = range === '12m';
  const span = range === '7d' ? 7 : range === '30d' ? 30 : 91;
  const unit = byMonth ? 'month' : range === '3m' ? 'week' : 'day';
  // First key of the current period and of the period before it.
  const currentFrom = byMonth ? shiftMonth(today.slice(0, 7), -11) : shiftDay(today, -(span - 1));
  const previousFrom = byMonth ? shiftMonth(currentFrom, -12) : shiftDay(currentFrom, -span);
  const bucket = byMonth ? sql`substr(${profileStats.day}, 1, 7)` : sql`${profileStats.day}`;
  const rows = await getDb()
    .select({ key: sql<string>`${bucket}`, kind: profileStats.kind, total: sql<number>`SUM(${profileStats.count})` })
    .from(profileStats)
    // A month key ('2026-01') sorts before every day in that month ('2026-01-01'), so one comparison serves both.
    .where(and(eq(profileStats.profileId, profileId), gte(profileStats.day, previousFrom)))
    .groupBy(sql`1`, profileStats.kind);

  const points: AnalyticsPoint[] = [];
  const short = { month: 'short', day: 'numeric' } as const;
  if (byMonth) {
    for (let i = 0; i < 12; i++) {
      const key = shiftMonth(currentFrom, i);
      points.push({ key, label: fmt(`${key}-01`, { month: 'short' }), title: fmt(`${key}-01`, { month: 'long', year: 'numeric' }), ...emptyCounts() });
    }
  } else if (unit === 'week') {
    for (let i = 0; i < 13; i++) {
      const key = shiftDay(currentFrom, i * 7);
      points.push({ key, label: fmt(key, short), title: `${fmt(key, short)} – ${fmt(shiftDay(key, 6), short)}`, ...emptyCounts() });
    }
  } else {
    for (let i = 0; i < span; i++) {
      const key = shiftDay(currentFrom, i);
      points.push({ key, label: fmt(key, short), title: fmt(key, { weekday: 'short', ...short }), ...emptyCounts() });
    }
  }

  const current = emptyCounts();
  const previous = emptyCounts();
  const last = byMonth ? today.slice(0, 7) : today;
  const start = byMonth ? 0 : dayDate(currentFrom).getTime();
  for (const row of rows) {
    const field = KIND_FIELD[row.kind];
    const amount = Number(row.total);
    if (row.key < currentFrom) {
      previous[field] += amount;
      continue;
    }
    if (row.key > last) continue;
    current[field] += amount;
    const index = byMonth ? points.findIndex((p) => p.key === row.key) : Math.floor((dayDate(row.key).getTime() - start) / ((unit === 'week' ? 7 : 1) * DAY_MS));
    const point = points[index];
    if (point) point[field] += amount;
  }
  return { range, unit, points, current, previous };
}
