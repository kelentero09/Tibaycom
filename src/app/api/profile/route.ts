import { eq, like } from 'drizzle-orm';
import { onboardingSchema, profileUpdateSchema, usernameSchema } from '@/lib/validation';
import { getDb, newId, schema } from '@/server/db';
import { ApiError, parseBody, route } from '@/server/http';
import { getProfileByUserId, requireOwnProfile, tagStatements } from '@/server/profiles';

const { profiles } = schema;

/**
 * The requested username, or the nearest free one when it is taken: "juan-cruz" becomes "juan-cruz-2", then
 * "juan-cruz-3"… The base is shortened where needed so the result stays within the 30-character limit.
 */
async function availableUsername(wanted: string, attempt: number): Promise<string> {
  const db = getDb();
  // A lost race (attempt > 0) skips the counting and takes a random suffix, which cannot realistically collide.
  const random = () => `${wanted.slice(0, 24).replace(/-+$/, '')}-${Math.random().toString(36).slice(2, 7)}`;
  if (attempt > 0) return random();
  const prefix = wanted.slice(0, 26).replace(/-+$/, '');
  const rows = await db.select({ username: profiles.username }).from(profiles).where(like(profiles.username, `${prefix}%`)).all();
  const used = new Set(rows.map((row) => row.username));
  if (!used.has(wanted)) return wanted;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${prefix}-${n}`;
    if (!used.has(candidate) && usernameSchema.safeParse(candidate).success) return candidate;
  }
  return random();
}

/** Onboarding: create the caller's single profile. A taken username is adjusted automatically, never refused. */
export const POST = route({ access: 'user', limit: { name: 'profile-create', max: 10, windowSeconds: 3600 } }, async ({ request, user }) => {
  const input = await parseBody(request, onboardingSchema);
  const db = getDb();
  if (await getProfileByUserId(user.id)) throw new ApiError(409, 'You already have a profile.');
  const id = newId();
  // The unique constraint is the final arbiter: if another sign-up takes the same name in between, try again.
  for (let attempt = 0; attempt < 3; attempt++) {
    const username = await availableUsername(input.username, attempt);
    try {
      await db.batch([
        db.insert(profiles).values({
          id,
          userId: user.id,
          username,
          intent: input.intent,
          businessName: input.businessName,
          province: input.province,
          city: input.city,
          contactEmail: user.email,
        }),
        ...tagStatements(id, input.professions, []).slice(2),
      ] as never);
      return { username };
    } catch {
      if (await getProfileByUserId(user.id)) throw new ApiError(409, 'You already have a profile.');
    }
  }
  throw new ApiError(409, 'We could not reserve a profile link. Please try a different one.', 'username_taken');
});

export const PATCH = route({ access: 'user', limit: { name: 'profile-update', max: 60, windowSeconds: 3600 } }, async ({ request, user }) => {
  const input = await parseBody(request, profileUpdateSchema);
  const profile = await requireOwnProfile(user.id);
  const db = getDb();
  const { professions, specializations, ...fields } = input;
  await db.batch([
    db.update(profiles).set({ ...fields, updatedAt: new Date() }).where(eq(profiles.id, profile.id)),
    ...tagStatements(profile.id, professions, specializations),
  ] as never);
  return { ok: true };
});
