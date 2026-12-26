import 'server-only';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { calculateQuotation, type QuotationInput } from '@/lib/quotation';
import { formatPHP } from '@/lib/money';
import { getDb, getEnv, newId, schema } from './db';
import { sendEmail } from './email';
import { consumeQuota, currentPeriod, getEntitlements, refundQuota, type Entitlements } from './entitlements';
import { ApiError } from './http';

const { quotations } = schema;
export type QuotationRow = typeof quotations.$inferSelect;

/** Start (UTC ms) of the current calendar month in Asia/Manila (UTC+8, no DST). */
export function periodStart(now = new Date()): Date {
  const [year, month] = currentPeriod(now).split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1, 1) - 8 * 3600_000);
}

/** Free plans have no history: only quotations created in the current month are accessible. */
const accessFilter = (userId: string, entitlements: Entitlements) =>
  entitlements.limits.quotationHistory ? eq(quotations.userId, userId) : and(eq(quotations.userId, userId), gte(quotations.createdAt, periodStart()));

export async function getQuotaUsage(userId: string) {
  const row = await getDb()
    .select({ count: schema.usageCounters.count })
    .from(schema.usageCounters)
    .where(and(eq(schema.usageCounters.userId, userId), eq(schema.usageCounters.period, currentPeriod()), eq(schema.usageCounters.kind, 'quotation')))
    .get();
  return row?.count ?? 0;
}

export async function listQuotations(userId: string) {
  const entitlements = await getEntitlements(userId);
  const db = getDb();
  const [rows, used, total] = await Promise.all([
    db
      .select({ id: quotations.id, number: quotations.number, title: quotations.title, clientName: quotations.clientName, issueDate: quotations.issueDate, validUntil: quotations.validUntil, total: quotations.total, createdAt: quotations.createdAt, shared: sql<number>`${quotations.shareToken} IS NOT NULL`, viewCount: quotations.viewCount, acceptedAt: quotations.acceptedAt })
      .from(quotations)
      .where(accessFilter(userId, entitlements))
      .orderBy(desc(quotations.createdAt))
      .limit(200),
    getQuotaUsage(userId),
    db.$count(quotations, eq(quotations.userId, userId)),
  ]);
  // "Locked" means outside what the plan can open — not merely beyond the 200 rows listed here.
  const locked = entitlements.limits.quotationHistory ? [] : await db
    .select({ id: quotations.id, number: quotations.number, clientName: quotations.clientName, shared: sql<number>`${quotations.shareToken} IS NOT NULL` })
    .from(quotations)
    .where(and(eq(quotations.userId, userId), lt(quotations.createdAt, periodStart())))
    .orderBy(desc(quotations.createdAt))
    .limit(200);
  return {
    rows,
    used,
    entitlements,
    lockedCount: entitlements.limits.quotationHistory ? 0 : Math.max(locked.length, total - rows.length),
    /** Locked quotations whose client link still works: the owner must be able to switch those off or delete them. */
    lockedShared: locked.filter((q) => !!q.shared).map(({ id, number, clientName }) => ({ id, number, clientName })),
  };
}

/**
 * Loads one quotation the caller owns AND may access on their current plan.
 * `forView` also admits a quotation that is still with a client (link on, or accepted) whatever its age: the "opened" and
 * "accepted" emails link to it, and a member must be able to read what their client agreed to. Editing, duplicating and
 * turning a link on never pass `forView`, so older quotations stay a Premium feature for those.
 */
export async function getQuotation(userId: string, id: string, { forView = false } = {}) {
  const entitlements = await getEntitlements(userId);
  const db = getDb();
  const row = await db.select().from(quotations).where(and(eq(quotations.id, id), accessFilter(userId, entitlements))).get();
  if (row) return { row, entitlements, readOnly: false };
  if (forView) {
    const live = await db
      .select()
      .from(quotations)
      .where(and(eq(quotations.id, id), eq(quotations.userId, userId), sql`(${quotations.acceptedAt} IS NOT NULL OR ${quotations.shareToken} IS NOT NULL)`))
      .get();
    if (live) return { row: live, entitlements, readOnly: true };
  }
  const exists = await db.select({ id: quotations.id }).from(quotations).where(and(eq(quotations.id, id), eq(quotations.userId, userId))).get();
  if (exists) throw new ApiError(402, 'Quotation history is a Premium feature. Upgrade to open past quotations.', 'upgrade_required');
  throw new ApiError(404, 'Quotation not found.');
}

/** Totals are always recomputed on the server; client-sent totals are ignored. */
function toColumns(input: QuotationInput) {
  const totals = calculateQuotation(input);
  return { ...input, subtotal: totals.subtotal, discountAmount: totals.discountAmount, taxAmount: totals.taxAmount, total: totals.total };
}

/**
 * Creates a quotation and consumes one unit of the monthly quota.
 * The counter upsert only succeeds while count < limit, so concurrent requests cannot exceed the plan.
 */
export async function createQuotation(userId: string, input: QuotationInput) {
  const entitlements = await getEntitlements(userId);
  const limit = entitlements.limits.quotationsPerMonth;
  const period = currentPeriod();
  const db = getDb();
  // The counter always advances (it also numbers the quotation); a finite limit adds the "only while below it" guard.
  const sequence = await consumeQuota(userId, 'quotation', period, limit);
  if (!sequence)
    throw new ApiError(402, `You have used all ${limit} quotations for this month on the ${entitlements.plan === 'premium' ? 'Premium' : 'Free'} plan.`, 'limit_reached');

  const id = newId();
  const number = `Q-${period.replace('-', '')}-${String(sequence).padStart(3, '0')}`;
  try {
    await db.insert(quotations).values({ id, userId, number, ...toColumns(input) });
  } catch (error) {
    // Give the unit back if the insert itself failed.
    await refundQuota(userId, 'quotation', period);
    throw error;
  }
  return { id, number };
}

export async function updateQuotation(userId: string, id: string, input: QuotationInput) {
  await getQuotation(userId, id);
  await getDb()
    .update(quotations)
    // An acceptance belongs to the figures the client saw: editing the quotation withdraws it.
    .set({ ...toColumns(input), acceptedAt: null, acceptedName: '', updatedAt: new Date() })
    .where(and(eq(quotations.id, id), eq(quotations.userId, userId)));
}

export async function duplicateQuotation(userId: string, id: string) {
  const { row } = await getQuotation(userId, id);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  const span = Math.max(0, Math.round((Date.parse(row.validUntil) - Date.parse(row.issueDate)) / 86_400_000));
  const validUntil = new Date(Date.parse(today) + span * 86_400_000).toISOString().slice(0, 10);
  return createQuotation(userId, {
    title: row.title,
    clientName: row.clientName,
    clientAddress: row.clientAddress,
    clientContact: row.clientContact,
    issueDate: today,
    validUntil,
    items: row.items,
    discountType: row.discountType,
    discountValue: row.discountValue,
    taxRateBps: row.taxRateBps,
    paymentTerms: row.paymentTerms,
    notes: row.notes,
  });
}

export async function deleteQuotation(userId: string, id: string) {
  const deleted = await getDb().delete(quotations).where(and(eq(quotations.id, id), eq(quotations.userId, userId))).returning({ id: quotations.id });
  if (!deleted.length) throw new ApiError(404, 'Quotation not found.');
}

const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Enables or disables the public read-only link. Re-enabling always issues a NEW token, so an old link can be revoked for good. */
export async function setQuotationSharing(userId: string, id: string, enabled: boolean) {
  // Turning a link ON needs access to the quotation on the current plan. Turning it OFF never does: a member must
  // always be able to withdraw a document they sent, including one their plan no longer lets them open.
  if (enabled) await getQuotation(userId, id);
  else {
    const owned = await getDb().select({ id: quotations.id }).from(quotations).where(and(eq(quotations.id, id), eq(quotations.userId, userId))).get();
    if (!owned) throw new ApiError(404, 'Quotation not found.');
  }
  const token = enabled ? Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url') : null;
  // A new link is a new send: the open count starts again. An acceptance already given is kept.
  await getDb().update(quotations).set({ shareToken: token, ...(enabled ? { viewCount: 0, firstViewedAt: null, lastViewedAt: null } : {}), updatedAt: new Date() }).where(and(eq(quotations.id, id), eq(quotations.userId, userId)));
  return { shareToken: token };
}

/**
 * Loads a quotation for the public client link. Returns null for unknown or malformed tokens and when the
 * owner's profile is not publicly active. The token is the only credential, so it is 256 bits of randomness.
 */
export async function getSharedQuotation(token: string) {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const db = getDb();
  const row = await db.select().from(quotations).where(eq(quotations.shareToken, token)).get();
  if (!row) return null;
  const [profile, account, entitlements] = await Promise.all([
    db.select().from(schema.profiles).where(eq(schema.profiles.userId, row.userId)).get(),
    db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, row.userId)).get(),
    getEntitlements(row.userId),
  ]);
  if (!profile || profile.status !== 'active' || !account) return null;
  return { row, profile, entitlements, accountEmail: account.email };
}

/** Where a quotation stands with the client, for the owner's list and the quotation page. */
export type QuotationStatus = 'accepted' | 'viewed' | 'sent' | 'draft';
export const quotationStatus = (q: { shared: boolean; viewCount: number; acceptedAt: Date | null }): QuotationStatus => (q.acceptedAt ? 'accepted' : !q.shared ? 'draft' : q.viewCount > 0 ? 'viewed' : 'sent');

/** A quotation can be accepted up to and including its "valid until" date (Manila time). */
export const isQuotationExpired = (validUntil: string) => validUntil < new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());

/**
 * Records that the client opened the shared link, and tells the professional the first time it happens.
 * Called only for viewers who are not the owner.
 */
export async function markQuotationViewed(token: string) {
  const db = getDb();
  const now = Date.now();
  const rows = await db.all<{ id: string; userId: string; number: string; clientName: string; views: number }>(sql`
    UPDATE quotations SET view_count = view_count + 1, first_viewed_at = COALESCE(first_viewed_at, ${now}), last_viewed_at = ${now}
    WHERE share_token = ${token}
    RETURNING id, user_id AS userId, number, client_name AS clientName, view_count AS views`);
  const row = rows[0];
  if (!row || row.views !== 1) return;
  try {
    const owner = await db
      .select({ email: schema.user.email, contactEmail: schema.profiles.contactEmail })
      .from(schema.user)
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.user.id))
      .where(eq(schema.user.id, row.userId))
      .get();
    if (owner)
      await sendEmail({
        to: owner.contactEmail || owner.email,
        subject: `${row.clientName} opened your quotation ${row.number}`,
        heading: 'Your quotation was opened',
        paragraphs: [`Quotation ${row.number} for ${row.clientName} has just been opened from the link you sent. This is a good moment to follow up with a call or a message.`],
        action: { label: 'Open quotation', url: `${getEnv().PUBLIC_SITE_URL}/quotations/${row.id}` },
      });
  } catch (error) {
    console.error('[quotations] could not send the opened notice', error);
  }
}

/**
 * The client accepts the quotation from the shared link. Only the first acceptance counts, and it is refused once
 * the quotation is past its "valid until" date.
 */
export async function acceptSharedQuotation(token: string, name: string, viewerUserId: string | null) {
  const shared = await getSharedQuotation(token);
  if (!shared) return null;
  const { row, profile, accountEmail } = shared;
  if (row.userId === viewerUserId) throw new ApiError(403, 'Only your client can accept this quotation.');
  if (row.acceptedAt) return { acceptedAt: row.acceptedAt.getTime(), acceptedName: row.acceptedName };
  if (isQuotationExpired(row.validUntil)) throw new ApiError(409, 'This quotation is past its validity date. Please ask for an updated quotation.', 'expired');
  const now = new Date();
  // Guarded on the link and on "not yet accepted": two taps, or a link switched off a moment ago, change nothing.
  const updated = await getDb()
    .update(quotations)
    .set({ acceptedAt: now, acceptedName: name })
    .where(and(eq(quotations.id, row.id), eq(quotations.shareToken, token), sql`${quotations.acceptedAt} IS NULL`))
    .returning({ id: quotations.id });
  if (updated.length) {
    try {
      await sendEmail({
        to: profile.contactEmail || accountEmail,
        subject: `${name} accepted your quotation ${row.number}`,
        heading: 'Your quotation was accepted',
        paragraphs: [
          `${name} accepted quotation ${row.number}${row.title ? ` (${row.title})` : ''} for ${formatPHP(row.total)}.`,
          `Client on the quotation: ${row.clientName}${row.clientContact ? ` · ${row.clientContact}` : ''}. Contact them to agree on the schedule and the next steps.`,
          'An acceptance on Tibay PH records that the client agreed to this quotation. It is not a signed contract.',
        ],
        action: { label: 'Open quotation', url: `${getEnv().PUBLIC_SITE_URL}/quotations/${row.id}` },
      });
    } catch (error) {
      console.error('[quotations] could not send the accepted notice', error);
    }
  }
  return { acceptedAt: now.getTime(), acceptedName: name };
}
