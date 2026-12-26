import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { getSettings, registerGroup, saveSettings, addPoints, first, all, run } from '../src/store.js';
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

test('توب النقط بيقرا الرصيد الحالي مش مجموع السجل', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 100, 'سارة');
  await addPoints(env, chat, 88, 40, 'أحمد');
  await handleUpdate(env, msg(chat, MEMBER, 'توب الاسبوع'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /توب النقط/);
  assert.match(out, /100/);
  assert.match(out, /40/);
});

test('عضو عنده ١٠٠ يشتري بـ٤٠: بيبان في التوب بـ٦٠ مش ١٠٠', async () => {
  const { env, calls, chat } = await scene();
  await addPoints(env, chat, MEMBER, 100, 'سارة');
  const before = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  assert.equal(before.points, 100);
  // نفس اللي بيحصل في المتجر: خصم في members + سطر سالب في السجل
  await run(env, 'UPDATE members SET points = points - 40 WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, NULL, ?, ?)', [chat, MEMBER, -40, new Date().toISOString()]);
  await handleUpdate(env, msg(chat, MEMBER, 'التوب'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /60/, 'الرصيد بعد الخصم');
  assert.doesNotMatch(out, /— 100/, 'مش نقطته القديمة');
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

const APP_URL = 'https://hamy-group-bot.moffr77.workers.dev/app';

test('الإعلان: كارت بصورة + زرار التطبيق، وبيتثبت', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اعلن التطبيق خلص — جرّبوه وقولولي رأيكم'));
  const card = sent(calls, 'sendPhoto').at(-1);
  assert.ok(card, 'الإعلان طلع كارت بصورة');
  assert.match(card.body.caption, /إعلان/);
  assert.match(card.body.caption, /التطبيق خلص/);
  assert.equal(JSON.parse(card.body.reply_markup).inline_keyboard[0][0].url, APP_URL, 'الزرار بيفتح التطبيق');
  assert.equal(JSON.parse(card.body.reply_markup).inline_keyboard.length, 1, 'صف واحد بس');
  assert.equal(JSON.parse(card.body.reply_markup).inline_keyboard[0].length, 1, 'زرار واحد بس');
  assert.ok(sent(calls, 'pinChatMessage').length >= 1, 'اتثبت');
  // عضو عادي ميقدرش
  await handleUpdate(env, msg(chat, MEMBER, 'اعلن انا مش أدمن'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);
});

test('الإعلان: لو الصورة اترفضت ينزل نص بنفس الزرار', async () => {
  const { env, calls, chat } = await scene();
  globalThis.__fail = { sendPhoto: 'PHOTO_INVALID' };
  try {
    await handleUpdate(env, msg(chat, ADMIN, 'اعلن التطبيق جاهز'));
  } finally {
    globalThis.__fail = null;
  }
  const txt = sent(calls, 'sendMessage').at(-1);
  assert.match(txt.body.text, /إعلان/);
  // sendMessage بيبعت JSON فالحقل بيرجع كائن، وsendPhoto بيبعت FormData فبيرجع نص
  const markup = typeof txt.body.reply_markup === 'string'
    ? JSON.parse(txt.body.reply_markup)
    : txt.body.reply_markup;
  assert.equal(markup.inline_keyboard[0][0].url, APP_URL);
  assert.ok(sent(calls, 'pinChatMessage').length >= 1, 'اتثبت بعد الفولباك');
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

test('نقط التفاعل: الريأكشن على رسالة حد بيديله نقطتين', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  const author = 555000 + Math.floor(Math.random() * 1000);
  const reactor = 777000 + Math.floor(Math.random() * 1000);
  await handleUpdate(env, {
    update_id: Math.floor(Math.random() * 1e9),
    message_reaction: {
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      message_id: 99,
      user: { id: reactor, first_name: 'أحمد' },
      author: { id: author, first_name: 'سارة' },
      old_reaction: [],
      new_reaction: [{ type: 'emoji', emoji: '🔥' }],
    },
  });
  const rows = await all(env, 'SELECT amount FROM points_log WHERE chat_id = ? AND user_id = ?', [chat, author]);
  assert.equal(rows.length, 1, 'اتسجلت نقطة واحدة');
  assert.equal(rows[0].amount, 2, 'نقطتين');
  // نفس الشخص تاني في نفس الدقيقة: مفيش نقط زيادة
  await handleUpdate(env, {
    update_id: Math.floor(Math.random() * 1e9),
    message_reaction: {
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      message_id: 100,
      user: { id: reactor, first_name: 'أحمد' },
      author: { id: author, first_name: 'سارة' },
      old_reaction: [],
      new_reaction: [{ type: 'emoji', emoji: '❤' }],
    },
  });
  const rows2 = await all(env, 'SELECT amount FROM points_log WHERE chat_id = ? AND user_id = ?', [chat, author]);
  assert.equal(rows2.length, 1, 'مفيش نقط زيادة في نفس الخمس دقايق');
  // شيل الريأكشن مش بيدي نقط
  const other = 888000 + Math.floor(Math.random() * 1000);
  await handleUpdate(env, {
    update_id: Math.floor(Math.random() * 1e9),
    message_reaction: {
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      message_id: 101,
      user: { id: reactor, first_name: 'أحمد' },
      author: { id: other, first_name: 'منى' },
      old_reaction: [{ type: 'emoji', emoji: '🔥' }],
      new_reaction: [],
    },
  });
  assert.equal((await all(env, 'SELECT amount FROM points_log WHERE user_id = ?', [other])).length, 0, 'الشيل مش بيدي نقط');
});

test('المتجر: الخصم مش بينزل بالرصيد تحت الصفر، وبيتسجل في السجل', async () => {
  const { env, chat } = await scene();
  await addPoints(env, chat, MEMBER, SHOP.luck.cost, 'سارة');
  const bought = await buyItem(env, chat, MEMBER, 'luck');
  assert.equal(bought.ok, true, 'معاه بالظبط قيمة الحاجة');
  const after = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  assert.ok(after.points >= 0, `الرصيد نزل تحت الصفر: ${after.points}`);
  const spent = await first(
    env,
    'SELECT SUM(amount) AS total FROM points_log WHERE chat_id = ? AND user_id = ? AND amount < 0',
    [chat, MEMBER],
  );
  assert.equal(spent.total, -SHOP.luck.cost, 'الخصم مسجل بالسالب في السجل');
  // الرصيد صفر: أي شراء تاني لازم يفشل وما ينزلش بالرصيد تحت الصفر
  await run(env, 'UPDATE members SET points = 0 WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  const second = await buyItem(env, chat, MEMBER, 'luck');
  assert.equal(second.ok, false, 'مفيش رصيد كفاية للمرة التانية');
  const final = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, MEMBER]);
  assert.equal(final.points, 0, 'الرصيد فضل صفر مش سالب');
});
