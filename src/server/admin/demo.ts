import 'server-only';
import { getEnv } from '../db';

/** Sample content comes from `scripts/seed-demo.mjs`: every row id starts with `demo_`, and its accounts with `demo_u_`. */
const DEMO_ID = `LIKE 'demo\\_%' ESCAPE '\\'`;
const DEMO_TABLES = ['reviews', 'inquiry_messages', 'inquiries', 'project_updates', 'project_photos', 'projects', 'subscriptions'];
const IMAGE_KINDS = ['avatar', 'logo', 'cover', 'project'];

/**
 * Permanently removes the sample members and everything they own (profiles, projects, photos, reviews), leaving real
 * members untouched. Same steps as `node scripts/seed-demo.mjs --production --remove`. Safe to run twice.
 */
export async function removeDemoData() {
  const { DB, BUCKET } = getEnv();
  const before = await DB.prepare(`SELECT COUNT(*) AS n FROM user WHERE id ${DEMO_ID}`).first<{ n: number }>();
  await DB.batch([
    ...DEMO_TABLES.map((table) => DB.prepare(`DELETE FROM ${table} WHERE id ${DEMO_ID}`)),
    DB.prepare(`DELETE FROM user WHERE id ${DEMO_ID}`), // cascades to their profiles, projects, reviews…
  ]);
  // Sample images live under the sample accounts' own folders, so listing by prefix never reads real members' photos.
  let images = 0;
  for (const kind of IMAGE_KINDS) {
    let cursor: string | undefined;
    do {
      const page = await BUCKET.list({ prefix: `${kind}/demo_u_`, cursor, limit: 1000 });
      if (page.objects.length) await BUCKET.delete(page.objects.map((o) => o.key));
      images += page.objects.length;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return { members: Number(before?.n ?? 0), images };
}
