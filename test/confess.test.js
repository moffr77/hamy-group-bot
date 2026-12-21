// صارحني باتجاهين: مجهول للطرفين، محفوظ في الداتابيز، بسقف يومي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { startConfess, handleConfessionDm, confessReplyStart } from '../src/games.js';
import { registerGroup, run, first } from '../src/store.js';

const OWNER = 1, A = 21, B = 22, C = 23;
let n = 0;
const gmsg = (chat, from, text, replyTo = null) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'u' + from }, text, ...(replyTo ? { reply_to_message: { message_id: 9, from: { id: replyTo, first_name: 'u' + replyTo }, text: 'كلام' } } : {}) });
const dm = (from, text) => ({ message_id: ++n, date: 1, chat: { id: from, type: 'private' }, from: { id: from, first_name: 'u' + from }, text });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}
const textsTo = (calls, chatId) => calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chatId).map((c) => c.body.text || '').join('\n');
const buttonsTo = (calls, chatId) => calls
  .filter((c) => c.method === 'sendMessage' && c.body.chat_id === chatId)
  .flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() || []);

test('صارحني من غير رد: بيشرح، ومفيش سطر في الداتابيز', async () => {
  const { env, chat, calls, db } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني'));
  assert.match(textsTo(calls, chat), /رد على رسالة الشخص/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM confessions').get().n, 0);
});

test('صارحني على نفسك: مرفوض', async () => {
  const { env, chat, calls } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني', A));
  assert.match(textsTo(calls, chat), /مش هتصارح نفسك/);
});

test('صارحني على عضو: سطر مستني، ورسالة الجروب من غير اسم', async () => {
  const { env, chat, calls, db } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني', B));
  const row = db.prepare('SELECT * FROM confessions').get();
  assert.equal(row.from_id, A);
  assert.equal(row.to_id, B);
  assert.equal(row.awaiting, 1);
  assert.match(textsTo(calls, A), /اكتب/, 'المرسل بيتبعتله في الخاص');
  const groupText = textsTo(calls, chat);
  assert.doesNotMatch(groupText, /u21/, 'اسم المرسل مش بيبان في الجروب');
  assert.match(groupText, /حد في الجروب/);
});

test('المرسل بيكتب: الطرف التاني بيوصله مجهول ومعاه زرار رد', async () => {
  const { env, chat, calls, db } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني', B));
  const handled = await handleConfessionDm(env, dm(A, 'أنا زعلان من كلامك امبارح'));
  assert.equal(handled, true);
  const toB = textsTo(calls, B);
  assert.match(toB, /صراحة مجهولة/);
  assert.match(toB, /زعلان من كلامك/);
  assert.doesNotMatch(toB, /u21|u22/, 'مفيش أي اسم');
  const btns = buttonsTo(calls, B);
  assert.ok(btns.some((b) => String(b.callback_data).startsWith('cf:')), 'زرار الرد المجهول موجود');
  const row = db.prepare('SELECT * FROM confessions').get();
  assert.equal(row.awaiting, 0, 'خلص الاستني');
  assert.ok(row.message_id, 'message_id متسجل');
});

test('رد الطرف التاني بيرجع للأول مجهول، والسلسلة بتكمل', async () => {
  const { env, chat, calls, db } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني', B));
  await handleConfessionDm(env, dm(A, 'كلام أول'));
  const row = db.prepare('SELECT * FROM confessions').get();

  // B بيدوس «رد مجهول»
  await confessReplyStart(env, { id: 'cb1', from: { id: B }, data: `cf:${row.id}` }, row.id);
  assert.match(textsTo(calls, B), /اكتب ردك/);
  const pending = db.prepare('SELECT * FROM confessions WHERE awaiting = 1').get();
  assert.equal(pending.from_id, B);
  assert.equal(pending.to_id, A);

  // B بيكتب ردّه
  await handleConfessionDm(env, dm(B, 'وأنا كمان زعلان'));
  const toA = textsTo(calls, A);
  assert.match(toA, /صراحة مجهولة/);
  assert.match(toA, /وأنا كمان زعلان/);
  const lastToA = calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === A).map((c) => c.body.text).pop();
  assert.doesNotMatch(lastToA, /u22|u21/, 'اسم اللي رد مش بيبان في الرسالة نفسها');
  assert.ok(buttonsTo(calls, A).some((b) => String(b.callback_data).startsWith('cf:')), 'الأول يقدر يرد تاني');
});

test('زرار الرد مش بيشتغل لغيره', async () => {
  const { env, chat, db } = await setup();
  await startConfess(env, gmsg(chat, A, 'صارحني', B));
  await handleConfessionDm(env, dm(A, 'كلام'));
  const row = db.prepare('SELECT * FROM confessions').get();
  await confessReplyStart(env, { id: 'cb2', from: { id: C }, data: `cf:${row.id}` }, row.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM confessions WHERE awaiting = 1').get().n, 0, 'مفيش سطر جديد');
});

test('سقف يومي: بعد ٢٠ صراحة العضو بيتبلوك', async () => {
  const { env, chat, calls, db } = await setup();
  const at = new Date().toISOString();
  for (let i = 0; i < 20; i += 1) {
    await run(env, 'INSERT INTO confessions (id, chat_id, from_id, to_id, body, awaiting, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)', [`old${i}`, chat, A, B, 'قديمة', at]);
  }
  await startConfess(env, gmsg(chat, A, 'صارحني', B));
  assert.match(textsTo(calls, chat), /حد 20 صراحة/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM confessions WHERE body = ''").get().n, 0, 'مفيش سطر جديد');
});

test('بعد إعادة تشغيل: السطر المحفوظ بيكمّل شغل', async () => {
  const { env, chat, calls } = await setup();
  const at = new Date().toISOString();
  // سطر كأنه متسجل قبل إعادة التشغيل (مفيش أي حالة في الذاكرة)
  await run(env, 'INSERT INTO confessions (id, chat_id, from_id, to_id, body, awaiting, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)', ['persist1', chat, A, B, '', at]);
  const handled = await handleConfessionDm(env, dm(A, 'رسالة بعد الريستارت'));
  assert.equal(handled, true);
  assert.match(textsTo(calls, B), /رسالة بعد الريستارت/);
});
