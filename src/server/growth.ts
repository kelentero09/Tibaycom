import 'server-only';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { decodeAttribution, ATTRIBUTION_COOKIE } from '@/lib/attribution';
import { isProfessionalIntent } from '@/lib/vocabulary';
import { profileCompleteness } from '@/lib/completeness';
import { audit } from './audit';
import { getDb, getEnv, schema } from './db';
import { sendEmail } from './email';
import { grantPremiumDays } from './entitlements';

const { profiles } = schema;

/** The first professionals to complete their page keep a "Founding Builder" badge for good. */
export const FOUNDING_LIMIT = 100;
/** Premium time an inviter receives each time a builder they invited completes their page. */
export const REFERRAL_REWARD_DAYS = 30;
/** One member can earn at most this many rewards: a year of Premium. Invitations beyond it are still recorded. */
export const REFERRAL_REWARD_CAP = 12;

/** Reads the attribution cookie from a request and resolves the inviter, if the link named one that exists. */
export async function readSignupAttribution(request: Request): Promise<{ signupSource: string; referredByProfileId: string | null }> {
  const raw = request.headers.get('cookie')?.split(/;\s*/).find((part) => part.startsWith(`${ATTRIBUTION_COOKIE}=`))?.slice(ATTRIBUTION_COOKIE.length + 1);
  const attribution = decodeAttribution(raw ? decodeURIComponent(raw) : null);
  if (!attribution) return { signupSource: '', referredByProfileId: null };
  const inviter = attribution.ref ? await getDb().select({ id: profiles.id }).from(profiles).where(and(eq(profiles.username, attribution.ref), eq(profiles.status, 'active'))).get() : null;
  return { signupSource: attribution.src, referredByProfileId: inviter?.id ?? null };
}

/** How many builders a member has brought in, and how many of those have completed their page. */
export async function getInviteSummary(profileId: string) {
  const row = await getDb()
    .select({ invited: sql<number>`COUNT(*)`, completed: sql<number>`COUNT(${profiles.referralRewardedAt})` })
    .from(profiles)
    .where(eq(profiles.referredByProfileId, profileId))
    .get();
  return { invited: Number(row?.invited ?? 0), completed: Number(row?.completed ?? 0) };
}

/**
 * Called after anything that can complete a page (profile edit, photo, project photo). When a professional's page
 * reaches 100% it hands out, once each: a Founding Builder number while any are left, and the inviter's thank-you.
 * Never throws: a milestone must not fail the save that triggered it.
 */
export async function checkMilestones(profileId: string) {
  try {
    const db = getDb();
    const profile = await db.select().from(profiles).where(eq(profiles.id, profileId)).get();
    if (!profile || profile.status !== 'active' || !isProfessionalIntent(profile.intent)) return;
    if (profile.foundingNumber !== null && (!profile.referredByProfileId || profile.referralRewardedAt)) return; // nothing left to hand out
    const counted = await db.get<{ n: number }>(sql`SELECT COUNT(DISTINCT project_id) AS n FROM project_photos WHERE profile_id = ${profileId}`);
    if (profileCompleteness({ ...profile, projectsWithPhotos: Number(counted?.n ?? 0) }).percent < 100) return;

    // One statement, so two pages completing at the same moment cannot share a number or pass the limit;
    // the unique index is the final guard.
    if (profile.foundingNumber === null)
      await db
        .run(
          sql`UPDATE profiles SET founding_number = (SELECT COALESCE(MAX(founding_number), 0) + 1 FROM profiles)
              WHERE id = ${profileId} AND founding_number IS NULL AND (SELECT COUNT(*) FROM profiles WHERE founding_number IS NOT NULL) < ${FOUNDING_LIMIT}`,
        )
        .catch((error) => console.error('[growth] founding number not assigned', error));

    if (profile.referredByProfileId && !profile.referralRewardedAt) await rewardInviter(profile.id, profile.businessName, profile.referredByProfileId);
  } catch (error) {
    console.error('[growth] milestone check failed', error);
  }
}

async function rewardInviter(invitedProfileId: string, invitedName: string, inviterProfileId: string) {
  const db = getDb();
  // Claimed first and only once: a second save of the same page finds the mark and stops here.
  const claimed = await db
    .update(profiles)
    .set({ referralRewardedAt: new Date() })
    .where(and(eq(profiles.id, invitedProfileId), isNotNull(profiles.referredByProfileId), sql`${profiles.referralRewardedAt} IS NULL`))
    .returning({ id: profiles.id });
  if (!claimed.length) return;
  const inviter = await db
    .select({ userId: profiles.userId, status: profiles.status, contactEmail: profiles.contactEmail, email: schema.user.email, banned: schema.user.banned })
    .from(profiles)
    .innerJoin(schema.user, eq(schema.user.id, profiles.userId))
    .where(eq(profiles.id, inviterProfileId))
    .get();
  if (!inviter || inviter.status !== 'active' || inviter.banned) return;
  // The claim above is already counted, so "more than the cap" means this one is past it.
  const { completed } = await getInviteSummary(inviterProfileId);
  if (completed > REFERRAL_REWARD_CAP) return;
  await grantPremiumDays(inviter.userId, REFERRAL_REWARD_DAYS);
  await audit({ actorId: null, actorType: 'system', action: 'growth.referral_reward', targetType: 'user', targetId: inviter.userId, metadata: { invitedProfileId, days: REFERRAL_REWARD_DAYS } });
  await sendEmail({
    to: inviter.contactEmail || inviter.email,
    subject: `${invitedName} joined from your invite — ${REFERRAL_REWARD_DAYS} days of Premium added`,
    heading: 'Thank you for bringing a builder to Tibay PH',
    paragraphs: [
      `${invitedName} joined from your invite link and has completed their page. We have added ${REFERRAL_REWARD_DAYS} days of Premium to your account as a thank-you.`,
      'Nothing will be charged when those days end. Your invite link keeps working: each builder who joins and completes their page adds another 30 days.',
    ],
    action: { label: 'See my plan', url: `${getEnv().PUBLIC_SITE_URL}/account/subscription` },
  }).catch((error) => console.error('[growth] reward email failed', error));
}
