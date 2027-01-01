// 2027-01-01 · سطور سجل رسايل البوت (`botmsg:<chat>:<id>`) والهمسات القديمة
// كانوا بيكبروا للأبد: ١١٨٢ سطر في ٤ أيام، ومحدش بيمسحهم غير أمر «مسح».
// pruneLog بقى بينضفهم مع سجل الرسايل.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { run, first, all } from '../src/store.js';
import { pruneLog } from '../src/purge.js';
import { BOT_LOG_TTL_MS } from '../src/botlog.js';

const CHAT = -100777;

function iso(ms) { return new Date(ms).toISOString(); }

test('سطر رسالة بوت أقدم من ٤٨ ساعة: بيتشال · والحديث بيفضل', async () => {
  const { env } = makeEnv({ owner: 1 });
  const now = Date.now();
  const old = iso(now - BOT_LOG_TTL_MS - 3600_000);
  const fresh = iso(now - 3600_000);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [`botmsg:${CHAT}:1`, JSON.stringify({ id: 1, at: now - BOT_LOG_TTL_MS - 3600_000, t: 'قديم' }), old]);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [`botmsg:${CHAT}:2`, JSON.stringify({ id: 2, at: now - 3600_000, t: 'جديد' }), fresh]);
  await pruneLog(env, new Date(now));
  const rows = await all(env, "SELECT key FROM state WHERE key LIKE 'botmsg:%' ORDER BY key");
  assert.deepEqual(rows.map((r) => r.key), [`botmsg:${CHAT}:2`], 'التنضيف مسح الغلط');
});

test('مفاتيح تانية في state متلمسهاش', async () => {
  const { env } = makeEnv({ owner: 1 });
  const now = Date.now();
  const old = iso(now - 30 * 24 * 3600_000);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', ['memarch:1:2', '5', old]);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', ['card:1', '{}', old]);
  await pruneLog(env, new Date(now));
  assert.ok(await first(env, 'SELECT value FROM state WHERE key = ?', ['memarch:1:2']), 'مسح ذاكرة عضو');
  assert.ok(await first(env, 'SELECT value FROM state WHERE key = ?', ['card:1']), 'مسح كارت');
});

test('همسة أقدم من ٣٠ يوم بتتشال، والحديثة بتفضل', async () => {
  const { env } = makeEnv({ owner: 1 });
  const now = Date.now();
  const insert = (id, created) => run(env, 'INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, CHAT, 1, 2, 'نص', 'اسم', created]);
  await insert('w-old', iso(now - 31 * 24 * 3600_000));
  await insert('w-new', iso(now - 2 * 24 * 3600_000));
  await pruneLog(env, new Date(now));
  const rows = await all(env, 'SELECT id FROM whispers ORDER BY id');
  assert.deepEqual(rows.map((r) => r.id), ['w-new'], 'الهمسات القديمة لسه موجودة');
});
