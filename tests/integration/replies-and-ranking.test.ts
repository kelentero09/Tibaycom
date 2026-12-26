import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { authMock, call, count, createProfile, createUser, env, installFetchMock, one, outbound, setSubscription, setupTestPlatform, teardownTestPlatform } from './harness';

vi.mock('@/server/auth', () => authMock());

import { POST as proReply } from '@/app/api/inbox/[id]/messages/route';
import { POST as sendInquiry } from '@/app/api/inquiries/[username]/route';
import { POST as clientReply } from '@/app/api/r/[token]/messages/route';
import { countUnreadSentRequests, getThreadByToken, listSentRequests, markClientRead, MAX_THREAD_MESSAGES } from '@/server/inquiries';
import { runDailyMaintenance } from '@/server/maintenance';
import { getSystemHealth } from '@/server/admin/queries';
import { searchDirectory } from '@/server/profiles';

let ip = 0;
/** Each call from a fresh address, so the per-IP inquiry rate limit never interferes. */
const fromNewIp = () => ({ 'cf-connecting-ip': `198.51.100.${++ip}` });
const tokenOf = (url: unknown) => String(url).split('/r/')[1]!;

async function request(username: string, contact = 'client@example.com', as?: string) {
  const res = await call(sendInquiry, { as, body: { name: 'Lia Cruz', contact, message: 'Quotation for a bungalow please.', turnstileToken: 'ok' }, params: { username }, headers: fromNewIp() });
  expect(res.status).toBe(200);
  const token = tokenOf(res.data.threadUrl);
  const row = await one<{ id: string }>('SELECT id FROM inquiries WHERE thread_token = ?', token);
  return { token, id: row!.id, data: res.data };
}

beforeAll(async () => {
  await setupTestPlatform();
  installFetchMock();
  for (const id of ['pro1', 'pro2', 'client', 'free1', 'prem1', 'free2']) await createUser(id);
  for (const id of ['pro1', 'pro2', 'free1', 'prem1', 'free2']) await createProfile(id);
});
afterAll(teardownTestPlatform);

describe('two-way quotation requests', () => {
  it('gives the client a private conversation link and says whether replies will be emailed', async () => {
    const withEmail = await request('pro-pro1');
    expect(withEmail.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(withEmail.data.emailReplies).toBe(true);
    const withPhone = await request('pro-pro1', '0917 555 1234');
    expect(withPhone.data.emailReplies).toBe(false);
  });

  it('lets the professional reply, emails the client, and shows it on the client page', async () => {
    const { token, id } = await request('pro-pro1');
    outbound.emails.length = 0;
    const res = await call(proReply, { as: 'pro1', body: { body: 'Hello! Can we visit the site on Monday?' }, params: { id } });
    expect(res.status).toBe(200);
    expect(res.data.emailed).toBe(true);
    expect(outbound.emails.some((e) => e.to.includes('client@example.com'))).toBe(true);
    const thread = await getThreadByToken(token);
    expect(thread?.messages.map((m) => [m.sender, m.body])).toEqual([['pro', 'Hello! Can we visit the site on Monday?']]);
    expect(await one('SELECT status FROM inquiries WHERE id = ?', id)).toEqual({ status: 'read' });
  });

  it('lets the client answer through the link, which reopens the request and emails the professional', async () => {
    const { token, id } = await request('pro-pro1');
    await call(proReply, { as: 'pro1', body: { body: 'Noted.' }, params: { id } });
    outbound.emails.length = 0;
    const res = await call(clientReply, { body: { body: 'Monday works, thank you.' }, params: { token }, headers: fromNewIp() });
    expect(res.status).toBe(200);
    expect(await one('SELECT status FROM inquiries WHERE id = ?', id)).toEqual({ status: 'new' });
    expect(outbound.emails.some((e) => e.to.includes('pro1@tibay.test'))).toBe(true);
    expect((await getThreadByToken(token))?.messages.map((m) => m.sender)).toEqual(['pro', 'client']);
  });

  it('never lets another professional or a wrong token into a conversation', async () => {
    const { id } = await request('pro-pro1');
    expect((await call(proReply, { as: 'pro2', body: { body: 'Not mine' }, params: { id } })).status).toBe(404);
    expect((await call(clientReply, { body: { body: 'Guess' }, params: { token: 'A'.repeat(43) }, headers: fromNewIp() })).status).toBe(404);
    expect((await call(clientReply, { body: { body: 'Guess' }, params: { token: "' OR 1=1 --" }, headers: fromNewIp() })).status).toBe(404);
    expect(await count('SELECT COUNT(*) AS n FROM inquiry_messages WHERE inquiry_id = ?', id)).toBe(0);
  });

  it('creates a link for an old request on the first reply', async () => {
    await env.DB.prepare("INSERT INTO inquiries (id, profile_id, name, contact, message) VALUES ('legacy', 'profile-pro1', 'Old Client', 'old@example.com', 'Old request')").run();
    const res = await call(proReply, { as: 'pro1', body: { body: 'Sorry for the late reply' }, params: { id: 'legacy' } });
    expect(res.status).toBe(200);
    const token = (await one<{ thread_token: string }>("SELECT thread_token FROM inquiries WHERE id = 'legacy'"))!.thread_token;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.data.threadUrl).toContain(token);
  });

  it('stops replies once the professional is suspended', async () => {
    const { token } = await request('pro-pro2');
    await env.DB.prepare("UPDATE profiles SET status = 'suspended' WHERE id = 'profile-pro2'").run();
    expect((await call(clientReply, { body: { body: 'Hello?' }, params: { token }, headers: fromNewIp() })).status).toBe(410);
    await env.DB.prepare("UPDATE profiles SET status = 'active' WHERE id = 'profile-pro2'").run();
  });

  it('caps the length of one conversation', async () => {
    const { id } = await request('pro-pro2');
    const stmt = env.DB.prepare("INSERT INTO inquiry_messages (id, inquiry_id, sender, body) VALUES (?, ?, 'client', 'x')");
    await env.DB.batch(Array.from({ length: MAX_THREAD_MESSAGES }, (_, i) => stmt.bind(`cap-${i}`, id)));
    const res = await call(proReply, { as: 'pro2', body: { body: 'One more' }, params: { id } });
    expect(res.status).toBe(409);
  });

  it('lists requests a signed-in member sent, with unread replies', async () => {
    const { token, id } = await request('pro-pro1', '0917 000 1111', 'client');
    expect((await listSentRequests('client')).map((r) => r.id)).toContain(id);
    expect(await countUnreadSentRequests('client')).toBe(0);
    await call(proReply, { as: 'pro1', body: { body: 'Got it' }, params: { id } });
    expect(await countUnreadSentRequests('client')).toBe(1);
    expect((await listSentRequests('client')).find((r) => r.id === id)?.unread).toBe(true);
    const thread = await getThreadByToken(token);
    await markClientRead(thread!.inquiry.id);
    expect(await countUnreadSentRequests('client')).toBe(0);
  });

  it('keeps an active conversation past the retention window of its first message', async () => {
    const { id } = await request('pro-pro1');
    const old = Date.now() - 200 * 86_400_000;
    await env.DB.prepare('UPDATE inquiries SET created_at = ?, last_message_at = ? WHERE id = ?').bind(old, Date.now(), id).run();
    await env.DB.prepare("INSERT INTO inquiries (id, profile_id, name, contact, message, created_at, last_message_at) VALUES ('stale', 'profile-pro1', 'X', 'x', 'stale', ?, ?)").bind(old, old).run();
    await runDailyMaintenance();
    expect(await count('SELECT COUNT(*) AS n FROM inquiries WHERE id = ?', id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM inquiries WHERE id = 'stale'")).toBe(0);
  });
});

describe('Premium ranking', () => {
  it('lists Premium profiles first in the directory and marks them', async () => {
    // free2 was updated most recently, yet Premium still leads.
    await env.DB.prepare("UPDATE profiles SET updated_at = ? WHERE id = 'profile-free2'").bind(Date.now() + 60_000).run();
    await setSubscription('prem1', { endsInDays: 30 });
    const { results } = await searchDirectory({ page: 1 });
    expect(results[0]?.username).toBe('pro-prem1');
    expect(results[0]?.isPremium).toBe(true);
    expect(results.find((r) => r.username === 'pro-free2')?.isPremium).toBe(false);
  });

  it('stops ranking a lapsed Premium immediately', async () => {
    await setSubscription('prem1', { endsInDays: -1 });
    const { results } = await searchDirectory({ page: 1 });
    expect(results.find((r) => r.username === 'pro-prem1')?.isPremium).toBe(false);
    expect(results[0]?.username).toBe('pro-free2');
    await setSubscription('prem1', { endsInDays: 30 });
  });
});

describe('general directory search', () => {
  const names = async (q: string) => (await searchDirectory({ page: 1, q })).results.map((r) => r.username).sort();

  beforeAll(async () => {
    await env.DB.prepare(`UPDATE profiles SET bio = 'We fix roof leaks and gutters.', services = '["Waterproofing"]', city = 'Mandaue City' WHERE id = 'profile-pro1'`).run();
    await env.DB.prepare("INSERT INTO profile_professions (profile_id, profession) VALUES ('profile-pro2', 'electrician')").run();
    await env.DB.prepare("INSERT INTO projects (id, profile_id, title, description) VALUES ('proj-search', 'profile-pro2', 'Bathroom renovation', 'Full retiling of a small bathroom')").run();
  });

  it('finds a page by what it says it does, not only by its name', async () => {
    expect(await names('roof')).toEqual(['pro-pro1']);
    expect(await names('waterproofing')).toEqual(['pro-pro1']);
    expect(await names('Business pro2')).toEqual(['pro-pro2']);
  });

  it('finds a page by its trade and by its projects', async () => {
    expect(await names('electricians')).toEqual(['pro-pro2']);
    expect(await names('bathroom')).toEqual(['pro-pro2']);
  });

  it('matches every word, so a place narrows the search', async () => {
    expect(await names('roof leak in Mandaue')).toEqual(['pro-pro1']);
    expect(await names('electrician Argao')).toEqual(['pro-pro2']);
    expect(await names('electrician Mandaue')).toEqual([]);
    expect(await names('Cebu')).toContain('pro-free1');
  });

  it('treats search symbols as plain text', async () => {
    expect(await names('100%_')).toEqual([]);
    expect((await names("o'brien % _ \\")).length).toBe(0);
  });
});

describe('directory order chosen by the visitor', () => {
  const order = async (sort: 'rating_high' | 'rating_low' | 'reviews' | 'name_az' | 'name_za') => (await searchDirectory({ page: 1, sort })).results.map((r) => r.username);

  beforeAll(async () => {
    const review = (id: string, profile: string, author: string, rating: number) =>
      env.DB.prepare("INSERT INTO reviews (id, profile_id, author_user_id, rating, body) VALUES (?, ?, ?, ?, 'Good work on our house.')").bind(id, profile, author, rating).run();
    await review('rev-a', 'profile-pro1', 'client', 5); // pro1: 5.0 from one review
    await review('rev-b', 'profile-pro2', 'client', 3); // pro2: 3.5 from two reviews
    await review('rev-c', 'profile-pro2', 'free1', 4);
  });

  it('sorts by rating either way, with unrated pages always last', async () => {
    const high = await order('rating_high');
    expect(high.slice(0, 2)).toEqual(['pro-pro1', 'pro-pro2']);
    const low = await order('rating_low');
    expect(low.slice(0, 2)).toEqual(['pro-pro2', 'pro-pro1']);
    expect(high).toHaveLength(5);
    expect(new Set(high.slice(2))).toEqual(new Set(low.slice(2)));
  });

  it('sorts by number of reviews', async () => {
    expect((await order('reviews')).slice(0, 2)).toEqual(['pro-pro2', 'pro-pro1']);
  });

  it('ignores a hidden review when sorting', async () => {
    await env.DB.prepare("UPDATE reviews SET status = 'hidden' WHERE id = 'rev-a'").run();
    expect((await order('rating_high'))[0]).toBe('pro-pro2');
    await env.DB.prepare("UPDATE reviews SET status = 'active' WHERE id = 'rev-a'").run();
  });

  it('sorts by name in both directions, whatever the plan', async () => {
    const az = await order('name_az');
    expect(az).toEqual(['pro-free1', 'pro-free2', 'pro-prem1', 'pro-pro1', 'pro-pro2']);
    expect(await order('name_za')).toEqual([...az].reverse());
  });

  it('keeps Premium first when no order is chosen', async () => {
    expect((await searchDirectory({ page: 1 })).results[0]?.username).toBe('pro-prem1');
  });
});

describe('admin system page', () => {
  it('reads the table counts and the database size without a query D1 refuses', async () => {
    const { counts, dbLatencyMs } = await getSystemHealth();
    expect(Number(counts.users)).toBeGreaterThanOrEqual(6);
    expect(Number(counts.profiles)).toBe(5);
    expect(Number(counts.dbBytes)).toBeGreaterThan(0);
    expect(dbLatencyMs).toBeGreaterThanOrEqual(0);
  });
});
