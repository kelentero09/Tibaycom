import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { planConfigSchema } from '@/lib/plans';
import { reportProblem } from '../alerts';
import { audit } from '../audit';
import type { SessionUser } from '../auth';
import { stopPaypalBilling } from '../billing';
import { getDb, schema } from '../db';
import { grantPremiumDays, PLAN_SETTINGS_KEY } from '../entitlements';
import { ApiError } from '../http';
import { deleteImages } from '../storage';
import { removeDemoData } from './demo';

const id = z.string().min(1).max(64);

/** Every administrative mutation: validated input, executed server-side, and written to the audit log. */
export const adminActionSchemas = {
  'user.ban': z.object({ userId: id, reason: z.string().trim().max(300).default('') }),
  'user.unban': z.object({ userId: id }),
  'profile.suspend': z.object({ profileId: id }),
  'profile.restore': z.object({ profileId: id }),
  'profile.verify_license': z.object({ profileId: id }),
  'profile.unverify_license': z.object({ profileId: id }),
  'project.delete': z.object({ projectId: id }),
  'review.hide': z.object({ reviewId: id }),
  'review.restore': z.object({ reviewId: id }),
  'report.resolve': z.object({ reportId: id }),
  'report.dismiss': z.object({ reportId: id }),
  'subscription.grant': z.object({ userId: id, days: z.number().int().min(1).max(366) }),
  'subscription.revoke': z.object({ userId: id }),
  'settings.plans': planConfigSchema,
  'alert.test': z.object({}),
  'demo.remove': z.object({}),
} as const;

export type AdminAction = keyof typeof adminActionSchemas;
export const isAdminAction = (value: string): value is AdminAction => Object.hasOwn(adminActionSchemas, value);

type Ctx = { admin: SessionUser; ip: string };
type Handlers = { [K in AdminAction]: (input: z.infer<(typeof adminActionSchemas)[K]>, ctx: Ctx) => Promise<{ targetType: string; targetId: string; metadata?: Record<string, unknown> }> };

const handlers: Handlers = {
  'user.ban': async ({ userId, reason }, { admin }) => {
    const db = getDb();
    if (userId === admin.id) throw new ApiError(400, 'You cannot ban your own account.');
    const target = await db.select({ role: schema.user.role }).from(schema.user).where(eq(schema.user.id, userId)).get();
    if (!target) throw new ApiError(404, 'User not found.');
    if (target.role === 'admin') throw new ApiError(400, 'Administrator accounts cannot be banned from the dashboard.');
    // Remember whether the ban is what suspends the profile, so an unban never undoes a separate moderation suspension.
    const profile = await db.select({ status: schema.profiles.status }).from(schema.profiles).where(eq(schema.profiles.userId, userId)).get();
    const profileWasActive = profile?.status === 'active';
    await db.batch([
      db.update(schema.user).set({ banned: true, banReason: reason || 'Violation of terms', updatedAt: new Date() }).where(eq(schema.user.id, userId)),
      db.delete(schema.session).where(eq(schema.session.userId, userId)), // sign out everywhere, immediately
      db.update(schema.profiles).set({ status: 'suspended', updatedAt: new Date() }).where(eq(schema.profiles.userId, userId)),
    ]);
    // A banned member must not keep being charged. The ban itself never waits on PayPal.
    let paypalCancelled: string | null = null;
    try {
      paypalCancelled = await stopPaypalBilling(userId, 'Account closed by Tibay PH');
    } catch (error) {
      await reportProblem('payment_duplicate', `User ${userId} was banned but their PayPal subscription could not be cancelled (${String(error).slice(0, 200)}). Cancel it in the PayPal dashboard or they will be charged again.`);
    }
    return { targetType: 'user', targetId: userId, metadata: { reason, profileWasActive, paypalCancelled } };
  },
  'user.unban': async ({ userId }) => {
    const db = getDb();
    const lastBan = await db
      .select({ metadata: schema.auditLogs.metadata })
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.action, 'admin.user.ban'), eq(schema.auditLogs.targetId, userId)))
      .orderBy(desc(schema.auditLogs.createdAt))
      .get();
    // Older bans have no flag: keep the previous behaviour (restore) for them.
    const restoreProfile = lastBan?.metadata?.profileWasActive !== false;
    const unban = db.update(schema.user).set({ banned: false, banReason: null, banExpires: null, updatedAt: new Date() }).where(eq(schema.user.id, userId));
    if (restoreProfile) await db.batch([unban, db.update(schema.profiles).set({ status: 'active', updatedAt: new Date() }).where(eq(schema.profiles.userId, userId))]);
    else await unban;
    return { targetType: 'user', targetId: userId, metadata: { profileRestored: restoreProfile } };
  },
  'profile.suspend': async ({ profileId }) => {
    const updated = await getDb().update(schema.profiles).set({ status: 'suspended', updatedAt: new Date() }).where(eq(schema.profiles.id, profileId)).returning({ id: schema.profiles.id });
    if (!updated.length) throw new ApiError(404, 'Profile not found.');
    return { targetType: 'profile', targetId: profileId };
  },
  'profile.restore': async ({ profileId }) => {
    const updated = await getDb().update(schema.profiles).set({ status: 'active', updatedAt: new Date() }).where(eq(schema.profiles.id, profileId)).returning({ id: schema.profiles.id });
    if (!updated.length) throw new ApiError(404, 'Profile not found.');
    return { targetType: 'profile', targetId: profileId };
  },
  'profile.verify_license': async ({ profileId }) => {
    const db = getDb();
    const profile = await db
      .select({ type: schema.profiles.licenseType, number: schema.profiles.licenseNumber })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, profileId))
      .get();
    if (!profile) throw new ApiError(404, 'Profile not found.');
    if (!profile.type || !profile.number) throw new ApiError(409, 'This member has not entered a licence number.');
    // Guarded on the number that was checked: if the member changed it in the meantime, nothing is verified.
    const updated = await db
      .update(schema.profiles)
      .set({ licenseVerifiedAt: new Date() })
      .where(and(eq(schema.profiles.id, profileId), eq(schema.profiles.licenseType, profile.type), eq(schema.profiles.licenseNumber, profile.number)))
      .returning({ id: schema.profiles.id });
    if (!updated.length) throw new ApiError(409, 'The licence number was changed just now. Reload and check it again.');
    return { targetType: 'profile', targetId: profileId, metadata: { licenseType: profile.type, licenseNumber: profile.number } };
  },
  'profile.unverify_license': async ({ profileId }) => {
    const updated = await getDb().update(schema.profiles).set({ licenseVerifiedAt: null }).where(eq(schema.profiles.id, profileId)).returning({ id: schema.profiles.id });
    if (!updated.length) throw new ApiError(404, 'Profile not found.');
    return { targetType: 'profile', targetId: profileId };
  },
  'project.delete': async ({ projectId }) => {
    const db = getDb();
    const project = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
    if (!project) throw new ApiError(404, 'Project not found.');
    const photos = await db.select({ key: schema.projectPhotos.key }).from(schema.projectPhotos).where(eq(schema.projectPhotos.projectId, projectId));
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await deleteImages(photos.map((p) => p.key));
    return { targetType: 'project', targetId: projectId, metadata: { title: project.title, profileId: project.profileId, photos: photos.length } };
  },
  'review.hide': ({ reviewId }) => setReviewStatus(reviewId, 'hidden'),
  'review.restore': ({ reviewId }) => setReviewStatus(reviewId, 'active'),
  'report.resolve': ({ reportId }, ctx) => closeReport(reportId, 'resolved', ctx),
  'report.dismiss': ({ reportId }, ctx) => closeReport(reportId, 'dismissed', ctx),
  'subscription.grant': async ({ userId, days }) => {
    const exists = await getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, userId)).get();
    if (!exists) throw new ApiError(404, 'User not found.');
    await grantPremiumDays(userId, days);
    return { targetType: 'user', targetId: userId, metadata: { days } };
  },
  'subscription.revoke': async ({ userId }) => {
    // Stop the charges first: a revoke that leaves PayPal billing would take money for nothing, and the next renewal
    // would switch Premium back on.
    let paypalCancelled: string | null;
    try {
      paypalCancelled = await stopPaypalBilling(userId, 'Premium removed by Tibay PH');
    } catch (error) {
      console.error('[admin] PayPal cancellation failed', error);
      throw new ApiError(502, 'PayPal could not be reached to stop this member’s payments, so nothing was changed. Try again, or cancel the subscription in the PayPal dashboard first.');
    }
    const updated = await getDb()
      .update(schema.subscriptions)
      .set({ status: 'revoked', currentPeriodEnd: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.subscriptions.userId, userId), eq(schema.subscriptions.status, 'active')))
      .returning({ id: schema.subscriptions.id });
    if (!updated.length) throw new ApiError(404, 'No active subscription for this user.');
    return { targetType: 'user', targetId: userId, metadata: { paypalCancelled } };
  },
  'alert.test': async (_input, { admin }) => {
    const { reportProblem } = await import('../alerts');
    await getDb().run(sql`UPDATE alerts SET last_notified_at = NULL WHERE kind = 'test'`); // a test always sends
    await reportProblem('test', `Test alert requested by ${admin.email}. If you can read this, alerting works.`);
    return { targetType: 'alert', targetId: 'test' };
  },
  'demo.remove': async () => ({ targetType: 'demo', targetId: 'sample-data', metadata: await removeDemoData() }),
  'settings.plans': async (config, { admin }) => {
    await getDb()
      .insert(schema.settings)
      .values({ key: PLAN_SETTINGS_KEY, value: config, updatedBy: admin.id })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: config, updatedBy: admin.id, updatedAt: new Date() } });
    return { targetType: 'settings', targetId: PLAN_SETTINGS_KEY, metadata: { pricing: config.pricing } };
  },
};

async function setReviewStatus(reviewId: string, status: 'active' | 'hidden') {
  const updated = await getDb().update(schema.reviews).set({ status }).where(eq(schema.reviews.id, reviewId)).returning({ id: schema.reviews.id });
  if (!updated.length) throw new ApiError(404, 'Review not found.');
  return { targetType: 'review', targetId: reviewId };
}

async function closeReport(reportId: string, status: 'resolved' | 'dismissed', { admin }: Ctx) {
  const updated = await getDb().update(schema.reports).set({ status, resolvedBy: admin.id, resolvedAt: new Date() }).where(eq(schema.reports.id, reportId)).returning({ id: schema.reports.id });
  if (!updated.length) throw new ApiError(404, 'Report not found.');
  return { targetType: 'report', targetId: reportId };
}

export async function runAdminAction<K extends AdminAction>(action: K, input: z.infer<(typeof adminActionSchemas)[K]>, ctx: Ctx) {
  const result = await handlers[action](input, ctx);
  await audit({ actorId: ctx.admin.id, actorType: 'admin', action: `admin.${action}`, ip: ctx.ip, ...result });
  return { ok: true };
}
