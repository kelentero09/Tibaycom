import 'server-only';
import { and, asc, eq, gte, isNull, lt, ne, sql } from 'drizzle-orm';
import { isProfessionalIntent, type Intent } from '@/lib/vocabulary';
import { profileCompleteness } from '@/lib/completeness';
import { getDb, getEnv, schema } from './db';
import { sendEmail } from './email';
import { currentPeriod, isSubscriptionActive } from './entitlements';
import { getDirectoryPosition, getProfileStats, STATS_WINDOW_DAYS } from './stats';

const { profiles, user: users } = schema;
const DAY_MS = 86_400_000;

/** The reminder goes to pages that are a few days old and still missing something; older ones are left alone. */
const NUDGE_AFTER_DAYS = 3;
const NUDGE_UNTIL_DAYS = 30;
/** Daily caps keep these optional emails far inside the mail provider's daily allowance, leaving room for service emails. */
const NUDGES_PER_DAY = 20;
const DIGESTS_PER_DAY = 40;
/** A page must have existed this long before a monthly summary says anything useful. */
const DIGEST_MIN_AGE_DAYS = 14;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-PH')} ${n === 1 ? one : many}`;
const optOutLine = 'You are receiving this because tips and the monthly summary are switched on for your page. You can switch them off any time in Edit profile.';

/** Sent once, right after a member creates their page. */
export async function sendWelcomeEmail(account: { email: string; name: string }, profile: { username: string; intent: Intent }) {
  const site = getEnv().PUBLIC_SITE_URL;
  const firstName = account.name.trim().split(/\s+/)[0] || 'there';
  if (!isProfessionalIntent(profile.intent)) {
    return sendEmail({
      to: account.email,
      subject: 'Welcome to Tibay PH',
      heading: `Welcome, ${firstName}!`,
      paragraphs: ['Your account is ready. Browse contractors, architects, engineers and skilled workers near you, look at their finished projects, and send a quotation request to the ones you like — it is free.'],
      action: { label: 'Find a professional', url: `${site}/directory` },
    });
  }
  return sendEmail({
    to: account.email,
    subject: 'Your Tibay PH page is live — 3 things to do next',
    heading: `Welcome, ${firstName}! Your page is live.`,
    paragraphs: [
      `Your page is at ${site}/p/${profile.username}. Clients decide in seconds, so do these three things today:`,
      '1. Add a profile photo or logo, and a few sentences about your work.\n2. Add your first project with photos — pages with projects get far more requests.\n3. Share your link or QR code on Facebook, your calling card and your vehicle.',
      'When a client asks for a price, answer with a quotation from Tibay PH: totals, discount and VAT are computed for you, and you can send it as a link or a PDF.',
    ],
    action: { label: 'Finish my page', url: `${site}/p/${profile.username}` },
  });
}

/** One reminder, a few days after sign-up, to professionals whose page is still missing the basics. */
async function sendProfileNudges(now: number) {
  const db = getDb();
  const site = getEnv().PUBLIC_SITE_URL;
  const due = await db
    .select({ profile: profiles, email: users.email, projectsWithPhotos: sql<number>`(SELECT COUNT(DISTINCT project_id) FROM project_photos WHERE profile_id = "profiles"."id")` })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(
      and(
        eq(profiles.status, 'active'),
        eq(profiles.emailUpdates, true),
        ne(profiles.intent, 'seeking_contractor'),
        isNull(profiles.nudgeSentAt),
        lt(profiles.createdAt, new Date(now - NUDGE_AFTER_DAYS * DAY_MS)),
        gte(profiles.createdAt, new Date(now - NUDGE_UNTIL_DAYS * DAY_MS)),
        sql`${users.banned} IS NOT 1`,
      ),
    )
    .orderBy(asc(profiles.createdAt))
    .limit(NUDGES_PER_DAY);
  let sent = 0;
  for (const { profile, email, projectsWithPhotos } of due) {
    const { percent, missing } = profileCompleteness({ ...profile, projectsWithPhotos: Number(projectsWithPhotos) });
    // Marked first: a member is never reminded twice, even if the send fails half-way.
    await db.update(profiles).set({ nudgeSentAt: new Date(now) }).where(eq(profiles.id, profile.id));
    if (missing.length === 0) continue;
    const ok = await sendEmail({
      to: profile.contactEmail || email,
      subject: `Finish your Tibay PH page — ${missing.length} ${missing.length === 1 ? 'step' : 'steps'} left`,
      heading: 'A few minutes will make your page work harder',
      paragraphs: [
        `Your page is ${percent}% complete. Clients who open ${profile.businessName} on Tibay PH cannot see everything they look for yet. Still missing:`,
        missing.map((step) => `• ${step.label}`).join('\n'),
        'Each one takes a minute or two from your phone.',
        optOutLine,
      ],
      action: { label: 'Finish my page', url: `${site}/p/${profile.username}` },
    });
    if (ok) sent++;
  }
  return sent;
}

/** Once a month: what the page did in the last 30 days. Pages nobody visited are skipped rather than sent a row of zeros. */
async function sendMonthlyDigests(now: number) {
  const db = getDb();
  const site = getEnv().PUBLIC_SITE_URL;
  const period = currentPeriod(new Date(now));
  const due = await db
    .select({ profile: profiles, email: users.email })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(
      and(
        eq(profiles.status, 'active'),
        eq(profiles.isPublished, true),
        eq(profiles.emailUpdates, true),
        ne(profiles.intent, 'seeking_contractor'),
        ne(profiles.lastDigestPeriod, period),
        lt(profiles.createdAt, new Date(now - DIGEST_MIN_AGE_DAYS * DAY_MS)),
        sql`${users.banned} IS NOT 1`,
      ),
    )
    .orderBy(asc(profiles.lastDigestPeriod), asc(profiles.createdAt))
    .limit(DIGESTS_PER_DAY);
  let sent = 0;
  for (const { profile, email } of due) {
    await db.update(profiles).set({ lastDigestPeriod: period }).where(eq(profiles.id, profile.id));
    const subscription = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, profile.userId)).get();
    const isPremium = isSubscriptionActive(subscription, now);
    const [stats, position] = await Promise.all([getProfileStats(profile.id, now), getDirectoryPosition(profile, isPremium)]);
    if (stats.views.current === 0 && stats.requests.current === 0) continue;

    const where = position?.province ? `professionals in ${position.province}` : 'professionals';
    const paragraphs = [`In the last ${STATS_WINDOW_DAYS} days, ${profile.businessName} had ${plural(stats.views.current, 'page visit')}, ${plural(stats.contacts.current, 'contact tap')} and ${plural(stats.requests.current, 'quotation request')}.`];
    if (stats.views.previous > 0) {
      const change = stats.views.current - stats.views.previous;
      if (change !== 0) paragraphs.push(`That is ${plural(Math.abs(change), 'visit')} ${change > 0 ? 'more' : 'fewer'} than the 30 days before.`);
    }
    if (position) {
      if (isPremium) paragraphs.push(`With Premium your page is listed number ${position.position} of ${position.total} ${where}, ahead of every free page.`);
      else if (position.premiumAhead > 0) paragraphs.push(`Your page is listed number ${position.position} of ${position.total} ${where}, below ${plural(position.premiumAhead, 'Premium page')}. Premium pages are listed first and carry a Featured badge.`);
      else paragraphs.push(`Your page is listed number ${position.position} of ${position.total} ${where}.`);
    }
    paragraphs.push(isPremium ? 'Open your statistics to see visits and requests by day, week and month.' : 'Tip: keep your page fresh — add your latest project, and share your link or QR code wherever clients can see it.', optOutLine);
    const ok = await sendEmail({
      to: profile.contactEmail || email,
      subject: `Your Tibay PH page: ${plural(stats.views.current, 'visit')} in the last ${STATS_WINDOW_DAYS} days`,
      heading: 'How your page did this month',
      paragraphs,
      action: isPremium ? { label: 'Open my statistics', url: `${site}/account/analytics` } : { label: 'See how to get listed first', url: `${site}/account/subscription` },
    });
    if (ok) sent++;
  }
  return sent;
}

/** Daily: optional emails that bring members back to their page. Each kind fails on its own. */
export async function runLifecycleEmails(now = Date.now()) {
  const nudges = await sendProfileNudges(now);
  const digests = await sendMonthlyDigests(now);
  return { nudges, digests };
}
