// الحالة اللي كانت بتضيع مع إعادة تشغيل الوركر: عدّاد التكرار وآخر جروب فتحه الأدمن.
import test from 'node:test';
import assert from 'node:assert/strict';

import { recordFlood, resetFlood } from '../src/protect.js';
import { clearPanelFocus, openGroupPanel, rememberedGroup, rememberedGroupFor } from '../src/panel.js';
import { defaultSettings, getSettings, run } from '../src/store.js';
import { makeEnv, uniqueChat } from './fake.js';

test('عدّاد التكرار بيتكتب في D1 مرة كل 5 ثواني بالكتير، مش مع كل رسالة', async () => {
  const { env, db } = makeEnv();
  resetFlood();
  const chat = uniqueChat();
  const now = Date.now();
  await recordFlood(env, chat, 7, { now });
  await recordFlood(env, chat, 7, { now: now + 1000 });
  await recordFlood(env, chat, 7, { now: now + 2000 });

  let row = db.prepare('SELECT hits, violations FROM flood_counters WHERE chat_id = ? AND user_id = 7').get(chat);
  assert.equal(row.hits, 1, 'الرسالة الأولى كتبت صف واحد بس');

  await recordFlood(env, chat, 7, { now: now + 6000 });
  row = db.prepare('SELECT hits, violations FROM flood_counters WHERE chat_id = ? AND user_id = 7').get(chat);
  assert.equal(row.hits, 4, 'اللي اتجمع في الذاكرة اتكتب كله مع بعض');
  assert.equal(row.violations, 4);
});

test('العدّاد بيفضل في الداتابيز بعد ما ذاكرة الـisolate تتمسح', async () => {
  const { env, db } = makeEnv();
  resetFlood();
  const chat = uniqueChat();
  await recordFlood(env, chat, 9, { now: Date.now() });
  resetFlood(); // الوركر اتعاد تشغيله: الذاكرة راحت

  const row = db.prepare('SELECT hits FROM flood_counters WHERE chat_id = ? AND user_id = 9').get(chat);
  assert.equal(row.hits, 1, 'السجل التاريخي لسه موجود');
  assert.equal(await recordFlood(env, chat, 9, { now: Date.now() + 10_000 }), true, 'وبيبدأ يزوّد عليه');
});

test('آخر جروب فتحه الأدمن بيفضل محفوظ بعد إعادة التشغيل', async () => {
  const { env } = makeEnv({ owner: 1, admins: [900] });
  const chat = uniqueChat();
  await run(env, 'INSERT INTO groups (chat_id, title, added_by, active, created_at) VALUES (?, ?, ?, 1, ?)', [
    chat, 'جروب الاختبار', 1, new Date().toISOString(),
  ]);
  await openGroupPanel(env, 900, chat, 'home');

  clearPanelFocus(); // الأيزوليت اتمسح
  assert.equal(rememberedGroup(900), null, 'النسخة السريعة راحت');
  assert.equal(await rememberedGroupFor(env, 900), chat, 'وبيرجعها من الداتابيز');
});

test('قفل جديد من الأدمن بيوصل لكل الأيزوليتس في ثواني مش دقيقة', async () => {
  const { env, db } = makeEnv();
  const chat = uniqueChat();
  const t0 = Date.now();
  const before = await getSettings(env, chat, t0);
  assert.equal(before.locks.links, false);

  // الأدمن قفل الروابط من isolate تاني: الصف اتغيّر في D1 مباشرة
  const changed = { ...defaultSettings(), locks: { ...defaultSettings().locks, links: true } };
  db.prepare('INSERT INTO settings (chat_id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO UPDATE SET json = excluded.json').run(
    chat, JSON.stringify(changed), new Date().toISOString(),
  );

  assert.equal((await getSettings(env, chat, t0 + 1_000)).locks.links, false, 'لسه في الكاش');
  assert.equal((await getSettings(env, chat, t0 + 6_000)).locks.links, true, 'بعد 5 ثواني الكاش بيتبدّل');
});

test('تنضيف الكرون بيمسح سجل الصوت القديم وفحوص الاشتراك القديمة', async () => {
  const { cleanup } = await import('../src/index.js');
  const { env, db } = makeEnv();
  const old = new Date(Date.now() - 40 * 86400000).toISOString();
  const fresh = new Date().toISOString();
  db.prepare('INSERT INTO voice_log (chat_id, kind, at) VALUES (?, ?, ?)').run(1, 'read', old);
  db.prepare('INSERT INTO voice_log (chat_id, kind, at) VALUES (?, ?, ?)').run(1, 'read', fresh);
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 1, ?)').run(2, '3', old);
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 1, ?)').run(2, '4', fresh);
  await cleanup(env);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM voice_log').get().n, 1, 'القديم اتمسح والجديد فضل');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sub_checks').get().n, 1, 'القديم اتمسح والجديد فضل');
});
