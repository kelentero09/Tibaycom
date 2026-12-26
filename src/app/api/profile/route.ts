import { eq } from 'drizzle-orm';
import { onboardingSchema, profileUpdateSchema } from '@/lib/validation';
import { getDb, newId, schema } from '@/server/db';
import { checkMilestones, readSignupAttribution } from '@/server/growth';
import { ApiError, parseBody, route } from '@/server/http';
import { sendWelcomeEmail } from '@/server/lifecycle';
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
  // Where this member came from: the channel, and the builder whose link brought them (never themselves: they have no page yet).
  const attribution = await readSignupAttribution(request).catch(() => ({ signupSource: '', referredByProfileId: null }));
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
        ...attribution,
      }),
      ...tagStatements(id, input.professions, []).slice(2),
    ] as never);
  } catch (error) {
    // The unique constraints are the final arbiter: another sign-up took the link, or this member submitted twice.
    if (await getProfileByUserId(user.id)) throw new ApiError(409, 'You already have a profile.');
    if (await taken()) throw new ApiError(409, TAKEN, 'username_taken');
    throw error;
  }
  // Never lets a mail problem undo a sign-up that has already succeeded.
  await sendWelcomeEmail({ email: user.email, name: user.name }, { username: input.username, intent: input.intent }).catch((error) => console.error('[profile] welcome email failed', error));
  return { username: input.username };
});

export const PATCH = route({ access: 'user', limit: { name: 'profile-update', max: 60, windowSeconds: 3600 } }, async ({ request, user }) => {
  const input = await parseBody(request, profileUpdateSchema);
  const profile = await requireOwnProfile(user.id);
  const db = getDb();
  const { professions, specializations, ...fields } = input;
  // A verification belongs to one licence number: changing or removing the number removes the badge until it is checked again.
  const licenseChanged = fields.licenseType !== profile.licenseType || fields.licenseNumber !== profile.licenseNumber;
  await db.batch([
    db.update(profiles).set({ ...fields, ...(licenseChanged ? { licenseVerifiedAt: null } : {}), updatedAt: new Date() }).where(eq(profiles.id, profile.id)),
    ...tagStatements(profile.id, professions, specializations),
  ] as never);
  await checkMilestones(profile.id);
  return { ok: true };
});
