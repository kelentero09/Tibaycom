import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { authMock, call, count, createProfile, createUser, env, installFetchMock, one, outbound, setSubscription, setupTestPlatform, teardownTestPlatform } from './harness';

vi.mock('@/server/auth', () => authMock());

import { POST as adminAction } from '@/app/api/admin/actions/[action]/route';
import { PATCH as updateProfile, POST as createProfileRoute } from '@/app/api/profile/route';
import { POST as acceptQuotation } from '@/app/api/q/[token]/accept/route';
import { PATCH as updateQuotation } from '@/app/api/quotations/[id]/route';
import { POST as shareQuotation } from '@/app/api/quotations/[id]/share/route';
import { POST as createQuotation } from '@/app/api/quotations/route';
import { POST as recordStat } from '@/app/api/stats/route';
import { attributionFromQuery, decodeAttribution, encodeAttribution } from '@/lib/attribution';
import { profileCompleteness } from '@/lib/completeness';
import { currentDay, currentPeriod } from '@/server/entitlements';
import { checkMilestones, FOUNDING_LIMIT, getInviteSummary, REFERRAL_REWARD_DAYS } from '@/server/growth';
import { runLifecycleEmails } from '@/server/lifecycle';
import { searchDirectory } from '@/server/profiles';
import { getQuotation } from '@/server/quotations';

const DAY = 86_400_000;
const profileUpdate = { intent: 'seeking_clients', businessName: 'Business pro', bio: '', professions: ['mason'], specializations: [], services: [], yearsExperience: null, province: 'Cebu', city: 'Argao', serviceAreas: [], phone: '', contactEmail: '', facebookUrl: '', messengerUrl: '', isPublished: true };
const manila = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date(Date.now() + offsetDays * DAY));
const quotation = (validUntil = manila(14)) => ({ clientName: 'Maria Santos', issueDate: manila(), validUntil, items: [{ type: 'labor', description: 'Roofing labor', quantity: 3, unit: 'days', unitPrice: 85_000 }] });
const subjects = () => outbound.emails.map((e) => e.subject);
const license = (id: string) => one<{ license_type: string; license_number: string; license_verified_at: number | null }>('SELECT license_type, license_number, license_verified_at FROM profiles WHERE id = ?', id);

async function addProject(profileId: string, id: string, createdAt: number, photos: number) {
  await env.DB.prepare('INSERT INTO projects (id, profile_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(id, profileId, `Project ${id}`, createdAt, createdAt).run();
  for (let i = 0; i < photos; i++)
    await env.DB.prepare('INSERT INTO project_photos (id, project_id, profile_id, key, size_bytes, sort_order, created_at) VALUES (?, ?, ?, ?, 10, ?, ?)').bind(`${id}-ph${i}`, id, profileId, `project/${id}/${i}.webp`, i, createdAt).run();
}

async function sharedQuotation(as: string, body = quotation()) {
  const id = String((await call(createQuotation, { as, body })).data.id);
  const token = String((await call(shareQuotation, { as, body: { enabled: true }, params: { id } })).data.shareToken);
  return { id, token };
}

beforeAll(async () => {
  await setupTestPlatform();
  installFetchMock();
  for (const id of ['pro', 'rival', 'newbie', 'home']) await createUser(id);
  await createUser('admin', { role: 'admin', twoFactor: true });
  for (const id of ['pro', 'rival']) await createProfile(id);
});
afterAll(teardownTestPlatform);

describe('licence verification', () => {
  it('needs both the type and the number, and keeps the number private until it is checked', async () => {
    expect((await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, licenseType: 'pcab' } })).status).toBe(422);
    expect((await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, licenseNumber: '12345' } })).status).toBe(422);
    expect((await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, licenseType: 'pcab', licenseNumber: '12345' } })).status).toBe(200);
    expect(await license('profile-pro')).toEqual({ license_type: 'pcab', license_number: '12345', license_verified_at: null });
    expect((await searchDirectory({ page: 1 })).results.find((r) => r.id === 'profile-pro')?.licenseVerified).toBe(false);
  });

  it('cannot be verified by the member, only by an administrator', async () => {
    const body = { profileId: 'profile-pro' };
    expect((await call(adminAction, { as: 'pro', body, params: { action: 'profile.verify_license' } })).status).toBe(403);
    // A member cannot set the verified date through their own profile form either.
    await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, licenseType: 'pcab', licenseNumber: '12345', licenseVerifiedAt: Date.now() } });
    expect((await license('profile-pro'))?.license_verified_at).toBeNull();
    expect((await call(adminAction, { as: 'admin', body: { profileId: 'profile-rival' }, params: { action: 'profile.verify_license' } })).status).toBe(409); // no number entered
    expect((await call(adminAction, { as: 'admin', body, params: { action: 'profile.verify_license' } })).status).toBe(200);
    expect((await license('profile-pro'))?.license_verified_at).toBeGreaterThan(0);
    expect((await searchDirectory({ page: 1 })).results.find((r) => r.id === 'profile-pro')?.licenseVerified).toBe(true);
  });

  it('keeps the badge through an unrelated edit and drops it when the number changes', async () => {
    await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, bio: 'New words', licenseType: 'pcab', licenseNumber: '12345' } });
    expect((await license('profile-pro'))?.license_verified_at).toBeGreaterThan(0);
    await call(updateProfile, { as: 'pro', method: 'PATCH', body: { ...profileUpdate, licenseType: 'pcab', licenseNumber: '99999' } });
    expect((await license('profile-pro'))?.license_verified_at).toBeNull();
    await call(adminAction, { as: 'admin', body: { profileId: 'profile-pro' }, params: { action: 'profile.verify_license' } });
    expect((await call(adminAction, { as: 'admin', body: { profileId: 'profile-pro' }, params: { action: 'profile.unverify_license' } })).status).toBe(200);
    expect((await license('profile-pro'))?.license_verified_at).toBeNull();
  });
});

describe('directory cards', () => {
  it('shows one work photo for a free page and the newest three projects for a Featured one', async () => {
    const now = Date.now();
    for (const owner of ['pro', 'rival']) for (let i = 1; i <= 4; i++) await addProject(`profile-${owner}`, `${owner}-p${i}`, now - (10 - i) * DAY, 2);
    await setSubscription('rival', { endsInDays: 20 });
    const { results } = await searchDirectory({ page: 1 });
    expect(results.find((r) => r.id === 'profile-pro')?.photoKeys).toEqual(['project/pro-p4/0.webp']);
    expect(results.find((r) => r.id === 'profile-rival')?.photoKeys).toEqual(['project/rival-p4/0.webp', 'project/rival-p3/0.webp', 'project/rival-p2/0.webp']);
  });
});

describe('quotation opened and accepted', () => {
  it('records the first open by the client and emails the professional once', async () => {
    const { id, token } = await sharedQuotation('pro');
    outbound.emails.length = 0;
    await call(recordStat, { as: 'pro', body: { kind: 'quotation_open', token } }); // the owner looking at their own link
    expect(await count('SELECT view_count AS n FROM quotations WHERE id = ?', id)).toBe(0);
    await call(recordStat, { body: { kind: 'quotation_open', token } });
    await call(recordStat, { body: { kind: 'quotation_open', token } });
    expect(await count('SELECT view_count AS n FROM quotations WHERE id = ?', id)).toBe(2);
    expect(subjects()).toEqual(['Maria Santos opened your quotation Q-' + currentPeriod().replace('-', '') + '-001']);
  });

  it('lets the client accept once, tells the professional, and refuses the owner', async () => {
    const { id, token } = await sharedQuotation('pro');
    outbound.emails.length = 0;
    expect((await call(acceptQuotation, { as: 'pro', body: { name: 'Me Myself' }, params: { token } })).status).toBe(403);
    expect((await call(acceptQuotation, { body: { name: 'M' }, params: { token } })).status).toBe(422);
    const first = await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token } });
    expect(first.status).toBe(200);
    expect(first.data.acceptedName).toBe('Maria Santos');
    const again = await call(acceptQuotation, { body: { name: 'Someone Else' }, params: { token } });
    expect(again.data).toEqual(first.data);
    expect(subjects()).toHaveLength(1);
    expect(subjects()[0]).toContain('Maria Santos accepted your quotation');
    expect((await one<{ accepted_name: string }>('SELECT accepted_name FROM quotations WHERE id = ?', id))?.accepted_name).toBe('Maria Santos');
  });

  it('withdraws the acceptance when the quotation is edited', async () => {
    const { id, token } = await sharedQuotation('pro');
    await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token } });
    expect((await call(updateQuotation, { as: 'pro', method: 'PATCH', body: { ...quotation(), clientName: 'Maria S.' }, params: { id } })).status).toBe(200);
    expect(await one('SELECT accepted_at, accepted_name FROM quotations WHERE id = ?', id)).toEqual({ accepted_at: null, accepted_name: '' });
  });

  it('refuses an expired quotation, a switched-off link and an unknown link', async () => {
    const expired = await sharedQuotation('rival', { ...quotation(manila(-1)), issueDate: manila(-10) });
    expect((await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token: expired.token } })).status).toBe(409);
    const off = await sharedQuotation('rival');
    await call(shareQuotation, { as: 'rival', body: { enabled: false }, params: { id: off.id } });
    expect((await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token: off.token } })).status).toBe(404);
    expect((await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token: 'x'.repeat(43) } })).status).toBe(404);
    expect(await count("SELECT COUNT(*) AS n FROM quotations WHERE user_id = 'rival' AND accepted_at IS NOT NULL")).toBe(0);
  });
});

describe('lifecycle emails', () => {
  it('welcomes a new professional and a new homeowner differently', async () => {
    outbound.emails.length = 0;
    expect((await call(createProfileRoute, { as: 'newbie', body: { username: 'new-builder', intent: 'seeking_clients', businessName: 'New Builder', professions: ['mason'], province: 'Cebu', city: 'Argao' } })).status).toBe(200);
    expect((await call(createProfileRoute, { as: 'home', body: { username: 'maria-home', intent: 'seeking_contractor', businessName: 'Maria', professions: [], province: 'Cebu', city: 'Argao' } })).status).toBe(200);
    expect(outbound.emails).toEqual([
      { to: ['newbie@tibay.test'], subject: 'Your Tibay PH page is live — 3 things to do next' },
      { to: ['home@tibay.test'], subject: 'Welcome to Tibay PH' },
    ]);
  });

  it('scores a page by what a client needs to see', () => {
    const empty = { username: 'x', avatarKey: null, bio: '', services: [], phone: '', facebookUrl: '', messengerUrl: '', projectsWithPhotos: 0 };
    expect(profileCompleteness(empty).percent).toBe(0);
    expect(profileCompleteness({ ...empty, avatarKey: 'a', phone: '0917 123 4567' }).percent).toBe(40);
    expect(profileCompleteness({ ...empty, avatarKey: 'a', bio: 'x'.repeat(40), services: ['Roofing'], messengerUrl: 'https://m.me/x', projectsWithPhotos: 1 }).missing).toEqual([]);
  });

  it('reminds an unfinished page once, a few days after sign-up, and never a homeowner or an opted-out member', async () => {
    outbound.emails.length = 0;
    expect((await runLifecycleEmails()).nudges).toBe(0); // created today: too early
    await env.DB.prepare("UPDATE profiles SET created_at = ? WHERE username IN ('new-builder', 'maria-home')").bind(Date.now() - 5 * DAY).run();
    await env.DB.prepare("UPDATE profiles SET created_at = ?, email_updates = 0 WHERE id = 'profile-rival'").bind(Date.now() - 5 * DAY).run();
    expect((await runLifecycleEmails()).nudges).toBe(1);
    expect(outbound.emails).toEqual([{ to: ['newbie@tibay.test'], subject: 'Finish your Tibay PH page — 5 steps left' }]);
    expect((await runLifecycleEmails()).nudges).toBe(0);
    expect(outbound.emails).toHaveLength(1);
  });

  it('sends the monthly summary once a month, only to pages that had visitors', async () => {
    await env.DB.prepare("UPDATE profiles SET created_at = ? WHERE id IN ('profile-pro', 'profile-rival')").bind(Date.now() - 40 * DAY).run();
    await env.DB.prepare("UPDATE profiles SET email_updates = 1 WHERE id = 'profile-rival'").run();
    await env.DB.prepare("INSERT INTO profile_stats (profile_id, day, kind, count) VALUES ('profile-pro', ?, 'view', 14)").bind(currentDay()).run();
    outbound.emails.length = 0;
    expect((await runLifecycleEmails()).digests).toBe(1);
    expect(outbound.emails).toEqual([{ to: ['pro@tibay.test'], subject: 'Your Tibay PH page: 14 visits in the last 30 days' }]);
    // Both pages are marked for this month, so nothing more goes out until the next one.
    expect(await count('SELECT COUNT(*) AS n FROM profiles WHERE last_digest_period = ?', currentPeriod())).toBe(2);
    expect((await runLifecycleEmails()).digests).toBe(0);
    expect(outbound.emails).toHaveLength(1);
  });
});

describe('getting the first users', () => {
  const complete = { ...profileUpdate, bio: 'Roofing and masonry for homes in southern Cebu since 2015.', services: ['Roofing'], phone: '0917 123 4567' };
  const profileOf = (username: string) => one<{ id: string; signup_source: string; referred_by_profile_id: string | null; referral_rewarded_at: number | null; founding_number: number | null }>('SELECT id, signup_source, referred_by_profile_id, referral_rewarded_at, founding_number FROM profiles WHERE username = ?', username);
  const join = (as: string, username: string, cookie?: string) =>
    call(createProfileRoute, { as, body: { username, intent: 'seeking_clients', businessName: `Builder ${as}`, professions: ['mason'], province: 'Cebu', city: 'Argao' }, headers: cookie ? { cookie } : undefined });

  it('reads the channel and the inviter from a tagged link', () => {
    expect(attributionFromQuery(new URLSearchParams('ref=Pro-Pro&src=quotation'))).toEqual({ ref: 'pro-pro', src: 'quotation' });
    expect(attributionFromQuery(new URLSearchParams('utm_source=fb-cebu-builders'))).toEqual({ ref: '', src: 'fb-cebu-builders' });
    expect(attributionFromQuery(new URLSearchParams('ref=pro-pro'))).toEqual({ ref: 'pro-pro', src: 'invite' });
    expect(attributionFromQuery(new URLSearchParams('page=2'))).toBeNull();
    expect(decodeAttribution(encodeAttribution({ ref: 'pro-pro', src: 'store' }))).toEqual({ ref: 'pro-pro', src: 'store' });
    expect(decodeAttribution('<script>')).toEqual({ ref: '', src: 'script' });
  });

  it('lets a Free member read an older quotation that is with a client, but not edit or reuse it', async () => {
    const { id, token } = await sharedQuotation('pro');
    await call(acceptQuotation, { body: { name: 'Maria Santos' }, params: { token } });
    await env.DB.prepare('UPDATE quotations SET created_at = ? WHERE id = ?').bind(Date.now() - 62 * DAY, id).run();
    await expect(getQuotation('pro', id)).rejects.toMatchObject({ status: 402 });
    expect((await getQuotation('pro', id, { forView: true })).readOnly).toBe(true);
    expect((await call(updateQuotation, { as: 'pro', method: 'PATCH', body: quotation(), params: { id } })).status).toBe(402);
    // An old draft that was never sent stays locked, and nobody else's quotation can be read this way.
    const draft = String((await call(createQuotation, { as: 'pro', body: quotation() })).data.id);
    await env.DB.prepare('UPDATE quotations SET created_at = ? WHERE id = ?').bind(Date.now() - 62 * DAY, draft).run();
    await expect(getQuotation('pro', draft, { forView: true })).rejects.toMatchObject({ status: 402 });
    await expect(getQuotation('rival', id, { forView: true })).rejects.toMatchObject({ status: 404 });
  });

  it('records where a new member came from and who invited them', async () => {
    for (const id of ['guest', 'walkin', 'lost']) await createUser(id);
    expect((await join('guest', 'guest-builder', 'other=1; tibay_src=quotation.pro-pro')).status).toBe(200);
    expect(await profileOf('guest-builder')).toMatchObject({ signup_source: 'quotation', referred_by_profile_id: 'profile-pro' });
    expect((await join('walkin', 'walkin-builder')).status).toBe(200);
    expect(await profileOf('walkin-builder')).toMatchObject({ signup_source: '', referred_by_profile_id: null });
    // A link naming a member who does not exist still records the channel.
    expect((await join('lost', 'lost-builder', 'tibay_src=store.nobody-here')).status).toBe(200);
    expect(await profileOf('lost-builder')).toMatchObject({ signup_source: 'store', referred_by_profile_id: null });
  });

  it('thanks the inviter once, and makes the builder a Founding Builder, when the invited page is complete', async () => {
    const guest = (await profileOf('guest-builder'))!;
    outbound.emails.length = 0;
    // Everything but the project photo: not complete yet, so nothing is handed out.
    await env.DB.prepare("UPDATE profiles SET avatar_key = 'avatar/guest.webp' WHERE id = ?").bind(guest.id).run();
    expect((await call(updateProfile, { as: 'guest', method: 'PATCH', body: { ...complete, businessName: 'Builder guest' } })).status).toBe(200);
    expect(await profileOf('guest-builder')).toMatchObject({ founding_number: null, referral_rewarded_at: null });
    expect(await count("SELECT COUNT(*) AS n FROM subscriptions WHERE user_id = 'pro'")).toBe(0);

    await addProject(guest.id, 'guest-p1', Date.now(), 1);
    await checkMilestones(guest.id);
    const after = (await profileOf('guest-builder'))!;
    expect(after.founding_number).toBe(1);
    expect(after.referral_rewarded_at).toBeGreaterThan(0);
    const reward = await one<{ status: string; price_amount: number; current_period_end: number }>("SELECT status, price_amount, current_period_end FROM subscriptions WHERE user_id = 'pro'");
    expect(reward).toMatchObject({ status: 'active', price_amount: 0 });
    expect(Math.round((reward!.current_period_end - Date.now()) / DAY)).toBe(REFERRAL_REWARD_DAYS);
    expect(subjects()).toEqual([`Builder guest joined from your invite — ${REFERRAL_REWARD_DAYS} days of Premium added`]);
    expect(await getInviteSummary('profile-pro')).toEqual({ invited: 1, completed: 1 });

    // Saving the page again changes nothing.
    await call(updateProfile, { as: 'guest', method: 'PATCH', body: { ...complete, businessName: 'Builder guest' } });
    await checkMilestones(guest.id);
    expect((await one<{ current_period_end: number }>("SELECT current_period_end FROM subscriptions WHERE user_id = 'pro'"))?.current_period_end).toBe(reward!.current_period_end);
    expect(subjects()).toHaveLength(1);
    expect((await profileOf('guest-builder'))?.founding_number).toBe(1);
  });

  it('lists complete pages ahead of incomplete ones, and finds a member by a province they serve', async () => {
    // The walk-in's page is empty but was touched most recently; the complete page still comes first among free pages.
    await env.DB.prepare("UPDATE profiles SET updated_at = ? WHERE username = 'walkin-builder'").bind(Date.now() + DAY).run();
    const { results } = await searchDirectory({ page: 1 });
    const order = results.map((r) => r.username);
    expect(order.indexOf('guest-builder')).toBeLessThan(order.indexOf('walkin-builder'));
    expect(results.find((r) => r.username === 'guest-builder')?.foundingBuilder).toBe(true);

    expect((await searchDirectory({ page: 1, province: 'Bohol' })).results).toHaveLength(0);
    await env.DB.prepare(`UPDATE profiles SET service_areas = '["Bohol"]' WHERE username = 'walkin-builder'`).run();
    expect((await searchDirectory({ page: 1, province: 'Bohol' })).results.map((r) => r.username)).toEqual(['walkin-builder']);
    // A city search is about where the business is, so a served province does not match it.
    expect((await searchDirectory({ page: 1, province: 'Bohol', city: 'Tagbilaran City' })).results).toHaveLength(0);
  });

  it('stops handing out Founding Builder numbers after the first hundred', async () => {
    const now = Date.now();
    const statements = [];
    for (let n = 2; n <= FOUNDING_LIMIT; n++) {
      statements.push(env.DB.prepare('INSERT INTO user (id, name, email, email_verified, role, banned, two_factor_enabled, created_at, updated_at) VALUES (?, ?, ?, 1, ?, 0, 0, ?, ?)').bind(`early-${n}`, `Early ${n}`, `early-${n}@tibay.test`, 'user', now, now));
      statements.push(env.DB.prepare("INSERT INTO profiles (id, user_id, username, business_name, province, city, founding_number, created_at, updated_at) VALUES (?, ?, ?, ?, 'Cebu', 'Argao', ?, ?, ?)").bind(`profile-early-${n}`, `early-${n}`, `early-${n}`, `Early ${n}`, n, now, now));
    }
    await env.DB.batch(statements);
    const late = (await profileOf('walkin-builder'))!;
    await env.DB.prepare(`UPDATE profiles SET avatar_key = 'avatar/walkin.webp', bio = ?, services = '["Roofing"]', phone = '0917 000 0000' WHERE id = ?`).bind(complete.bio, late.id).run();
    await addProject(late.id, 'walkin-p1', now, 1);
    await checkMilestones(late.id);
    expect((await profileOf('walkin-builder'))?.founding_number).toBeNull();
    expect(await count('SELECT COUNT(*) AS n FROM profiles WHERE founding_number IS NOT NULL')).toBe(FOUNDING_LIMIT);
  });
});

describe('sample data', () => {
  it('is removed by an administrator without touching real members', async () => {
    await createUser('demo_u_sample');
    await createProfile('demo_u_sample', 'sample-builder');
    await addProject('profile-demo_u_sample', 'demo_proj_0001', Date.now(), 1);
    await env.BUCKET.put('project/demo_u_sample/de0de0de-1111-4111-8111-111111111111.jpg', new Uint8Array([1]));
    await env.BUCKET.put('project/pro/11111111-1111-4111-8111-111111111111.webp', new Uint8Array([1]));
    const realUsers = await count("SELECT COUNT(*) AS n FROM user WHERE id NOT LIKE 'demo%'");

    expect((await call(adminAction, { as: 'pro', body: {}, params: { action: 'demo.remove' } })).status).toBe(403);
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = 'demo_u_sample'")).toBe(1);

    expect((await call(adminAction, { as: 'admin', body: {}, params: { action: 'demo.remove' } })).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id LIKE 'demo%'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM profiles WHERE id = 'profile-demo_u_sample'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM projects WHERE id = 'demo_proj_0001'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id NOT LIKE 'demo%'")).toBe(realUsers);
    expect(await count("SELECT COUNT(*) AS n FROM profiles WHERE id = 'profile-pro'")).toBe(1);
    expect((await env.BUCKET.list({ prefix: 'project/demo_u_' })).objects).toHaveLength(0);
    expect(await env.BUCKET.head('project/pro/11111111-1111-4111-8111-111111111111.webp')).not.toBeNull();
    expect(await one<{ metadata: string }>("SELECT metadata FROM audit_logs WHERE action = 'admin.demo.remove'")).toMatchObject({ metadata: expect.stringContaining('"members":1') });
  });
});
