import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { cairoAtHour, handleKingsCommand, kingsFor, kingsSince, runKings } from '../src/kings.js';
import { memberCount, messageCount } from '../src/text.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
});

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const at = (date) => date.toISOString();

// 2026-12-29 · نافذة «ملوك الكلام» بتبدأ ٨ بالليل (مش آخر ساعة)، فلازم الوقت
// المحقون يكون جوّه النافذة الحقيقية — نص المسافة بين بدايتها ودلوقتي.
// قبل كده التستات كانت بتنجح قبل ٨ بالليل بس وتفشل بعده.
const insideWindow = () => {
  const start = kingsSince().getTime();
  return new Date(start + Math.max(1000, Math.floor((Date.now() - start) / 2)));
};

test('توقيت القاهرة: ٨ بالليل النهاردة', () => {
  const since = cairoAtHour(20, new Date('2026-12-29T21:30:00Z'));
  const cairo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(since);
  assert.equal(cairo, '20:00');
});

test('كلام قليل: مفيش كارت ومفيش رسايل', async () => {
  const { env, calls, db, chat } = await scene();
  const since = new Date(Date.now() - 3600 * 1000);
  db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)').run(String(chat), 1, 5, at(since));
  const res = await runKings(env, chat, { since: at(since) });
  assert.equal(res.ok, false);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('حركة كفاية: كارت في الجروب وكارت بطل في الخاص للاتنين', async () => {
  const { env, calls, db, chat } = await scene();
  const since = new Date(Date.now() - 3600 * 1000);
  const insert = db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  let mid = 100;
  const plan = [[11, 40], [22, 35], [33, 20], [44, 15], [55, 15], [66, 15], [77, 10], [88, 10]];
  for (const [userId, count] of plan) {
    for (let i = 0; i < count; i += 1) insert.run(String(chat), ++mid, userId, at(since));
  }
  const data = await kingsFor(env, chat, at(since));
  assert.equal(data.messages, 160);
  assert.equal(data.members, 8);
  assert.equal(data.top[0].userId, 11);
  assert.equal(data.top[1].userId, 22);

  const res = await runKings(env, chat, { since: at(since) });
  assert.equal(res.ok, true);
  const groupCards = calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat));
  assert.equal(groupCards.length, 1);
  assert.match(String(groupCards[0].body.text), /ملوك الكلام/);
  const dms = calls.filter((c) => c.method === 'sendMessage' && Number(c.body.chat_id) === 11);
  assert.ok(dms.some((c) => /مبروك/.test(String(c.body.text))), 'لازم رسالة بطل في الخاص');
});

test('شرط الأعضاء: رسايل كتير من ٣ أعضاء = مفيش كارت', async () => {
  const { env, calls, db, chat } = await scene();
  const since = new Date(Date.now() - 3600 * 1000);
  const insert = db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  let mid = 500;
  for (const userId of [11, 22, 33]) {
    for (let i = 0; i < 70; i += 1) insert.run(String(chat), ++mid, userId, at(since));
  }
  const res = await runKings(env, chat, { since: at(since) });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'quiet');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('أمر «ملوك الكلام» بيعرض الترتيب الحالي', async () => {
  const { env, calls, db, chat } = await scene();
  const since = insideWindow();
  db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)').run(String(chat), 900, 11, at(since));
  await handleUpdate(env, msg(chat, 11, 'ملوك الكلام'));
  assert.match(String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text), /مين بيتكلم دلوقتي/);
});

test('العدّ بالعربي مظبوط: «222 رسالة من 7 أعضاء» مش «7 عضو»', async () => {
  const { env, calls, db, chat } = await scene();
  const since = insideWindow();
  const insert = db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  let mid = 900;
  for (let i = 0; i < 222; i += 1) insert.run(String(chat), ++mid, 11 + (i % 8), at(since));
  const res = await runKings(env, chat);
  assert.equal(res.ok, true);
  const said = calls.filter((c) => c.method === 'sendMessage' && Number(c.body.chat_id) === chat).at(-1);
  assert.match(String(said.body.text), /222 رسالة من 8 أعضاء/);
  assert.ok(!/8 عضو(\s|$)/.test(String(said.body.text)), 'مفيش «8 عضو»');

});

test('لما الشرط ميكملش: «لسه مكملناش الشرط» بالجمع الصح', async () => {
  const { env, calls, db, chat } = await scene();
  const since = insideWindow();
  const insert = db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  let mid = 1200;
  for (let i = 0; i < 100; i += 1) insert.run(String(chat), ++mid, 11 + (i % 8), at(since));
  await handleUpdate(env, msg(chat, 11, 'ملوك الكلام'));
  const live = calls.filter((c) => c.method === 'sendMessage' && Number(c.body.chat_id) === chat).at(-1);
  assert.match(String(live.body.text), /10\d رسالة من 8 أعضاء/); // الأمر نفسه بيتسجل
  assert.match(String(live.body.text), /لسه الحركة مش كفاية لتاج النهاردة/);
  assert.ok(!/150/.test(String(live.body.text)), 'الشرط مش بيتكتب في الكارت');
  // 2026-12-29 · مفيش وحدة مرتين: «149 رسالة رسالة» أو «7 أعضاء عضو».
  assert.ok(!/رسالة رسالة|عضو عضو/.test(String(live.body.text)), 'الوحدة مكررة');
});

test('المثنى والمفرد في العدّ', () => {
  assert.equal(memberCount(1), 'عضو واحد');
  assert.equal(memberCount(2), 'عضوين');
  assert.equal(memberCount(3), '3 أعضاء');
  assert.equal(memberCount(11), '11 عضو');
  assert.equal(messageCount(1), 'رسالة واحدة');
  assert.equal(messageCount(2), 'رسالتين');
  assert.equal(messageCount(5), '5 رسائل');
  assert.equal(messageCount(150), '150 رسالة');
});

test('أوامر المشرف: تعطيل أبطال اليوم وتفعيل ملوك الكلام', async () => {
  const { env, calls, db, chat } = await scene();

  // عضو عادي: مرفوض
  await handleKingsCommand(env, msg(chat, 11, 'تعطيل ابطال اليوم').message, { admin: false });
  assert.match(String(calls.at(-1).body.text), /للمشرفين/);

  await handleKingsCommand(env, msg(chat, 1, 'تعطيل ابطال اليوم').message, { admin: true });
  assert.match(String(calls.at(-1).body.text), /مفيش إعلان/);
  const off = db.prepare('SELECT key FROM config WHERE key LIKE ?').all(`kings:off:${chat}:%`);
  assert.equal(off.length, 1);

  await handleKingsCommand(env, msg(chat, 1, 'تفعيل ملوك الكلام').message, { admin: true });
  assert.match(String(calls.at(-1).body.text), /رجع شغال/);
  assert.equal(db.prepare('SELECT key FROM config WHERE key LIKE ?').all(`kings:off:${chat}:%`).length, 0);
});
