// الحراس اللي كانوا في ذاكرة الوركر: التفاعل، ورسالة الحالة، ورسالة الاشتراك.
import test from 'node:test';
import assert from 'node:assert/strict';

import { cleanupState, getSettings, markSeen, registerGroup, run, saveSettings, seenRecently } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { addGateChannel } from '../src/subgate.js';
import { beginWhisper } from '../src/features.js';
import { makeEnv, sent, textOf, uniqueChat } from './fake.js';

const reaction = (chat, author, from) => ({
  message_reaction: {
    chat: { id: chat, type: 'supergroup' },
    message_id: 77,
    user: { id: from },
    author: { id: author },
    old_reaction: [],
    new_reaction: [{ type: 'emoji', emoji: '👍' }],
  },
});

test('seenRecently وmarkSeen بيشتغلوا على الداتابيز', async () => {
  const { env, db } = makeEnv();
  const key = `once:${uniqueChat()}:x`;
  assert.equal(await seenRecently(env, key, 60_000), false);
  await markSeen(env, key);
  assert.equal(await seenRecently(env, key, 60_000), true);

  // لو المفتاح قديم، الـTTL بيخليه يعدّي تاني
  db.prepare('UPDATE state SET updated_at = ? WHERE key = ?').run(new Date(Date.now() - 120_000).toISOString(), key);
  assert.equal(await seenRecently(env, key, 60_000), false);
});

test('التفاعل بيتحسب مرة واحدة، حتى لو isolate تاني حسبه قبل كده', async () => {
  const { env, db } = makeEnv();
  const chat = uniqueChat();
  const author = 501;
  const fan = 502;

  await handleUpdate(env, reaction(chat, author, fan));
  let row = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, author);
  assert.equal(row?.points, 2, 'أول تفاعل = نقطتين');

  // إعادة تشغيل: الذاكرة فاضية، والسجل في D1 هو اللي بيمنع التكرار
  await markSeen(env, `react:${chat}:${author}`);
  await handleUpdate(env, reaction(chat, author, 503));
  row = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, author);
  assert.equal(row?.points, 2, 'مفيش نقط زيادة في نفس الـ5 دقايق');
});

test('تنضيف الكرون بيمسح الحراس القديمة وبيسيب ذاكرة اللوحة', async () => {
  const { env, db } = makeEnv();
  const old = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
  const fresh = new Date().toISOString();
  const rows = [
    ['react:1:2', old],
    ['once:1:links', old],
    ['gate:9', old],
    ['panel:9', old],
    ['react:3:4', fresh],
  ];
  for (const [key, at] of rows) {
    db.prepare('INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)').run(key, '1', at);
  }
  await cleanupState(env);
  const left = db.prepare('SELECT key FROM state ORDER BY key').all().map((r) => r.key);
  assert.deepEqual(left, ['panel:9', 'react:3:4'], 'القديم اتمسح، واللوحة والحديث فضلوا');
  await run(env, 'SELECT 1');
});

// ---------------- بوابة الاشتراك: في الخاص بس ----------------

const GATE_CHANNEL = -1007777777777;
const NOSUB = 812;

const groupUse = (chat, user, text = '/start') => ({
  update_id: 9001,
  message: { message_id: 12, chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: { id: user, first_name: 'عضو' }, text },
});

test('غير المشترك: مفيش أي رسالة في الجروب، والبوابة بتروح للخاص', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [], channel: GATE_CHANNEL, subscribers: [] });
  await addGateChannel(env, String(GATE_CHANNEL), 'قناة المصدر', 'https://t.me/source');
  const chat = uniqueChat();
  const res = await handleUpdate(env, groupUse(chat, NOSUB));
  assert.equal(res.ok, true);

  const toGroup = calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat));
  assert.equal(toGroup.length, 0, 'ولا رسالة واحدة في الجروب');
  const toUser = calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(NOSUB));
  assert.ok(toUser.length >= 1, 'البوابة وصلت في الخاص');
  assert.match(toUser.at(-1).body.text, /اشترك/, 'نص هادي ومختصر');
});

test('لو مفيش خاص: البوت بيسكت في الجروب تمامًا', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [], channel: GATE_CHANNEL, subscribers: [] });
  await addGateChannel(env, String(GATE_CHANNEL), 'قناة المصدر', 'https://t.me/source');
  const chat = uniqueChat();
  globalThis.__fail = { sendMessage: "Forbidden: bot can't initiate conversation with a user" };
  try {
    const res = await handleUpdate(env, groupUse(chat, NOSUB));
    assert.equal(res.ok, true);
    const toGroup = calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat));
    assert.equal(toGroup.length, 0, 'مفيش إعلان في الجروب بدل الخاص');
  } finally {
    globalThis.__fail = null;
  }
});

// رسالة «الميزة مقفولة»: كانت في ذاكرة الـisolate، فإعادة التشغيل كانت بتعيدها.
test('رسالة مقفولة: بتتبعت مرة واحدة في الدقيقة، والحارس في D1', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', 1);
  const st = await getSettings(env, chat);
  st.whisper = { ...st.whisper, enabled: false };
  await saveSettings(env, chat, st);
  const say = (user) => ({ update_id: 8100, message: { message_id: 8101, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: user, first_name: 'عضو' }, text: 'همسة' } });

  await beginWhisper(env, say(700).message, st);
  const first = sent(calls, 'sendMessage').length;
  assert.equal(first, 1, 'أول مرة بتتبعت');
  assert.match(textOf(sent(calls, 'sendMessage')[0]), /مقفول/);

  const row = db.prepare("SELECT key FROM state WHERE key LIKE 'once:%'").get();
  assert.ok(row, 'الحارس اتكتب في D1 مش في الذاكرة');

  await beginWhisper(env, say(700).message, st);
  assert.equal(sent(calls, 'sendMessage').length, first, 'التانية في نفس الدقيقة مابتتبعتش');

  // بعد ما النافذة تعدي (بنقدّم الصف بدل ما نستنى دقيقة)
  db.prepare('UPDATE state SET updated_at = ? WHERE key = ?').run(new Date(Date.now() - 120000).toISOString(), row.key);
  await beginWhisper(env, say(700).message, st);
  assert.equal(sent(calls, 'sendMessage').length, first + 1, 'بعد الدقيقة بتبعت تاني');
});
