import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { authMock, call, count, createProfile, createUser, env, installFetchMock, one, setSubscription, setupTestPlatform, teardownTestPlatform } from './harness';

vi.mock('@/server/auth', () => authMock());

import { POST as sendInquiry } from '@/app/api/inquiries/[username]/route';
import { POST as shareQuotation } from '@/app/api/quotations/[id]/share/route';
import { POST as createQuotation } from '@/app/api/quotations/route';
import { POST as recordStat } from '@/app/api/stats/route';
import { averageStay, getAnalytics } from '@/server/analytics';
import { currentDay } from '@/server/entitlements';
import { runDailyMaintenance } from '@/server/maintenance';
import { searchDirectory } from '@/server/profiles';
import { getDirectoryPosition, getProfileStats, pageValueLines } from '@/server/stats';

const DAY = 86_400_000;
const quotation = { clientName: 'Maria Santos', issueDate: '2026-11-01', validUntil: '2026-12-01', items: [{ type: 'labor', description: 'Roofing labor', quantity: 3, unit: 'days', unitPrice: 85_000 }] };
const total = (kind: string, profileId = 'profile-owner') => count('SELECT COALESCE(SUM(count), 0) AS n FROM profile_stats WHERE profile_id = ? AND kind = ?', profileId, kind);
const addStat = (day: string, kind: string, n: number) => env.DB.prepare('INSERT INTO profile_stats (profile_id, day, kind, count) VALUES (?, ?, ?, ?)').bind('profile-owner', day, kind, n).run();

beforeAll(async () => {
  await setupTestPlatform();
  installFetchMock();
  for (const id of ['owner', 'rival']) {
    await createUser(id);
    await createProfile(id);
  }
});
afterAll(teardownTestPlatform);

describe('page statistics', () => {
  it('counts visits from guests and other members, but never the owner', async () => {
    expect((await call(recordStat, { body: { kind: 'view', username: 'pro-owner' } })).status).toBe(200);
    expect((await call(recordStat, { as: 'rival', body: { kind: 'view', username: 'PRO-OWNER' } })).status).toBe(200);
    expect((await call(recordStat, { as: 'owner', body: { kind: 'view', username: 'pro-owner' } })).status).toBe(200);
    expect(await total('view')).toBe(2);
    expect(await total('view', 'profile-rival')).toBe(0);
  });

  it('counts taps on contact details separately', async () => {
    await call(recordStat, { body: { kind: 'contact', username: 'pro-owner' } });
    expect(await total('contact')).toBe(1);
    expect(await total('view')).toBe(2);
  });

  it('records nothing for a hidden, suspended or unknown page, and does not reveal which', async () => {
    await env.DB.prepare("UPDATE profiles SET is_published = 0 WHERE id = 'profile-rival'").run();
    expect((await call(recordStat, { body: { kind: 'view', username: 'pro-rival' } })).status).toBe(200);
    await env.DB.prepare("UPDATE profiles SET is_published = 1, status = 'suspended' WHERE id = 'profile-rival'").run();
    expect((await call(recordStat, { body: { kind: 'view', username: 'pro-rival' } })).status).toBe(200);
    expect((await call(recordStat, { body: { kind: 'view', username: 'nobody-here' } })).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM profile_stats WHERE profile_id != ?', 'profile-owner')).toBe(0);
    await env.DB.prepare("UPDATE profiles SET status = 'active' WHERE id = 'profile-rival'").run();
  });

  it('counts a client opening a shared quotation, not the professional', async () => {
    const id = String((await call(createQuotation, { as: 'owner', body: quotation })).data.id);
    const token = String((await call(shareQuotation, { as: 'owner', body: { enabled: true }, params: { id } })).data.shareToken);
    await call(recordStat, { body: { kind: 'quotation_open', token } });
    await call(recordStat, { as: 'owner', body: { kind: 'quotation_open', token } });
    expect(await total('quotation_open')).toBe(1);
    // A well-formed token that matches no quotation is ignored.
    expect((await call(recordStat, { body: { kind: 'quotation_open', token: 'x'.repeat(43) } })).status).toBe(200);
    expect(await total('quotation_open')).toBe(1);
  });

  it('rejects malformed input and cross-site requests', async () => {
    expect((await call(recordStat, { body: { kind: 'purchase', username: 'pro-owner' } })).status).toBe(422);
    expect((await call(recordStat, { body: { kind: 'quotation_open', token: 'short' } })).status).toBe(422);
    expect((await call(recordStat, { body: { kind: 'view', username: 'pro-owner' }, origin: 'https://evil.example' })).status).toBe(403);
    expect(await total('view')).toBe(2);
  });

  it('stops counting from one address after the rate limit', async () => {
    const headers = { 'cf-connecting-ip': '198.51.100.77' };
    let blocked = 0;
    for (let i = 0; i < 122; i++) if ((await call(recordStat, { body: { kind: 'view', username: 'pro-rival' }, headers })).status === 429) blocked++;
    expect(blocked).toBe(2);
    expect(await total('view', 'profile-rival')).toBe(120);
  });

  it('summarises the last 30 days against the 30 days before', async () => {
    const now = Date.now();
    await addStat(currentDay(new Date(now - 10 * DAY)), 'view', 5);
    await addStat(currentDay(new Date(now - 29 * DAY)), 'view', 1); // oldest day still inside the window
    await addStat(currentDay(new Date(now - 30 * DAY)), 'view', 7); // previous window
    await addStat(currentDay(new Date(now - 59 * DAY)), 'view', 3);
    await addStat(currentDay(new Date(now - 60 * DAY)), 'view', 100); // older than both windows
    await call(sendInquiry, { body: { name: 'Ana Reyes', contact: '0917 123 4567', message: 'Kailangan ko po ng quotation para sa bubong.', turnstileToken: 'token' }, params: { username: 'pro-owner' } });
    expect(await getProfileStats('profile-owner', now)).toEqual({
      views: { current: 8, previous: 10 },
      contacts: { current: 1, previous: 0 },
      quotationOpens: { current: 1, previous: 0 },
      requests: { current: 1, previous: 0 },
    });
  });

  describe('directory position', () => {
    type Row = Parameters<typeof getDirectoryPosition>[0];
    const load = async (userId: string) => {
      const row = (await one<{ id: string; user_id: string; province: string; intent: string; status: string; is_published: number; updated_at: number }>('SELECT * FROM profiles WHERE user_id = ?', userId))!;
      return { id: row.id, userId: row.user_id, province: row.province, intent: row.intent, status: row.status, isPublished: !!row.is_published, updatedAt: new Date(row.updated_at) } satisfies Row;
    };

    beforeAll(async () => {
      // Five more professionals in Cebu, each updated a minute after the one before; 'p4' and 'p5' are Premium.
      for (let i = 1; i <= 5; i++) {
        await createUser(`p${i}`);
        await createProfile(`p${i}`);
        await env.DB.prepare('UPDATE profiles SET updated_at = ? WHERE user_id = ?').bind(Date.now() + i * 60_000, `p${i}`).run();
      }
      await setSubscription('p4', { endsInDays: 30 });
      await setSubscription('p5', { endsInDays: 30 });
      // One professional elsewhere and one homeowner in Cebu must not be counted.
      await createUser('far');
      await createProfile('far');
      await env.DB.prepare("UPDATE profiles SET province = 'Bohol' WHERE user_id = 'far'").run();
      await createUser('home');
      await createProfile('home');
      await env.DB.prepare("UPDATE profiles SET intent = 'seeking_contractor' WHERE user_id = 'home'").run();
    });

    it('matches the order of the real directory for every listed page', async () => {
      const order = (await searchDirectory({ page: 1, province: 'Cebu' })).results.map((r) => r.id);
      expect(order).toHaveLength(7);
      expect(order.slice(0, 2)).toEqual(['profile-p5', 'profile-p4']);
      for (const [index, profileId] of order.entries()) {
        const userId = profileId.replace('profile-', '');
        const position = await getDirectoryPosition(await load(userId), ['p4', 'p5'].includes(userId));
        expect(position, userId).toMatchObject({ position: index + 1, total: 7, premiumTotal: 2, province: 'Cebu' });
      }
    });

    it('tells a free member how many Premium pages are above them, and a Premium member only those ahead', async () => {
      expect((await getDirectoryPosition(await load('p1'), false))?.premiumAhead).toBe(2);
      expect((await getDirectoryPosition(await load('p5'), true))?.premiumAhead).toBe(0);
      expect((await getDirectoryPosition(await load('p4'), true))?.premiumAhead).toBe(1);
    });

    it('is not given for a page that is not listed', async () => {
      expect(await getDirectoryPosition(await load('home'), false)).toBeNull();
      expect(await getDirectoryPosition({ ...(await load('p1')), isPublished: false }, false)).toBeNull();
      expect(await getDirectoryPosition({ ...(await load('p1')), status: 'suspended' }, false)).toBeNull();
    });

    it('writes the value sentences for the renewal and expiry emails', async () => {
      const position = (await getDirectoryPosition(await load('owner'), false))!;
      expect(await pageValueLines('owner', false)).toEqual([
        'In the last 30 days your page had 8 visits, 1 contact tap and 1 request.',
        `Your page is now listed number ${position.position} of 7 professionals in Cebu, below 2 Premium pages.`,
      ]);
      expect(await pageValueLines('p5', true)).toEqual(['With Premium your page is listed number 1 of 7 professionals in Cebu, ahead of every free page.']);
      expect(await pageValueLines('home', false)).toEqual([]);
      expect(await pageValueLines('no-such-user', false)).toEqual([]);
    });
  });

  it('prunes statistics older than the retention period in the nightly job', async () => {
    await addStat(currentDay(new Date(Date.now() - 900 * DAY)), 'view', 9);
    const before = await total('view');
    await runDailyMaintenance();
    expect(await count("SELECT COUNT(*) AS n FROM profile_stats WHERE day < ?", currentDay(new Date(Date.now() - 801 * DAY)))).toBe(0);
    expect(await total('view')).toBe(before - 9); // everything the dashboard can still show is kept
  });

  describe('time on page', () => {
    const stay = (seconds: number, first: boolean, as?: string) => call(recordStat, { as, body: { kind: 'stay', username: 'pro-p1', seconds, first } });

    it('adds up the seconds and counts each timed visit once', async () => {
      await stay(40, true);
      await stay(20, false); // the same visitor came back to the tab
      await stay(120, true);
      expect(await total('stay_seconds', 'profile-p1')).toBe(180);
      expect(await total('stay_visits', 'profile-p1')).toBe(2);
    });

    it('ignores the owner and refuses impossible durations', async () => {
      expect((await stay(60, true, 'p1')).status).toBe(200);
      expect((await stay(0, true)).status).toBe(422);
      expect((await stay(1801, true)).status).toBe(422);
      expect((await stay(12.5, true)).status).toBe(422);
      expect(await total('stay_seconds', 'profile-p1')).toBe(180);
      expect(await total('stay_visits', 'profile-p1')).toBe(2);
    });
  });

  describe('dashboard', () => {
    // Fixed "now": 16 December 2026, 10:00 in Manila.
    const now = Date.UTC(2026, 11, 16, 2);
    const put = (day: string, kind: string, n: number) => env.DB.prepare('INSERT INTO profile_stats (profile_id, day, kind, count) VALUES (?, ?, ?, ?)').bind('profile-p2', day, kind, n).run();

    beforeAll(async () => {
      await put('2026-12-16', 'view', 4); // today
      await put('2026-12-16', 'stay_seconds', 300);
      await put('2026-12-16', 'stay_visits', 3);
      await put('2026-12-10', 'view', 6); // first day of the 7-day window
      await put('2026-12-09', 'view', 5); // the day before it
      await put('2026-12-03', 'view', 2); // first day of the previous 7-day window
      await put('2026-12-02', 'view', 50); // before both
      await put('2026-11-17', 'contact', 3); // first day of the 30-day window
      await put('2026-09-17', 'request', 2); // first day of the 13-week window
      await put('2026-09-16', 'request', 9); // the day before it
      await put('2026-01-15', 'quotation_open', 7); // first month of the 12-month window
      await put('2025-12-31', 'quotation_open', 11); // last day of the year before
      await put('2025-01-01', 'quotation_open', 1); // first day of the year before
      await put('2024-12-31', 'quotation_open', 99); // older than both years
    });

    it('gives one point per day for 7 days, with the week before for comparison', async () => {
      const a = await getAnalytics('profile-p2', '7d', now);
      expect(a.unit).toBe('day');
      expect(a.points.map((p) => p.key)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
      expect(a.points.map((p) => p.views)).toEqual([6, 0, 0, 0, 0, 0, 4]);
      expect(a.points[6]).toMatchObject({ label: 'Dec 16', title: 'Wed, Dec 16', staySeconds: 300, stayVisits: 3 });
      expect(a.current.views).toBe(10);
      expect(a.previous.views).toBe(7);
      expect(averageStay(a.current)).toBe(100);
      expect(averageStay(a.previous)).toBeNull();
    });

    it('gives 30 daily points for the month view', async () => {
      const a = await getAnalytics('profile-p2', '30d', now);
      expect(a.points).toHaveLength(30);
      expect(a.points[0]).toMatchObject({ key: '2026-11-17', contacts: 3 });
      expect(a.current).toMatchObject({ views: 67, contacts: 3 });
      expect(a.previous.views).toBe(0);
    });

    it('groups the 3-month view into 13 weeks that end today', async () => {
      const a = await getAnalytics('profile-p2', '3m', now);
      expect(a.unit).toBe('week');
      expect(a.points).toHaveLength(13);
      expect(a.points[0]).toMatchObject({ key: '2026-09-17', title: 'Sep 17 – Sep 23', requests: 2 });
      expect(a.points[12]).toMatchObject({ key: '2026-12-10', title: 'Dec 10 – Dec 16', views: 10 });
      expect(a.points[11]!.views).toBe(7); // Dec 3 – Dec 9
      expect(a.points[10]!.views).toBe(50); // Nov 26 – Dec 2
      expect(a.current.requests).toBe(2);
      expect(a.previous.requests).toBe(9);
    });

    it('groups the 12-month view by calendar month against the 12 months before', async () => {
      const a = await getAnalytics('profile-p2', '12m', now);
      expect(a.unit).toBe('month');
      expect(a.points.map((p) => p.key)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
      expect(a.points[0]).toMatchObject({ label: 'Jan', title: 'January 2026', quotationOpens: 7 });
      expect(a.points[11]!.views).toBe(67);
      expect(a.points[8]!.requests).toBe(11);
      expect(a.current.quotationOpens).toBe(7);
      expect(a.previous.quotationOpens).toBe(12);
    });

    it('returns zeros, not holes, for a page nobody has visited', async () => {
      const a = await getAnalytics('profile-p3', '30d', now);
      expect(a.points).toHaveLength(30);
      expect(a.points.every((p) => p.views === 0 && p.stayVisits === 0)).toBe(true);
      expect(a.current).toEqual({ views: 0, contacts: 0, requests: 0, quotationOpens: 0, staySeconds: 0, stayVisits: 0 });
    });
  });
});
