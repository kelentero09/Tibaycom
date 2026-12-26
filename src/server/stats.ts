import 'server-only';
import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import { currentDay, premiumSql } from './entitlements';
import { completePageSql } from './profiles';

const { profileStats, profiles, quotations } = schema;
const DAY_MS = 86_400_000;
export const STATS_WINDOW_DAYS = 30;
/** Daily rows older than this are deleted by the nightly job. The dashboard reads up to 24 months (a year and the year before). */
export const STATS_RETENTION_DAYS = 800;
/** The longest single stay that is believed; anything longer is a tab left open. */
export const MAX_STAY_SECONDS = 1800;

export type StatKind = (typeof schema.PROFILE_STAT_KINDS)[number];

/** Adds one to today's counter (Manila day). A single upsert, so concurrent visits are never lost. */
async function bump(profileId: string, kind: StatKind, amount = 1) {
  await getDb().run(sql`
    INSERT INTO profile_stats (profile_id, day, kind, count) VALUES (${profileId}, ${currentDay()}, ${kind}, ${amount})
    ON CONFLICT(profile_id, day, kind) DO UPDATE SET count = count + ${amount}`);
}

/** Counts a quotation request received through the page. Kept here so the total survives the inbox's 180-day retention. */
export const recordRequest = (profileId: string) => bump(profileId, 'request');

/**
 * Counts a page visit or a tap on a contact detail. Only public, active pages are counted, and never the owner
 * looking at their own page. Returns false when nothing was recorded.
 */
export async function recordProfileEvent(username: string, kind: 'view' | 'contact', viewerUserId: string | null) {
  const profile = await getDb()
    .select({ id: profiles.id, userId: profiles.userId })
    .from(profiles)
    .where(and(eq(profiles.username, username.toLowerCase()), eq(profiles.status, 'active'), eq(profiles.isPublished, true)))
    .get();
  if (!profile || profile.userId === viewerUserId) return false;
  await bump(profile.id, kind);
  return true;
}

/**
 * Adds time a visitor spent looking at a page. The browser reports it in pieces (each time the page is hidden), with
 * `first` set on the first piece of a visit so the number of timed visits is known and an average can be worked out.
 */
export async function recordStay(username: string, seconds: number, first: boolean, viewerUserId: string | null) {
  const profile = await getDb()
    .select({ id: profiles.id, userId: profiles.userId })
    .from(profiles)
    .where(and(eq(profiles.username, username.toLowerCase()), eq(profiles.status, 'active'), eq(profiles.isPublished, true)))
    .get();
  if (!profile || profile.userId === viewerUserId) return false;
  await bump(profile.id, 'stay_seconds', Math.min(MAX_STAY_SECONDS, Math.max(1, Math.round(seconds))));
  if (first) await bump(profile.id, 'stay_visits');
  return true;
}

/** Counts a client opening a shared quotation link (never the professional opening their own). */
export async function recordQuotationOpen(token: string, viewerUserId: string | null) {
  const row = await getDb()
    .select({ profileId: profiles.id, userId: quotations.userId })
    .from(quotations)
    .innerJoin(profiles, eq(profiles.userId, quotations.userId))
    .where(eq(quotations.shareToken, token))
    .get();
  if (!row || row.userId === viewerUserId) return false;
  await bump(row.profileId, 'quotation_open');
  // Also kept on the quotation itself, so its owner sees "opened" next to it.
  const { markQuotationViewed } = await import('./quotations');
  await markQuotationViewed(token);
  return true;
}

export type ProfileStats = Record<'views' | 'contacts' | 'quotationOpens' | 'requests', { current: number; previous: number }>;

/** Totals for the last 30 days and the 30 days before them, for the "how your page is doing" card. */
export async function getProfileStats(profileId: string, now = Date.now()): Promise<ProfileStats> {
  const db = getDb();
  // Days are text (YYYY-MM-DD) and sort correctly as strings. The window includes today.
  const currentFrom = currentDay(new Date(now - (STATS_WINDOW_DAYS - 1) * DAY_MS));
  const previousFrom = currentDay(new Date(now - (STATS_WINDOW_DAYS * 2 - 1) * DAY_MS));
  const rows = await db
    .select({
      kind: profileStats.kind,
      current: sql<number>`COALESCE(SUM(CASE WHEN ${profileStats.day} >= ${currentFrom} THEN ${profileStats.count} ELSE 0 END), 0)`,
      previous: sql<number>`COALESCE(SUM(CASE WHEN ${profileStats.day} < ${currentFrom} THEN ${profileStats.count} ELSE 0 END), 0)`,
    })
    .from(profileStats)
    .where(and(eq(profileStats.profileId, profileId), gte(profileStats.day, previousFrom)))
    .groupBy(profileStats.kind);
  const of = (kind: StatKind) => {
    const row = rows.find((r) => r.kind === kind);
    return { current: Number(row?.current ?? 0), previous: Number(row?.previous ?? 0) };
  };
  return {
    views: of('view'),
    contacts: of('contact'),
    quotationOpens: of('quotation_open'),
    requests: of('request'),
  };
}

export type DirectoryPosition = {
  /** 1 = the first page a client sees in this list. */
  position: number;
  /** Listed professionals in the same list. */
  total: number;
  /** Premium pages listed above this one (always 0 for the first Premium page). */
  premiumAhead: number;
  /** Premium pages in the list, including this one when it is Premium. */
  premiumTotal: number;
  /** The province the list is for, or null when the member has not set one (then it is the whole directory). */
  province: string | null;
};

type Listed = { id: string; userId: string; province: string; intent: string; status: string; isPublished: boolean; updatedAt: Date };

/**
 * Where a page stands in the directory for its province, using the directory's own order (Premium first, then
 * complete pages, then the most recently updated). Null when the page is not listed at all (hidden, suspended, or not a professional).
 */
export async function getDirectoryPosition(profile: Listed, isPremium: boolean): Promise<DirectoryPosition | null> {
  if (profile.status !== 'active' || !profile.isPublished || profile.intent === 'seeking_contractor') return null;
  const mine = isPremium ? 1 : 0;
  const updated = profile.updatedAt.getTime();
  const inProvince = profile.province ? sql`AND "profiles"."province" = ${profile.province}` : sql``;
  // Within a plan, complete pages are listed ahead of incomplete ones, then the most recently updated.
  const complete = Number((await getDb().get<{ c: number }>(sql`SELECT ${completePageSql} AS c FROM profiles WHERE "profiles"."id" = ${profile.id}`))?.c ?? 0);
  const later = sql`(complete > ${complete} OR (complete = ${complete} AND (updated_at > ${updated} OR (updated_at = ${updated} AND id > ${profile.id}))))`;
  const row = await getDb().get<{ total: number; premiumTotal: number; ahead: number; premiumAhead: number }>(sql`
    SELECT COUNT(*) AS total,
           COALESCE(SUM(prem), 0) AS premiumTotal,
           COALESCE(SUM(CASE WHEN id != ${profile.id} AND (prem > ${mine} OR (prem = ${mine} AND ${later})) THEN 1 ELSE 0 END), 0) AS ahead,
           COALESCE(SUM(CASE WHEN id != ${profile.id} AND prem = 1 AND (${mine} = 0 OR ${later}) THEN 1 ELSE 0 END), 0) AS premiumAhead
    FROM (
      SELECT "profiles"."id" AS id, "profiles"."updated_at" AS updated_at, ${premiumSql('profiles')} AS prem, ${completePageSql} AS complete
      FROM profiles
      WHERE "profiles"."status" = 'active' AND "profiles"."is_published" = 1 AND "profiles"."intent" != 'seeking_contractor' ${inProvince}
    )`);
  if (!row || !Number(row.total)) return null;
  return { position: Number(row.ahead) + 1, total: Number(row.total), premiumAhead: Number(row.premiumAhead), premiumTotal: Number(row.premiumTotal), province: profile.province || null };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-PH')} ${n === 1 ? one : many}`;

/**
 * Plain sentences about what a member's page did for them, for the renewal and expiry emails. Never throws: an email
 * about a payment must still be sent when these numbers cannot be read.
 */
export async function pageValueLines(userId: string, isPremium: boolean): Promise<string[]> {
  try {
    const profile = await getDb().select().from(profiles).where(eq(profiles.userId, userId)).get();
    if (!profile || profile.intent === 'seeking_contractor') return [];
    const [stats, position] = await Promise.all([getProfileStats(profile.id), getDirectoryPosition(profile, isPremium)]);
    const lines: string[] = [];
    if (stats.views.current > 0)
      lines.push(`In the last ${STATS_WINDOW_DAYS} days your page had ${plural(stats.views.current, 'visit')}, ${plural(stats.contacts.current, 'contact tap')} and ${plural(stats.requests.current, 'request')}.`);
    if (position) {
      const where = position.province ? `professionals in ${position.province}` : 'professionals';
      if (isPremium) lines.push(`With Premium your page is listed number ${position.position} of ${position.total} ${where}, ahead of every free page.`);
      else if (position.premiumAhead > 0) lines.push(`Your page is now listed number ${position.position} of ${position.total} ${where}, below ${plural(position.premiumAhead, 'Premium page')}.`);
    }
    return lines;
  } catch (error) {
    console.error('[stats] could not build page value lines', error);
    return [];
  }
}
