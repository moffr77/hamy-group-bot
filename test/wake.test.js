// النداء قبل الأمر: «يا بوت اقفل الدردشة» = أمر، و«قفلت» = كلام عادي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 9001, MEMBER = 9002;
let n = 0;
const msg = (c, u, t, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t, ...extra } });

async function fresh() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}
const said = (calls) => textOf(sent(calls, 'sendMessage').pop());

test('«قفلت» كلام عادي: مفيش قفل ومفيش رسالة', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, MEMBER, 'قفلت'));
  assert.ok(!(await getSettings(env, chat)).locked, 'الجروب مفتوح');
  assert.equal(sent(calls, 'sendMessage').length, 0, 'البوت سكت');
});

test('«يا جماعة الجروب اتقفل» مابيقفلش', async () => {
  const { env, chat } = await fresh();
  await handleUpdate(env, msg(chat, ADMIN, 'يا جماعة الجروب اتقفل'));
  assert.ok(!(await getSettings(env, chat)).locked);
});

test('«يا بوت اقفل الدردشة» بيقفل فعلًا', async () => {
  const { env, chat } = await fresh();
  await handleUpdate(env, msg(chat, ADMIN, 'يا بوت اقفل الدردشة'));
  assert.equal((await getSettings(env, chat)).locked, true);
});

test('«سايبورغ رتبتي» بيرد بالرتبة', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, MEMBER, 'سايبورغ رتبتي'));
  assert.match(said(calls).replace(/<[^>]+>/g, ' '), /عضو/);
});

test('«بوت» لوحدها = نداء: رد قصير ومفيش أمر', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, MEMBER, 'بوت'));
  assert.equal(sent(calls, 'sendMessage').length, 1, 'رد واحد');
  assert.ok(said(calls).length < 80, 'رد قصير');
});

test('«بوت مسح 100» بيمسح (النداء مش بيكسر الأمر)', async () => {
  const { env, chat, calls } = await fresh();
  const { logMessage } = await import('../src/purge.js');
  for (let i = 1; i <= 5; i += 1) await logMessage(env, chat, 4000 + i, MEMBER);
  await handleUpdate(env, msg(chat, ADMIN, 'بوت مسح 5'));
  assert.ok(sent(calls, 'deleteMessages').length >= 1, 'المسح اتنفّذ');
});

test('«@HamyGroupBot كتم» مع رد بيكتم العضو', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, ADMIN, '@HamyGroupBot كتم', { reply_to_message: { message_id: 77, from: { id: MEMBER, first_name: 'm' } } }));
  assert.equal(sent(calls, 'restrictChatMember').length, 1, 'كتم فعلًا');
});
