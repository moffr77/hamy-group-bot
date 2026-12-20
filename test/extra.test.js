import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { getSettings, registerGroup, saveSettings, addPoints, first } from '../src/store.js';
import { rankOf, rankLine, zikrOf, parseReminder, parseMuteDuration, drainReminders, weeklyReport, buyItem, SHOP } from '../src/extra.js';

const OWNER = 1;
const ADMIN = 4242;
const MEMBER = 77;
let n = 0;
const msg = (chat, from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text, ...extra },
});
const reply = (chat, from, text, target = MEMBER) => msg(chat, from, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'سارة' }, text: 'رسالة قديمة' } });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('الرتب: كل حد ليه رتبة، واللي بعده معروف', () => {
  assert.equal(rankOf(0).name, 'مبتدئ');
  assert.equal(rankOf(150).name, 'نشيط');
  assert.equal(rankOf(5000).name, 'قيصر');
  assert.equal(rankOf(5000).next, null);
  assert.match(rankLine(250), /نشيط/);
  assert.match(rankLine(250), /فاضل 50/);
});

test('«نقاطي» بيعرض الرتبة واللقب', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 320, 'سارة');
  await handleUpdate(env, msg(chat, MEMBER, 'نقاطي'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /320/);
  assert.match(out, /محترف/);
});

test('التوب الأسبوعي بيجمع النقاط من السجل', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 100, 'سارة');
  await addPoints(env, chat, 88, 40, 'أحمد');
  await handleUpdate(env, msg(chat, MEMBER, 'توب الاسبوع'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /توب الأسبوع/);
  assert.match(out, /سارة/);
  assert.match(out, /140|100/);
});

test('المتجر: بيخصم النقاط وبيعطي حظ', async () => {
  const { env, chat } = await scene();
  await addPoints(env, chat, MEMBER, 1000, 'سارة');
  const res = await buyItem(env, chat, MEMBER, 'luck');
  assert.equal(res.ok, true);
  const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  // 800 بعد الخصم + مكسب الحظ (من 0 لـ500) — الرينج كله مسموح، مش رقم ثابت
  assert.ok(row.points >= 800 && row.points <= 1300, `points=${row.points}`);
  // مش معاه فلوس
  const broke = await buyItem(env, chat, 555, 'luck');
  assert.equal(broke.ok, false);
  assert.match(broke.text, /نقطة/);
});

test('المتجر: زرار بيفتح الشراء ويخصم', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 1000, 'سارة');
  await handleUpdate(env, { update_id: ++n, callback_query: { id: 'cb1', from: { id: MEMBER, first_name: 'سارة' }, data: 'shop:luck', message: { message_id: 7, chat: { id: chat, type: 'supergroup' } } } });
  assert.ok(sent(calls, 'answerCallbackQuery').some((c) => /حظ/.test(c.body.text || '')));
});

test('الاقتباس: بيرد على الرسالة بنصها', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, reply(chat, MEMBER, 'اقتبس'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /رسالة قديمة/);
  assert.match(out, /سارة/);
});

test('التذكير: بيتسجل وبيتبعت في وقته', async () => {
  const { env, calls, db, chat } = await scene();
  const rem = parseReminder('فكرني بعد 5 دقايق بـ المذاكرة');
  assert.ok(rem);
  await handleUpdate(env, msg(chat, MEMBER, 'فكرني بعد 5 دقايق بـ المذاكرة'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /هفكّرك/);
  // لسه مش وقته
  assert.equal(await drainReminders(env), 0);
  // نخلي وقته جه
  db.prepare('UPDATE reminders SET due_at = ?').run(new Date(Date.now() - 1000).toISOString());
  assert.equal(await drainReminders(env), 1);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /تذكير: المذاكرة/);
});

test('الكتم المؤقت: بيتحسب صح وبيتنفذ للأدمن بس', async () => {
  const dur = parseMuteDuration('اكتم 10 دقايق');
  assert.ok(dur);
  assert.match(dur.label, /10/);
  const { env, calls, db, chat } = await scene();
  // عضو عادي
  await handleUpdate(env, reply(chat, MEMBER, 'اكتم 10 دقايق'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);
  // أدمن
  await handleUpdate(env, reply(chat, ADMIN, 'اكتم 10 دقايق'));
  const mute = db.prepare('SELECT until FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  assert.ok(mute && mute.until, 'اتكتم بوقت');
  assert.ok(new Date(mute.until) > new Date(Date.now() + 9 * 60000));
});

test('الإعلان: بيتنشر ويتثبت', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اعلن بكرة امتحان الرياضة الساعة 10'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /إعلان/);
  assert.ok(sent(calls, 'pinChatMessage').length >= 1, 'اتثبت');
  // عضو عادي ميقدرش
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'اعلن انا مش أدمن'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);
});

test('التقرير الأسبوعي والإحصائيات', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 250, 'سارة');
  const report = await weeklyReport(env, chat);
  assert.match(report.caption, /تقرير الأسبوع/);
  assert.match(report.caption, /سارة/);
  await handleUpdate(env, msg(chat, MEMBER, 'احصاءات'));
  const photo = sent(calls, 'sendPhoto').at(-1);
  assert.match(photo?.body?.caption || '', /إحصائيات/);
  await handleUpdate(env, msg(chat, MEMBER, 'تقرير'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);
});

test('ذكر اليوم ثابت في نفس اليوم وبيتغير', () => {
  const a = zikrOf(new Date('2026-12-20T10:00:00Z'));
  const b = zikrOf(new Date('2026-12-20T22:00:00Z'));
  const c = zikrOf(new Date('2026-12-21T10:00:00Z'));
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('اللقب: بياخد 500 نقطة وبيتحفظ', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 1000, 'سارة');
  await handleUpdate(env, msg(chat, MEMBER, 'لقبي نجم الجروب'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /نجم الجروب/);
  const row = await first(env, 'SELECT title, points FROM members WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  assert.equal(row.title, 'نجم الجروب');
  assert.equal(row.points, 500);
  await handleUpdate(env, msg(chat, MEMBER, 'نقاطي'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /نجم الجروب/);
});
