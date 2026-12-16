import { eq } from 'drizzle-orm';
import { onboardingSchema, profileUpdateSchema } from '@/lib/validation';
import { getDb, newId, schema } from '@/server/db';
import { ApiError, parseBody, route } from '@/server/http';
import { getProfileByUserId, requireOwnProfile, tagStatements } from '@/server/profiles';

const { profiles } = schema;

const TAKEN = 'That profile link is already taken. Please choose a different one.';

/** Onboarding: create the caller's single profile. A taken profile link is refused, never changed for them. */
export const POST = route({ access: 'user', limit: { name: 'profile-create', max: 10, windowSeconds: 3600 } }, async ({ request, user }) => {
  const input = await parseBody(request, onboardingSchema);
  const db = getDb();
  if (await getProfileByUserId(user.id)) throw new ApiError(409, 'You already have a profile.');
  const taken = () => db.select({ id: profiles.id }).from(profiles).where(eq(profiles.username, input.username)).get();
  if (await taken()) throw new ApiError(409, TAKEN, 'username_taken');
  const id = newId();
  try {
    await db.batch([
      db.insert(profiles).values({
        id,
        userId: user.id,
        username: input.username,
        intent: input.intent,
        businessName: input.businessName,
        province: input.province,
        city: input.city,
        contactEmail: user.email,
      }),
      ...tagStatements(id, input.professions, []).slice(2),
    ] as never);
  } catch (error) {
    // The unique constraints are the final arbiter: another sign-up took the link, or this member submitted twice.
    if (await getProfileByUserId(user.id)) throw new ApiError(409, 'You already have a profile.');
    if (await taken()) throw new ApiError(409, TAKEN, 'username_taken');
    throw error;
  }
  return { username: input.username };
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
