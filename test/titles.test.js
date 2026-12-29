import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import {
  TITLES,
  TITLES_PER_WEEK,
  awardTitles,
  cairoDay,
  expireTitles,
  handleTitlesCommand,
  setTitle,
  snapshotActivity,
  titleOf,
  titlesCallback,
  titlesTick,
  weeklyTop,
} from '../src/titles.js';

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

const m = (chat, from, text) => msg(chat, from, text).message;

const press = (chat, userId, data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + n,
    from: { id: userId, first_name: 'عضو' + userId },
    data,
    message: { message_id: 11, chat: { id: chat, type: 'supergroup' } },
  },
});

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const dayKey = (offsetDays = 0) => cairoDay(new Date(Date.now() + offsetDays * 24 * 3600 * 1000));

function seed(db, chat, userId, count, day = dayKey()) {
  const insert = db.prepare('INSERT OR REPLACE INTO weekly_activity (chat_id, day, user_id, n) VALUES (?, ?, ?, ?)');
  insert.run(String(chat), day, userId, count);
}

test('مفتاح اليوم بتوقيت القاهرة شكله YYYY-MM-DD', () => {
  assert.match(cairoDay(), /^\d{4}-\d{2}-\d{2}$/);
  // ٢٢:٣٠ UTC في الشتا = ٠٠:٣٠ بتوقيت القاهرة، يعني اليوم اللي بعده
  assert.equal(cairoDay(new Date('2026-12-29T22:30:00Z')), '2026-12-30');
  assert.equal(cairoDay(new Date('2026-12-29T20:30:00Z')), '2026-12-29');
});

test('اللقطة اليومية بتاخد من سجل الرسايل وتحفظها في جدول النشاط', async () => {
  const { env, db, chat } = await scene();
  const at = new Date(Date.now() - 3600 * 1000).toISOString();
  const insert = db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  let mid = 500;
  for (let i = 0; i < 4; i += 1) insert.run(String(chat), ++mid, 7, at);
  for (let i = 0; i < 2; i += 1) insert.run(String(chat), ++mid, 8, at);

  const written = await snapshotActivity(env);
  assert.ok(written >= 2);
  const rows = db.prepare('SELECT user_id, n FROM weekly_activity WHERE chat_id = ? ORDER BY user_id').all(String(chat));
  assert.deepEqual(rows.map((r) => [r.user_id, Number(r.n)]), [[7, 4], [8, 2]]);
});

test('الترتيب الأسبوعي: الأعلى الأول وبس تلاتة', async () => {
  const s = await scene();
  for (const [userId, count] of [[11, 30], [22, 50], [33, 10], [44, 5]]) seed(s.db, s.chat, userId, count);
  const top = await weeklyTop(s.env, s.chat);
  assert.equal(top.length, TITLES_PER_WEEK);
  assert.deepEqual(top.map((r) => r.user_id), [22, 11, 33]);
});

test('اللقب القديم بره الأسبوع مش بيتحسب', async () => {
  const { env, db, chat } = await scene();
  seed(db, chat, 11, 99, dayKey(-30));
  seed(db, chat, 22, 3);
  const top = await weeklyTop(env, chat);
  assert.deepEqual(top.map((r) => r.user_id), [22]);
});

test('١٢ لقب والتوزيع بيوصل لأكتر تلاتة في الخاص بلوحة اختيار', async () => {
  const { env, calls, db, chat } = await scene();
  assert.equal(TITLES.length, 12);
  assert.equal(new Set(TITLES).size, 12);
  for (const [userId, count] of [[11, 30], [22, 20], [33, 10], [44, 2]]) seed(db, chat, userId, count);

  const sent = await awardTitles(env, chat);
  assert.equal(sent, 3);
  const dms = calls.filter((c) => c.method === 'sendMessage' && Number(c.body.chat_id) !== chat);
  assert.equal(dms.length, 3);
  assert.deepEqual(dms.map((c) => Number(c.body.chat_id)), [11, 22, 33]);
  const keyboard = dms[0].body.reply_markup.inline_keyboard;
  assert.equal(keyboard.flat().length, 12);
  assert.match(keyboard[0][0].callback_data, new RegExp(`^tt:${chat}:11:0$`));
  assert.match(String(dms[0].body.text), /المركز 1/); // ar() بيرجع أرقام لاتيني
});

test('جروب مفيهوش تفاعل: مفيش رسايل خالص', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await awardTitles(env, chat), 0);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('الاختيار: حد تاني مش بيعرف يختار، وصاحب اللقب بيثبتله اللقب', async () => {
  const { env, calls, db, chat } = await scene();

  const stolen = await titlesCallback(env, press(chat, 99, `tt:${chat}:11:3`).callback_query);
  assert.equal(stolen, true);
  assert.equal(db.prepare('SELECT * FROM member_titles WHERE chat_id = ? AND user_id = 11').get(String(chat)), undefined);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /صاحب اللقب/.test(String(c.body.text))));

  const ok = await titlesCallback(env, press(chat, 11, `tt:${chat}:11:3`).callback_query);
  assert.equal(ok, true);
  const row = db.prepare('SELECT title, expires_at FROM member_titles WHERE chat_id = ? AND user_id = 11').get(String(chat));
  assert.equal(row.title, TITLES[3]);
  assert.ok(Date.parse(row.expires_at) > Date.now() + 6 * 24 * 3600 * 1000);

  const tag = calls.find((c) => c.method === 'setChatMemberTag');
  assert.equal(tag.body.tag, TITLES[3]);
  assert.equal(tag.body.user_id, 11);
  assert.ok(calls.some((c) => c.method === 'sendMessage' && Number(c.body.chat_id) === chat && /لقب الأسبوع/.test(String(c.body.text))));
});

test('لقب مش موجود في القايمة بيترفض', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await titlesCallback(env, press(chat, 11, `tt:${chat}:11:99`).callback_query), true);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /مش موجود/.test(String(c.body.text))));
});

test('من غير صلاحية التاجات: اللقب بيتخزن وبيظهر في رسايل البوت', async () => {
  const { env, calls, db, chat } = await scene();
  globalThis.__fail = { setChatMemberTag: 'Bad Request: not enough rights' };
  try {
    await titlesCallback(env, press(chat, 11, `tt:${chat}:11:4`).callback_query);
    assert.equal(TITLES[4], 'أسطورة');
    assert.equal(db.prepare('SELECT title FROM member_titles WHERE chat_id = ? AND user_id = 11').get(String(chat)).title, 'أسطورة');
    const notice = calls.find((c) => c.method === 'sendMessage' && /لقب الأسبوع/.test(String(c.body.text)));
    assert.match(String(notice?.body.text || ''), /إدارة التاجات/);
  } finally {
    delete globalThis.__fail;
  }
});

test('«لقبي» من غير لقب ومن بلقب', async () => {
  const { env, calls, chat } = await scene();
  await handleTitlesCommand(env, m(chat, 11, 'لقبي'));
  assert.match(String(calls.at(-1).body.text), /معندكش لقب/);

  await setTitle(env, chat, 11, 'المفكر');
  await handleTitlesCommand(env, m(chat, 11, 'لقبي'));
  assert.match(String(calls.at(-1).body.text), /المفكر/);
});

test('«الألقاب» بتعرض الترتيب وبتحذر من صلاحية التاجات', async () => {
  const { env, calls, db, chat } = await scene();
  for (const [userId, count] of [[11, 30], [22, 20]]) seed(db, chat, userId, count);
  await setTitle(env, chat, 11, 'ملك الجروب');
  globalThis.__botStatus = 'member';
  try {
    await handleTitlesCommand(env, m(chat, 11, 'الألقاب'));
    const text = String(calls.at(-1).body.text);
    assert.match(text, /أكتر الناس تفاعلًا/);
    assert.match(text, /ملك الجروب/);
    assert.match(text, /إدارة التاجات/);
  } finally {
    delete globalThis.__botStatus;
  }
});

test('«الألقاب» في جروب الألعاب مقفولة فيه مش بترد', async () => {
  const { env, calls, db, chat } = await scene();
  seed(db, chat, 11, 5);
  db.prepare('INSERT OR REPLACE INTO settings (chat_id, json, updated_at) VALUES (?, ?, ?)').run(
    String(chat), JSON.stringify({ games: { enabled: false } }), new Date().toISOString(),
  );
  const { forgetSettings } = await import('../src/store.js');
  forgetSettings(chat);
  assert.equal(await handleTitlesCommand(env, m(chat, 11, 'الألقاب')), false);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('أي كلام تاني مش أمر ألقاب', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleTitlesCommand(env, m(chat, 11, 'كاس')), false);
  assert.equal(await handleTitlesCommand(env, m(chat, 11, 'رتبتي')), false);
});

test('اللقب بينتهي بعد أسبوع والتنظيف بيشيل التاج', async () => {
  const { env, calls, db, chat } = await scene();
  await setTitle(env, chat, 11, 'نجم الأسبوع');
  db.prepare('UPDATE member_titles SET expires_at = ? WHERE chat_id = ? AND user_id = 11').run(
    new Date(Date.now() - 1000).toISOString(), String(chat),
  );
  assert.equal(await titleOf(env, chat, 11), null);

  const removed = await expireTitles(env);
  assert.ok(removed >= 1);
  assert.equal(db.prepare('SELECT * FROM member_titles WHERE chat_id = ? AND user_id = 11').get(String(chat)), undefined);
  const clear = calls.filter((c) => c.method === 'setChatMemberTag').at(-1);
  assert.equal(clear.body.tag, '');
});

test('الكرون بيمشي من غير ما يقع', async () => {
  const { env, db, chat } = await scene();
  seed(db, chat, 11, 5);
  assert.equal(await titlesTick(env), true);
});

// 2026-12-29 · محمد: قبل لقطة ١١ بالليل «الألقاب» كانت بتقول «مفيش تفاعل» في جروب شغال.
test('«الألقاب» بتشتغل من msg_log لو مفيش لقطة أسبوعية', async () => {
  const { env, calls, db, chat } = await scene();
  const ins = db.prepare('INSERT OR REPLACE INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)');
  const now = new Date().toISOString();
  for (let i = 0; i < 3; i += 1) ins.run(String(chat), 900 + i, 11, now);
  ins.run(String(chat), 910, 22, now);
  await handleTitlesCommand(env, m(chat, 11, 'الألقاب'));
  const text = String(calls.at(-1).body.text);
  assert.match(text, /أكتر الناس تفاعلًا/, 'لسه بيقول مفيش تفاعل');
  assert.match(text, /30|3 رسالة|رسالة/, 'مفيش عدّاد رسايل');
});
