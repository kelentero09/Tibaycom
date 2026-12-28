import type { MetadataRoute } from 'next';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { PROFESSIONS } from '@/lib/professions';
import { getDb, getEnv, schema } from '@/server/db';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getEnv().PUBLIC_SITE_URL;
  const { profiles, profileProfessions } = schema;
  const db = getDb();
  // Only professionals are listed: homeowners have an account to send requests, not a page worth finding in search.
  // Sample profiles (ids starting `demo_`) are left out: they are removed later, and a sitemap full of pages that
  // then return 404 costs the site its standing with search engines.
  const listed = and(eq(profiles.status, 'active'), eq(profiles.isPublished, true), ne(profiles.intent, 'seeking_contractor'), sql`${profiles.id} NOT LIKE 'demo\\_%' ESCAPE '\\'`);
  const [rows, usedProfessions, usedProvinces, usedPairs, projectRows] = await Promise.all([
    // Sitemap protocol allows 50,000 URLs per file; split into a sitemap index if the directory outgrows this.
    db.select({ username: profiles.username, updatedAt: profiles.updatedAt }).from(profiles).where(listed).orderBy(desc(profiles.updatedAt)).limit(40_000),
    // Profession pages are only worth a crawl when someone is listed under them: an empty page is a dead end.
    db
      .select({ profession: profileProfessions.profession, updatedAt: sql<number>`MAX(${profiles.updatedAt})` })
      .from(profileProfessions)
      .innerJoin(profiles, eq(profiles.id, profileProfessions.profileId))
      .where(listed)
      .groupBy(profileProfessions.profession),
    // "Professionals in Cebu" and "Electricians in Cebu": the searches clients actually type. Same rule: listed members only.
    db
      .select({ province: profiles.province, updatedAt: sql<number>`MAX(${profiles.updatedAt})` })
      .from(profiles)
      .where(and(listed, ne(profiles.province, '')))
      .groupBy(profiles.province),
    db
      .select({ profession: profileProfessions.profession, province: profiles.province, updatedAt: sql<number>`MAX(${profiles.updatedAt})` })
      .from(profileProfessions)
      .innerJoin(profiles, eq(profiles.id, profileProfessions.profileId))
      .where(and(listed, ne(profiles.province, '')))
      .groupBy(profileProfessions.profession, profiles.province)
      .limit(5_000),
    // Each project has its own page with photos and a description: often the page that matches a search best.
    db
      .select({ id: schema.projects.id, username: profiles.username, updatedAt: schema.projects.updatedAt })
      .from(schema.projects)
      .innerJoin(profiles, eq(profiles.id, schema.projects.profileId))
      .where(listed)
      .orderBy(desc(schema.projects.updatedAt))
      .limit(5_000),
  ]);
  const professionUpdated = new Map(usedProfessions.map((row) => [row.profession, row.updatedAt]));
  const knownProfessions = new Set(PROFESSIONS.map((p) => p.slug));
  // The same address the directory page declares as canonical: profession first, then province.
  const directoryUrl = (params: Record<string, string>) => `${base}/directory?${new URLSearchParams(params)}`;
  const newest = rows[0]?.updatedAt;
  return [
    ...['', '/directory'].map((path) => ({ url: `${base}${path}`, lastModified: newest, changeFrequency: 'daily' as const })),
    ...['/pricing', '/for-builders', '/about', '/contact', '/privacy', '/terms'].map((path) => ({ url: `${base}${path}`, changeFrequency: 'monthly' as const })),
    ...PROFESSIONS.filter((p) => professionUpdated.has(p.slug)).map((p) => ({ url: `${base}/directory?profession=${p.slug}`, lastModified: new Date(professionUpdated.get(p.slug)!), changeFrequency: 'daily' as const })),
    ...usedProvinces.map((row) => ({ url: directoryUrl({ province: row.province }), lastModified: new Date(row.updatedAt), changeFrequency: 'daily' as const })),
    ...usedPairs.filter((row) => knownProfessions.has(row.profession)).map((row) => ({ url: directoryUrl({ profession: row.profession, province: row.province }), lastModified: new Date(row.updatedAt), changeFrequency: 'weekly' as const })),
    ...rows.map((row) => ({ url: `${base}/p/${row.username}`, lastModified: row.updatedAt, changeFrequency: 'weekly' as const })),
    ...projectRows.map((row) => ({ url: `${base}/p/${row.username}/projects/${row.id}`, lastModified: row.updatedAt, changeFrequency: 'monthly' as const })),
  ];
}
