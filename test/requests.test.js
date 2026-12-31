// طلبات البوت: نكتة · حكاية · مين انت · الأخبار. النداء شرط، والأوامر الإدارية متتأثرش.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { setAiGroups } from '../src/ai-switch.js';
import { JOKES, STORIES, HELLO, INTRO } from '../src/requests.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text },
});

async function setup(talk = true) {
  const box = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  // 2026-12-31 · قرار main: الردود الثابتة في الجروبات بقت جوّه مفتاح كلام الجروبات.
  if (talk) await setAiGroups(box.env, true);
  return { ...box, chat };
}

const said = async (text, from = 71) => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, from, text));
  return sent(calls.slice(b), 'sendMessage').map(textOf);
};

test('«@HamyGroupBot قولي نكتة» بيرد بنكتة', async () => {
  const out = await said('@HamyGroupBot قولي نكتة');
  assert.equal(out.length, 1, 'رد واحد');
  assert.ok(JOKES.includes(out[0]), `الرد مش من النكت: ${out[0]}`);
});

test('«@HamyGroupBot احكيلي حاجة» بيرد بحكاية', async () => {
  const out = await said('@HamyGroupBot احكيلي حاجة');
  assert.equal(out.length, 1);
  assert.ok(STORIES.includes(out[0]), `الرد مش من الحكايات: ${out[0]}`);
});

test('«@HamyGroupBot مين انت» بيرد بالتعريف الثابت', async () => {
  const out = await said('@HamyGroupBot مين انت');
  assert.deepEqual(out, [INTRO]);
});

test('«@HamyGroupBot ايه الاخبار» بيرد برد ودود', async () => {
  const out = await said('@HamyGroupBot ايه الاخبار');
  assert.equal(out.length, 1);
  assert.ok(HELLO.includes(out[0]));
});

test('التنويع: نكتتين ورا بعض مش نفس النكتة', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, 71, '@HamyGroupBot قولي نكتة'));
  await handleUpdate(env, msg(chat, 71, '@HamyGroupBot قولي نكتة'));
  const out = sent(calls.slice(b), 'sendMessage').map(textOf);
  assert.equal(out.length, 2, 'ردين');
  assert.notEqual(out[0], out[1], 'نفس النكتة مرتين ورا بعض');
});

test('من غير نداء: «قولي نكتة» بيسكت', async () => {
  assert.deepEqual(await said('قولي نكتة'), []);
});

test('الأمر الإداري لسه أمر: «@HamyGroupBot اقفل الدردشة» مش نكتة', async () => {
  const out = await said('@HamyGroupBot اقفل الدردشة', OWNER);
  assert.ok(out.length >= 1, 'رد إداري');
  for (const line of out) assert.ok(!JOKES.includes(line), 'طلع نكتة على أمر إداري');
});

test('٣ طلبات ورا بعض: نكتة واحدة بس والباقي كولداون، ومفيش تكرار', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  for (let i = 0; i < 3; i += 1) await handleUpdate(env, msg(chat, 71, '@HamyGroupBot قولي نكتة'));
  const out = sent(calls.slice(b), 'sendMessage').map(textOf);
  assert.equal(out.length, 3, 'تلات ردود');
  assert.ok(JOKES.includes(out[0]), 'الأول نكتة');
  assert.match(out[1], /لسه قايل/, 'التاني كولداون');
  assert.match(out[2], /لسه قايل/, 'التالت كولداون');
});

test('٥ طلبات متفرقة (الكولداون اتعدّى) → ٥ نكت مختلفة', async () => {
  const { env, chat, db } = await setup();
  const { nextJoke } = await import('../src/requests.js');
  const seen = new Set();
  for (let i = 0; i < 5; i += 1) {
    const j = await nextJoke(env, chat, Date.now() + i * 31 * 60 * 1000);
    assert.ok(j, `الطلب ${i + 1} رجع كولداون`);
    seen.add(j.index);
  }
  assert.equal(seen.size, 5, '٥ نكت مختلفة');
  // الحالة محفوظة في D1 (state) مش في الذاكرة
  const row = db.prepare('SELECT value FROM state WHERE key = ?').get(`joke:${chat}`);
  assert.ok(row?.value, 'الحالة محفوظة في قاعدة البيانات');
  assert.equal(JSON.parse(row.value).used.length, 5);
});

test('«قولها فويس» = فويس، والطلب العادي = نص', async () => {
  const { env, chat, calls } = await setup();
  const { wantsVoice } = await import('../src/tts.js');
  assert.equal(wantsVoice('@HamyGroupBot قولي نكتة بصوت'), true);
  assert.equal(wantsVoice('@HamyGroupBot قولي نكتة'), false);
  // الطلب العادي بيطلع نص (sendMessage) ومش بيبعت أي صوت
  const b = calls.length;
  await handleUpdate(env, msg(chat, 71, '@HamyGroupBot قولي نكتة'));
  assert.equal(sent(calls.slice(b), 'sendMessage').length, 1);
  assert.deepEqual(sent(calls.slice(b), 'sendAudio'), []);
});

test('مفتاح كلام الجروبات مقفول ⇒ مفيش رد ثابت خالص', async () => {
  for (const text of ['@HamyGroupBot قولي نكتة', '@HamyGroupBot مين انت', '@HamyGroupBot ازيك']) {
    const { env, chat, calls } = await setup(false);
    const b = calls.length;
    await handleUpdate(env, msg(chat, 71, text));
    assert.equal(sent(calls.slice(b), 'sendMessage').length, 0, `رد على «${text}» والجروبات مقفولة`);
  }
});
