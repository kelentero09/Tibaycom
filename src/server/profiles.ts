import 'server-only';
import { cache } from 'react';
import { and, asc, desc, eq, exists, inArray, ne, sql } from 'drizzle-orm';
import { MIN_BIO_LENGTH } from '@/lib/completeness';
import { professionsMatching, searchTerms } from '@/lib/search';
import type { DirectoryQuery } from '@/lib/validation';
import { getDb, schema } from './db';
import { getEntitlements, getPlanConfig, premiumSql, type Entitlements } from './entitlements';
import { ApiError } from './http';
import { getRatings, visibleSql, type RatingSummary } from './reviews';

const { profiles, profileProfessions, profileSpecializations, projects, projectPhotos } = schema;

export type ProfileRow = typeof profiles.$inferSelect;
export const DIRECTORY_PAGE_SIZE = 12;

/** Deduplicated within one page render: the header and the page itself both need the viewer's profile. */
export const getProfileByUserId = cache(async (userId: string) => getDb().select().from(profiles).where(eq(profiles.userId, userId)).get());

/** Resource-ownership gate used by every mutation: resolves the caller's own profile or fails. */
export async function requireOwnProfile(userId: string) {
  const profile = await getProfileByUserId(userId);
  if (!profile) throw new ApiError(409, 'Create your profile first.', 'no_profile');
  if (profile.status === 'suspended') throw new ApiError(403, 'Your profile is suspended. Contact support for help.', 'suspended');
  return profile;
}

async function loadTags(profileIds: string[]) {
  if (!profileIds.length) return { professions: new Map<string, string[]>(), specializations: new Map<string, string[]>() };
  const db = getDb();
  const [profs, specs] = await Promise.all([
    db.select().from(profileProfessions).where(inArray(profileProfessions.profileId, profileIds)),
    db.select().from(profileSpecializations).where(inArray(profileSpecializations.profileId, profileIds)),
  ]);
  const group = <T extends { profileId: string }>(rows: T[], pick: (r: T) => string) => {
    const map = new Map<string, string[]>();
    for (const r of rows) map.set(r.profileId, [...(map.get(r.profileId) ?? []), pick(r)]);
    return map;
  };
  return { professions: group(profs, (r) => r.profession), specializations: group(specs, (r) => r.specialization) };
}

export type ProjectWithPhotos = typeof projects.$inferSelect & { photos: { id: string; key: string }[] };

export async function getProjects(profileId: string, limit?: number): Promise<ProjectWithPhotos[]> {
  const db = getDb();
  const base = db.select().from(projects).where(eq(projects.profileId, profileId)).orderBy(asc(projects.createdAt));
  const rows = await (limit === undefined ? base : base.limit(limit));
  if (!rows.length) return [];
  const photos = await db
    .select({ id: projectPhotos.id, key: projectPhotos.key, projectId: projectPhotos.projectId })
    .from(projectPhotos)
    .where(inArray(projectPhotos.projectId, rows.map((r) => r.id)))
    .orderBy(asc(projectPhotos.sortOrder), asc(projectPhotos.createdAt));
  return rows.map((p) => ({ ...p, photos: photos.filter((ph) => ph.projectId === p.id).map(({ id, key }) => ({ id, key })) }));
}

export type ProjectUpdateRow = typeof schema.projectUpdates.$inferSelect;

/** Timeline entries for one project, oldest first. Visitors see at most the owner's current plan allowance. */
export async function getProjectUpdates(projectId: string, limit?: number): Promise<ProjectUpdateRow[]> {
  const base = getDb()
    .select()
    .from(schema.projectUpdates)
    .where(eq(schema.projectUpdates.projectId, projectId))
    .orderBy(asc(schema.projectUpdates.date), asc(schema.projectUpdates.createdAt));
  return limit === undefined ? base : base.limit(limit);
}

/** Number of timeline entries per project, for cards and the timeline section. */
export async function countProjectUpdates(projectIds: string[]) {
  if (!projectIds.length) return new Map<string, number>();
  const rows = await getDb()
    .select({ projectId: schema.projectUpdates.projectId, n: sql<number>`count(*)` })
    .from(schema.projectUpdates)
    .where(inArray(schema.projectUpdates.projectId, projectIds))
    .groupBy(schema.projectUpdates.projectId);
  return new Map(rows.map((r) => [r.projectId, r.n]));
}

export type FullProfile = {
  profile: ProfileRow;
  professions: string[];
  specializations: string[];
  projects: ProjectWithPhotos[];
  entitlements: Entitlements;
  /** Projects hidden from the public because the owner is over the current plan's limit. */
  hiddenProjectCount: number;
};

/**
 * Loads a profile for display. Visitors only ever receive what the owner's *current* plan allows
 * (the newest projects up to the plan limit, photos capped per project, no cover on Free) — a lapsed Premium loses the extras without data loss.
 * `preview` lets the owner see exactly that visitor view of their own page.
 */
export async function getFullProfile(username: string, viewerId: string | null, viewerIsAdmin = false, preview = false): Promise<(FullProfile & { isOwner: boolean }) | null> {
  const profile = await getDb().select().from(profiles).where(eq(profiles.username, username.toLowerCase())).get();
  if (!profile) return null;
  const isOwner = viewerId === profile.userId;
  if (!isOwner && !viewerIsAdmin && (profile.status !== 'active' || !profile.isPublished)) return null;
  const asVisitor = !isOwner || preview;

  const [tags, entitlements, allProjects] = await Promise.all([loadTags([profile.id]), getEntitlements(profile.userId), getProjects(profile.id)]);
  let visible = allProjects;
  if (asVisitor) {
    const perProject = entitlements.limits.photosPerProject;
    const limit = entitlements.limits.projects;
    // Over the plan limit (a lapsed Premium), visitors see the most recently added projects, still listed oldest first.
    const shown = limit === null ? allProjects : limit === 0 ? [] : allProjects.slice(-limit);
    visible = shown.map((p) => ({ ...p, photos: p.photos.slice(0, perProject) }));
  }
  return {
    profile: asVisitor && !entitlements.limits.customCoverPhoto ? { ...profile, coverKey: null } : profile,
    professions: tags.professions.get(profile.id) ?? [],
    specializations: tags.specializations.get(profile.id) ?? [],
    projects: visible,
    entitlements,
    hiddenProjectCount: entitlements.limits.projects === null ? 0 : Math.max(0, allProjects.length - entitlements.limits.projects),
    isOwner,
  };
}

export type DirectoryCard = Pick<ProfileRow, 'id' | 'username' | 'businessName' | 'bio' | 'province' | 'city' | 'avatarKey' | 'logoKey' | 'yearsExperience' | 'intent'> & {
  professions: string[];
  /** Paid Premium right now: listed first and marked "Featured". */
  isPremium: boolean;
  /** Average star rating, or null before the first review. */
  rating: RatingSummary | null;
  /** An administrator confirmed the member's licence number. */
  licenseVerified: boolean;
  /** One of the first professionals to complete their page. */
  foundingBuilder: boolean;
  /** Cover photos of the newest projects, newest first: one for a free page, up to three for a Featured one. */
  photoKeys: string[];
};

/** Work photos a Featured (Premium) card shows on the home pages; a free card shows one. Directory cards show the profile photo only. */
export const FEATURED_CARD_PHOTOS = 3;

/** Projects of this member that have at least one photo (for the page-completeness meter). */
export const countProjectsWithPhotos = async (profileId: string) =>
  Number((await getDb().get<{ n: number }>(sql`SELECT COUNT(DISTINCT project_id) AS n FROM project_photos WHERE profile_id = ${profileId}`))?.n ?? 0);

/**
 * The first photo of each member's newest projects, for directory cards. Only projects a visitor could open on the
 * member's current plan are used: the newest ones, up to the plan's project limit.
 */
async function loadCardPhotos(cards: { id: string; isPremium: boolean }[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (!cards.length) return result;
  const config = await getPlanConfig();
  const rows = await getDb().all<{ profileId: string; projectId: string; key: string }>(sql`
    SELECT ph.profile_id AS profileId, ph.project_id AS projectId, ph.key AS key
    FROM project_photos ph JOIN projects pr ON pr.id = ph.project_id
    WHERE ph.profile_id IN (${sql.join(cards.map((c) => sql`${c.id}`), sql`, `)})
    ORDER BY pr.created_at DESC, pr.id DESC, ph.sort_order ASC, ph.created_at ASC`);
  for (const card of cards) {
    const limits = config.limits[card.isPremium ? 'premium' : 'free'];
    if (limits.photosPerProject < 1) continue;
    const max = Math.min(card.isPremium ? FEATURED_CARD_PHOTOS : 1, limits.projects ?? Number.POSITIVE_INFINITY);
    const seen = new Set<string>();
    const keys: string[] = [];
    for (const row of rows) {
      if (row.profileId !== card.id || seen.has(row.projectId) || keys.length >= max) continue;
      seen.add(row.projectId);
      keys.push(row.key);
    }
    if (keys.length) result.set(card.id, keys);
  }
  return result;
}

/** Profile photos of recently active public members, for the small avatar stack on the home page. */
export async function getMemberAvatars(limit = 5) {
  return getDb()
    .select({ username: profiles.username, businessName: profiles.businessName, avatarKey: profiles.avatarKey })
    .from(profiles)
    .where(and(eq(profiles.status, 'active'), eq(profiles.isPublished, true), sql`${profiles.avatarKey} IS NOT NULL`))
    .orderBy(desc(profiles.updatedAt))
    .limit(limit);
}

/**
 * SQL boolean (0/1): the page has everything `profileCompleteness` asks for (photo, a real bio, a contact, services and
 * a project with photos). Used to list complete pages ahead of empty ones; keep it in step with src/lib/completeness.ts.
 */
export const completePageSql = sql<number>`(
  "profiles"."avatar_key" IS NOT NULL
  AND LENGTH(TRIM("profiles"."bio")) >= ${MIN_BIO_LENGTH}
  AND ("profiles"."phone" <> '' OR "profiles"."messenger_url" <> '' OR "profiles"."facebook_url" <> '')
  AND json_array_length("profiles"."services") > 0
  AND EXISTS (SELECT 1 FROM project_photos cp WHERE cp.profile_id = "profiles"."id")
)`;

/** Members with an active page — the real number behind the "Joined by…" line on the home page. */
export const countMembers = () => getDb().$count(profiles, eq(profiles.status, 'active'));

/** Paginated directory search. Fetches one extra row instead of running a COUNT(*). */
export async function searchDirectory(query: DirectoryQuery): Promise<{ results: DirectoryCard[]; hasMore: boolean }> {
  const db = getDb();
  // Homeowners looking for a contractor have an account to send requests but are never listed as professionals.
  const conditions = [eq(profiles.status, 'active'), eq(profiles.isPublished, true), ne(profiles.intent, 'seeking_contractor')];
  if (query.intent && query.intent !== 'seeking_contractor') conditions.push(eq(profiles.intent, query.intent));
  // A city search is about where the business is. A province search also finds members who listed it as a service area.
  if (query.province && query.city) conditions.push(eq(profiles.province, query.province), eq(profiles.city, query.city));
  else if (query.province) conditions.push(sql`(${profiles.province} = ${query.province} OR EXISTS (SELECT 1 FROM json_each(${profiles.serviceAreas}) WHERE json_each.value = ${query.province}))`);
  // Free text is a general search: every word must appear somewhere on the page — the name, the description, a
  // service, a trade, the place (or an area served) or a project. "roof repair Cebu" and "electrician Davao" both work.
  for (const term of query.q ? searchTerms(query.q) : []) {
    const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    const like = (column: unknown) => sql`${column} LIKE ${pattern} ESCAPE '\\'`;
    const trades = professionsMatching(term);
    conditions.push(sql`(
      ${like(profiles.businessName)} OR ${like(profiles.bio)} OR ${like(profiles.city)} OR ${like(profiles.province)}
      OR ${like(profiles.services)} OR ${like(profiles.serviceAreas)}
      OR EXISTS (SELECT 1 FROM profile_professions pp WHERE pp.profile_id = ${profiles.id} AND (${like(sql`pp.profession`)}${trades.length ? sql` OR ${inArray(sql`pp.profession`, trades)}` : sql``}))
      OR EXISTS (SELECT 1 FROM profile_specializations ps WHERE ps.profile_id = ${profiles.id} AND ${like(sql`ps.specialization`)})
      OR EXISTS (SELECT 1 FROM projects pj WHERE pj.profile_id = ${profiles.id} AND (${like(sql`pj.title`)} OR ${like(sql`pj.description`)} OR ${like(sql`pj.location`)}))
    )`);
  }
  if (query.profession)
    conditions.push(
      exists(db.select({ x: sql`1` }).from(profileProfessions).where(and(eq(profileProfessions.profileId, profiles.id), eq(profileProfessions.profession, query.profession)))),
    );
  if (query.specialization)
    conditions.push(
      exists(
        db.select({ x: sql`1` }).from(profileSpecializations).where(and(eq(profileSpecializations.profileId, profiles.id), eq(profileSpecializations.specialization, query.specialization))),
      ),
    );

  // The same reviews the cards count: visible ones only.
  const average = sql`(SELECT AVG(r.rating) FROM reviews r WHERE r.profile_id = "profiles"."id" AND ${visibleSql('r')})`;
  const reviewCount = sql`(SELECT COUNT(*) FROM reviews r WHERE r.profile_id = "profiles"."id" AND ${visibleSql('r')})`;
  const name = sql`${profiles.businessName} COLLATE NOCASE`;
  const order = {
    // Pages without any review go last whichever way the ratings are sorted.
    rating_high: [sql`${average} DESC NULLS LAST`, sql`${reviewCount} DESC`, sql`${name} ASC`],
    rating_low: [sql`${average} ASC NULLS LAST`, sql`${reviewCount} DESC`, sql`${name} ASC`],
    reviews: [sql`${reviewCount} DESC`, sql`${average} DESC NULLS LAST`, sql`${name} ASC`],
    name_az: [sql`${name} ASC`],
    name_za: [sql`${name} DESC`],
    // Premium members rank first; within each group complete pages lead, then the most recently updated.
    default: [desc(premiumSql('profiles')), desc(completePageSql), desc(profiles.updatedAt)],
  }[query.sort ?? 'default'];

  const rows = await db
    .select({
      id: profiles.id,
      username: profiles.username,
      businessName: profiles.businessName,
      bio: profiles.bio,
      province: profiles.province,
      city: profiles.city,
      avatarKey: profiles.avatarKey,
      logoKey: profiles.logoKey,
      yearsExperience: profiles.yearsExperience,
      intent: profiles.intent,
      licenseVerifiedAt: profiles.licenseVerifiedAt,
      foundingNumber: profiles.foundingNumber,
      isPremium: premiumSql('profiles'),
    })
    .from(profiles)
    .where(and(...conditions))
    .orderBy(...order, desc(profiles.id))
    .limit(DIRECTORY_PAGE_SIZE + 1)
    .offset((query.page - 1) * DIRECTORY_PAGE_SIZE);

  const page = rows.slice(0, DIRECTORY_PAGE_SIZE);
  const ids = page.map((r) => r.id);
  const [tags, ratings, photos] = await Promise.all([loadTags(ids), getRatings(ids), loadCardPhotos(page.map((r) => ({ id: r.id, isPremium: !!r.isPremium })))]);
  return {
    results: page.map(({ licenseVerifiedAt, foundingNumber, ...r }) => ({ ...r, isPremium: !!r.isPremium, licenseVerified: !!licenseVerifiedAt, foundingBuilder: foundingNumber !== null, professions: tags.professions.get(r.id) ?? [], rating: ratings.get(r.id) ?? null, photoKeys: photos.get(r.id) ?? [] })),
    hasMore: rows.length > DIRECTORY_PAGE_SIZE,
  };
}

/** Replaces the profession / specialization tag sets for a profile in one batch. */
export function tagStatements(profileId: string, professions: string[], specializations: string[]) {
  const db = getDb();
  return [
    db.delete(profileProfessions).where(eq(profileProfessions.profileId, profileId)),
    db.delete(profileSpecializations).where(eq(profileSpecializations.profileId, profileId)),
    ...(professions.length ? [db.insert(profileProfessions).values(professions.map((profession) => ({ profileId, profession })))] : []),
    ...(specializations.length ? [db.insert(profileSpecializations).values(specializations.map((specialization) => ({ profileId, specialization })))] : []),
  ] as const;
}

export type InquiryRow = typeof schema.inquiries.$inferSelect;

export const countNewInquiries = cache(async (profileId: string) => getDb().$count(schema.inquiries, and(eq(schema.inquiries.profileId, profileId), eq(schema.inquiries.status, 'new'))));

export async function listInquiries(profileId: string, archived: boolean): Promise<InquiryRow[]> {
  const status = archived ? eq(schema.inquiries.status, 'archived') : sql`${schema.inquiries.status} != 'archived'`;
  return getDb().select().from(schema.inquiries).where(and(eq(schema.inquiries.profileId, profileId), status)).orderBy(desc(sql`COALESCE(${schema.inquiries.lastMessageAt}, ${schema.inquiries.createdAt})`)).limit(100);
}
