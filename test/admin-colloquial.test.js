// ٢ يناير: «طرده» و«امسح» كانوا سكوت خالص و«طرد» و«مسح» شغالين — الناس بتكتب مصري.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { strictAdminCommand, closestCommandWord } from '../src/admin-words.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'جروب' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'جروب', OWNER);
  const s = await getSettings(box.env, chat);
  s.warn_limit = 3;
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}
const SKIP = ['sendMessage', 'getChatMember', 'getMe', 'getUserProfilePhotos', 'sendPhoto'];
const apiCalls = (calls, from) => calls.slice(from).filter((c) => !SKIP.includes(c.method)).map((c) => c.method);
const replies = (calls, from, chat) => sent(calls.slice(from), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).map((c) => String(c.body.text || ''));

test('كل فعل إداري ليه أشكاله العامية: ألف الوصل · الضمير · الجمع', () => {
  const need = {
    kick: ['طرد', 'اطرد', 'طرده', 'اطرده', 'طردوه'],
    mute: ['كتم', 'اكتم', 'اكتمه', 'اكتموه'],
    ban: ['حظر', 'احظر', 'حظره'],
    warn: ['انذار', 'انذره'],
    pin: ['ثبت', 'ثبته'],
    promote: ['رفع', 'ارفعه'],
    demote: ['نزل', 'نزله'],
  };
  for (const [action, forms] of Object.entries(need)) {
    for (const form of forms) {
      assert.equal(strictAdminCommand(form)?.action, action, `«${form}» مش متطابقة مع ${action}`);
    }
  }
});

test('مشرف (مش صاحب البوت) يطرد بـ«طرده» بالرد → الطرد بيحصل', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'طرده', MEMBER));
  assert.deepEqual(apiCalls(calls, b), ['banChatMember', 'unbanChatMember'], 'الطرد = حظر + فك');
});

test('«اطرده» و«طردوه» بيطردوا كمان', async () => {
  for (const word of ['اطرده', 'طردوه']) {
    const { env, chat, calls } = await setup();
    const b = calls.length;
    await handleUpdate(env, reply(chat, ADMIN, word, MEMBER));
    assert.deepEqual(apiCalls(calls, b), ['banChatMember', 'unbanChatMember'], `«${word}» مش شغالة`);
  }
});

test('عضو عادي بـ«طرده» → مرفوض وبيفضل في الجروب', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, MEMBER, 'طرده', OTHER));
  assert.deepEqual(apiCalls(calls, b), [], 'مفيش أي إجراء على عضو');
  assert.ok(replies(calls, b, chat).some((t) => t.includes('للمشرفين')), 'لازم يرد إنه للمشرفين');
});

test('كلام عادي فيه كلمة قريبة من أمر → سكوت تام', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'كلام عادي خالص'));
  assert.equal(replies(calls, b, chat).length, 0, 'رد على كلام عادي');
});

test('مشرف كتب «امسح» لوحدها → سطر توضيح واحد بدل السكوت', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'امسح'));
  const out = replies(calls, b, chat);
  assert.equal(out.length, 1, JSON.stringify(out));
  assert.match(out[0], /امسح 20/);
});

test('عضو كتب «امسح» لوحدها → سكوت (السطر للمشرف بس)', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'امسح'));
  assert.equal(replies(calls, b, chat).length, 0);
});

test('أقرب أمر: مشرف كتب «طردو» → البوت بيقول له أقرب أمر', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'طردو'));
  const out = replies(calls, b, chat);
  assert.ok(out.length >= 1, 'مفيش رد');
  assert.ok(out.some((t) => t.includes('أقرب أمر')), JSON.stringify(out));
  assert.equal(closestCommandWord('طردو')?.action, 'kick');
});
