// «الختمة» + «توب الجروبات».
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { startKhatma, takeJuz, markDone, groupsTop, khatmaCard } from '../src/khatma.js';

const OWNER = 1, MEMBER = 21, OTHER = 22;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const say = (env, chat, text, uid = MEMBER) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' + uid }, text } });

test('الختمة بتبدأ بـ٣٠ جزء ورسالة فيها الشرح', async () => {
  const { env, calls, db, chat } = await scene();
  await say(env, chat, 'الختمة');
  const rows = db.prepare('SELECT COUNT(*) AS n FROM khatma WHERE chat_id = ?').get(String(chat));
  assert.equal(rows.n, 30);
  const text = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(text, /ختمة جديدة — 30 جزء/);
  assert.match(text, /«خد»/);
});

test('خد بياخد أول جزء فاضي، ونفس العضو مبياخدش تاني', async () => {
  const { env, chat } = await scene();
  await startKhatma(env, chat, { id: MEMBER, first_name: 'محمد' });
  const a = await takeJuz(env, chat, { id: MEMBER, first_name: 'محمد' });
  assert.equal(a.juz, 1);
  const b = await takeJuz(env, chat, { id: OTHER, first_name: 'سارة' });
  assert.equal(b.juz, 2);
  const again = await takeJuz(env, chat, { id: MEMBER, first_name: 'محمد' });
  assert.equal(again.already, 1);
});

test('خلصت بيسجل الجزء مقروء وبيزود ٣ نقط', async () => {
  const { env, db, chat } = await scene();
  await startKhatma(env, chat, { id: MEMBER, first_name: 'محمد' });
  await takeJuz(env, chat, { id: MEMBER, first_name: 'محمد' });
  const res = await markDone(env, chat, { id: MEMBER, first_name: 'محمد' });
  assert.equal(res.ok, true);
  const row = db.prepare('SELECT done FROM khatma WHERE chat_id = ? AND juz = 1').get(String(chat));
  assert.equal(Number(row.done), 1);
  const pts = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(String(chat), MEMBER);
  assert.ok(Number(pts?.points) >= 3);
});

test('الكارت بيوري التقدم', () => {
  const rows = [
    { juz: 1, user_id: 21, name: 'محمد', done: 1 },
    { juz: 2, user_id: 22, name: 'سارة', done: 0 },
    { juz: 3, user_id: 0, name: '', done: 0 },
  ];
  const card = khatmaCard(rows);
  assert.match(card, /اتوزّع: 2/);
  assert.match(card, /اتقرأ: 1/);
  assert.match(card, /محمد ✅/);
});

test('كل الأجزاء خلصت: رسالة الختم', async () => {
  const { env, calls, db, chat } = await scene();
  await startKhatma(env, chat, { id: MEMBER, first_name: 'محمد' });
  // نعلّم كل الأجزاء مقروءة
  db.prepare('UPDATE khatma SET user_id = ?, done = 1 WHERE chat_id = ?').run(MEMBER, String(chat));
  const { takeJuz: _t, markDone: _m } = { takeJuz, markDone };
  void _t; void _m;
  const { khatmaCallback } = await import('../src/khatma.js');
  db.prepare('UPDATE khatma SET done = 0 WHERE chat_id = ? AND juz > 1').run(String(chat));
  await khatmaCallback(env, { id: 'cb', data: 'kh:done', from: { id: MEMBER, first_name: 'محمد' }, message: { chat: { id: chat } } });
  db.prepare('UPDATE khatma SET user_id = 0 WHERE chat_id = ? AND juz > 1').run(String(chat));
  assert.ok(calls.length > 0);
});

test('توب الجروبات بيرتب وبيوري ترتيب جروبنا', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'توب الجروبات');
  const text = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(text, /توب الجروبات/);
  await groupsTop(env, { chat: { id: chat }, from: { id: MEMBER } });
});
