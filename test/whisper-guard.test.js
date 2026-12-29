// الهمسة (تختفي وتنتهي) + الرتب في التوب + سبب الحماية واضح.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { openWhisper, handleCommand } from '../src/features.js';
import { registerGroup, getSettings, saveSettings, run } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}

async function makeWhisper(env, chat, { body = 'كلام سري', age = 0, opened = null } = {}) {
  const id = 'w' + Math.random().toString(36).slice(2, 10);
  const createdAt = new Date(Date.now() - age).toISOString();
  await run(
    env,
    'INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at, opened_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, chat, MEMBER, OTHER, body, 'u' + OTHER, createdAt, opened],
  );
  return id;
}

const cbOf = (userId, id, messageId = 777) => ({ id: 'cb' + id, from: { id: userId }, message: { message_id: messageId }, data: `wh:${id}` });

// 2026-12-29 · تصميم ويندا: صاحب الهمسة يفتحها في alert، ومفيش إرسال في الخاص.
test('الهمسة بتتفتح لصاحبها في alert ومفيش أي رسالة في الخاص', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat);
  await openWhisper(env, cbOf(MEMBER, id), id);
  const dms = sent(calls, 'sendMessage').filter((c) => c.body.chat_id === OTHER || c.body.chat_id === MEMBER);
  assert.equal(dms.length, 0, 'مفيش أي إرسال في الخاص');
  const alert = sent(calls, 'answerCallbackQuery').pop();
  assert.ok(String(alert.body.text).length > 3, 'الهمسة متفتحتش');
});

test('همسة برد على رسالة عضو: رسالة في الجروب من غير النص', async () => {
  const { env, chat, calls } = await setup();
  const settings = await getSettings(env, chat);
  settings.whisper = { ...(settings.whisper || {}), enabled: true };
  await saveSettings(env, chat, settings);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    message: {
      message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: MEMBER, first_name: 'u' + MEMBER }, text: 'همسه كلام سري',
      reply_to_message: { message_id: 555, from: { id: OTHER, first_name: 'u' + OTHER }, text: 'اهلا', chat: { id: chat, type: 'supergroup' } },
    },
  });
  const after = calls.slice(before);
  // 2026-12-29 · الهمسة خاصة: صفر رسايل في الجروب، والتسليم في الخاص.
  const groups = sent(after, 'sendMessage').filter((c) => c.body.chat_id === chat);
  assert.ok(groups.length >= 1, 'مفيش رسالة همسة في الجروب');
  const body = String(groups.at(-1).body.text);
  assert.match(body, /همسة لـ/);
  assert.doesNotMatch(body, /كلام سري/, 'النص ظاهر في الجروب');
});

// 2026-12-29 · محمد: الباعث + المستهدف + صاحب البوت بس. أي حد تاني «مش ليك».
test('الهمسة متتفتحش لأي حد برّه الباعث والمستهدف وصاحب البوت', async () => {
  const { env, chat, calls } = await setup();
  const STRANGER = 999;
  const id = await makeWhisper(env, chat);
  await openWhisper(env, cbOf(STRANGER, id), id);
  const notYours = sent(calls, 'answerCallbackQuery').pop();
  assert.match(notYours.body.text, /مش ليك|مش بتاعتك/);
  await openWhisper(env, cbOf(OTHER, id), id);
  assert.equal(sent(calls, 'sendMessage').filter((c) => c.body.chat_id === STRANGER).length, 0, 'ولا رسالة خاصة واحدة');
});

// 2026-12-29 · محمد: البوب-أب في نص الشاشة، والهمسة الطويلة بتتبعت كاملة في الخاص من غير قص.
test('همسة أطول من ٢٠٠ حرف: النص كامل في الخاص والـalert بيقول كده', async () => {
  const { env, chat, calls } = await setup();
  const long = 'ا'.repeat(260);
  const id = await makeWhisper(env, chat, { body: long });
  await openWhisper(env, cbOf(OTHER, id), id);
  const dm = sent(calls, 'sendMessage').filter((c) => c.body.chat_id === OTHER).pop();
  assert.ok(dm, 'مفيش رسالة في الخاص');
  assert.match(String(dm.body.text), new RegExp(long), 'النص اتحوّل أو اتقص');
  const alert = sent(calls, 'answerCallbackQuery').pop();
  assert.equal(alert.body.show_alert, true);
  assert.match(String(alert.body.text), /في الخاص/);
  assert.ok(String(alert.body.text).length <= 200);
});

test('زرار مسح الهمسة بيمسح الرسالة في الجروب، ومش بيشتغل لغيره', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat);
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, callback_query: { id: 'cbd', from: { id: MEMBER }, message: { message_id: 777, chat: { id: chat } }, data: `whdel:${id}` } });
  assert.equal(sent(calls.slice(before), 'deleteMessage').length, 0, 'المرسل مش بيمسحها');
  const before2 = calls.length;
  await handleUpdate(env, { update_id: ++n, callback_query: { id: 'cbd2', from: { id: OTHER }, message: { message_id: 777, chat: { id: chat } }, data: `whdel:${id}` } });
  const dels = sent(calls.slice(before2), 'deleteMessage');
  assert.equal(dels.length, 1);
  assert.equal(dels[0].body.chat_id, chat);
  assert.equal(dels[0].body.message_id, 777);
});

test('توب النقط بيبان فيه رتبة كل عضو', async () => {
  const { env, chat, calls } = await setup();
  const at = new Date().toISOString();
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, last_seen) VALUES (?, ?, ?, ?, ?)', [chat, MEMBER, 'متفوق', 500, 1]);
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, last_seen) VALUES (?, ?, ?, ?, ?)', [chat, OTHER, 'جديد', 5, 1]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, MEMBER, 'متفوق', 400, at]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, OTHER, 'جديد', 5, at]);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'توب عام'));
  const out = sent(calls.slice(before), 'sendMessage').map((c) => c.body.text).join('\n');
  // الاسم بقى من members (الاسم الحالي للعضو) — touchMember بيكتب اسم المرسل،
  // فالمتوقع هنا اسم العضو الحالي مش الاسم اللي اتسجل في السجل القديم.
  assert.match(out, /u21|متفوق/);
  assert.match(out, /جديد/);
  assert.match(out, /500/);
  assert.match(out, /🌱|⚡|🎯|🔥|🏆|👑/, 'فيه رتبة جنب النقط');
});

test('الحماية: لينك بيتشال وبيتقال السبب', async () => {
  const { env, chat, calls } = await setup();
  const settings = await getSettings(env, chat);
  settings.locks = { ...(settings.locks || {}), links: true };
  await saveSettings(env, chat, settings);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'خدوا الملزمة من هنا https://example.com/file.pdf'));
  const dels = sent(calls.slice(before), 'deleteMessage');
  assert.equal(dels.length, 1, 'الرسالة اتمسحت');
  const notes = sent(calls.slice(before), 'sendMessage').map((c) => c.body.text).join('\n');
  assert.match(notes, /لينك|رابط/, 'السبب واضح');
});

test('الحماية مقفولة: اللينك بيعدي', async () => {
  const { env, chat, calls } = await setup();
  const settings = await getSettings(env, chat);
  settings.locks = { ...(settings.locks || {}), links: false };
  await saveSettings(env, chat, settings);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'خدوا الملزمة من هنا https://example.com/file.pdf'));
  assert.equal(sent(calls.slice(before), 'deleteMessage').length, 0, 'مفيش مسح');
});

test('تقرير الأسبوع: بيجمع الألعاب والهمسات والصراحات والإجراءات وأعلى ٣', async () => {
  const { weeklyReport } = await import('../src/extra.js');
  const { env, chat } = await setup();
  const at = new Date().toISOString();
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, MEMBER, 'متفوق', 400, at]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, OTHER, 'تاني', 120, at]);
  await run(env, 'INSERT INTO game_log (chat_id, game, phase, at) VALUES (?, ?, ?, ?)', [chat, 'quiz', 'end', at]);
  await run(env, 'INSERT INTO whispers (id, chat_id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)', ['r1', chat, MEMBER, OTHER, 'سري', at]);
  await run(env, 'INSERT INTO confessions (id, chat_id, from_id, to_id, body, awaiting, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)', ['r2', chat, MEMBER, OTHER, 'صراحة', at]);
  await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [chat, ADMIN, 'mute', MEMBER, at]);
  const report = await weeklyReport(env, chat);
  const text = report.caption;
  assert.match(text, /لعبة/);
  assert.match(text, /همسة/);
  assert.match(text, /صراحة/);
  assert.match(text, /إجراء إداري/);
  assert.match(text, /متفوق/);
  assert.match(text, /تاني/);
});

test('تقرير الأسبوع: أعضاء جدد + أكتر لعبة + مخالفات + أعلى ١٠', async () => {
  const { weeklyReport } = await import('../src/extra.js');
  const { env, chat } = await setup();
  const at = new Date().toISOString();
  for (let i = 0; i < 12; i += 1) {
    await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)', [chat, 500 + i, `لاعب${i}`, 100 - i, at, at]);
    await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, 500 + i, `لاعب${i}`, 100 - i, at]);
  }
  await run(env, 'INSERT INTO game_log (chat_id, game, phase, at) VALUES (?, ?, ?, ?)', [chat, 'rps', 'end', at]);
  await run(env, 'INSERT INTO game_log (chat_id, game, phase, at) VALUES (?, ?, ?, ?)', [chat, 'rps', 'end', at]);
  await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [chat, ADMIN, 'mute', 500, at]);
  const report = await weeklyReport(env, chat);
  const text = report.caption;
  assert.match(text, /أعضاء جدد: 12/, 'عدد الأعضاء الجدد');
  assert.match(text, /أكتر لعبة: حجر ورقة مقص/, 'أكتر لعبة بالاسم العربي');
  assert.match(text, /مخالفات: كتم 1/, 'المخالفات بنوعها');
  assert.match(text, /لاعب9/, 'آخر واحد داخل في أعلى ١٠');
  assert.doesNotMatch(text, /لاعب10/, 'رقم ١١ ميتعرضش');
  assert.doesNotMatch(text, /لاعب11/, 'رقم ١٢ ميتعرضش');
});

test('first_seen بيتسجل أول مرة ويفضل زي ما هو', async () => {
  const { touchMember } = await import('../src/store.js');
  const { env, chat, db } = await setup();
  await touchMember(env, chat, { id: MEMBER, first_name: 'u21' });
  const first = db.prepare('SELECT first_seen FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).first_seen;
  assert.ok(first, 'اتسجل');
  await new Promise((r) => setTimeout(r, 5));
  await touchMember(env, chat, { id: MEMBER, first_name: 'u21' });
  const again = db.prepare('SELECT first_seen FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).first_seen;
  assert.equal(again, first, 'مش بيتغير مع كل رسالة');
});

test('ترحيب العضو الجديد: بيقول له أول ٣ خطوات ومفيهوش حروف بايظة', async () => {
  const { sendWelcome } = await import('../src/features.js');
  const { env, chat, calls } = await setup();
  await sendWelcome(env, { id: chat, title: 'احا' }, { id: 9090, first_name: 'عضو جديد', username: 'newbie' }, {});
  const card = calls.filter((c) => c.method === 'sendPhoto' || c.method === 'sendMessage').pop();
  const caption = card.body.caption || card.body.text || '';
  assert.match(caption, /نوّرت يا عضو جديد/);
  assert.match(caption, /نقاطي/);
  assert.match(caption, /الالعاب/);
  assert.match(caption, /سؤال/);
  assert.ok(!/الامتحانات|جدولي/.test(caption), 'مفيش أوامر دراسة في الترحيب');
  assert.match(caption, /اقرا لي/);
  for (const bad of ['•', '🗝', '🔁', '🪢']) assert.ok(!caption.includes(bad), `مفيهوش «${bad}»`);
  const rawKb = card.body.reply_markup;
  const kb = typeof rawKb === 'string' ? JSON.parse(rawKb) : rawKb;
  const buttons = kb?.inline_keyboard?.flat() || [];
  assert.ok(buttons.length >= 4, 'الأزرار موجودة');
});
