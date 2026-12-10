import type { MetadataRoute } from 'next';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { PROFESSIONS } from '@/lib/professions';
import { getDb, getEnv, schema } from '@/server/db';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getEnv().PUBLIC_SITE_URL;
  const { profiles, profileProfessions } = schema;
  const db = getDb();
  // Only professionals are listed: homeowners have a profile for the community, not a page worth finding in search.
  const listed = and(eq(profiles.status, 'active'), eq(profiles.isPublished, true), ne(profiles.intent, 'seeking_contractor'));
  const [rows, usedProfessions] = await Promise.all([
    // Sitemap protocol allows 50,000 URLs per file; split into a sitemap index if the directory outgrows this.
    db.select({ username: profiles.username, updatedAt: profiles.updatedAt }).from(profiles).where(listed).orderBy(desc(profiles.updatedAt)).limit(40_000),
    // Profession pages are only worth a crawl when someone is listed under them: an empty page is a dead end.
    db
      .select({ profession: profileProfessions.profession, updatedAt: sql<number>`MAX(${profiles.updatedAt})` })
      .from(profileProfessions)
      .innerJoin(profiles, eq(profiles.id, profileProfessions.profileId))
      .where(listed)
      .groupBy(profileProfessions.profession),
  ]);
  const professionUpdated = new Map(usedProfessions.map((row) => [row.profession, row.updatedAt]));
  const newest = rows[0]?.updatedAt;
  return [
    ...['', '/directory', '/community'].map((path) => ({ url: `${base}${path}`, lastModified: newest, changeFrequency: 'daily' as const })),
    ...['/pricing', '/about', '/contact', '/privacy', '/terms'].map((path) => ({ url: `${base}${path}`, changeFrequency: 'monthly' as const })),
    ...PROFESSIONS.filter((p) => professionUpdated.has(p.slug)).map((p) => ({ url: `${base}/directory?profession=${p.slug}`, lastModified: new Date(professionUpdated.get(p.slug)!), changeFrequency: 'daily' as const })),
    ...rows.map((row) => ({ url: `${base}/p/${row.username}`, lastModified: row.updatedAt, changeFrequency: 'weekly' as const })),
  ];
}
