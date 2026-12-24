// الحالة اللي كانت بتضيع مع إعادة تشغيل الوركر: عدّاد التكرار وآخر جروب فتحه الأدمن.
import test from 'node:test';
import assert from 'node:assert/strict';

import { recordFlood, resetFlood } from '../src/protect.js';
import { clearPanelFocus, openGroupPanel, rememberedGroup, rememberedGroupFor } from '../src/panel.js';
import { run } from '../src/store.js';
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
