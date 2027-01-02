// ٢ يناير: الجروب المقفول كان بيبلع أوامر المشرفين والأعضاء — الأوامر كانت شغالة مع صاحب البوت بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { isCommandMessage } from '../src/commands-registry.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'جروب' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function lockedScene() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'جروب', OWNER);
  const s = await getSettings(box.env, chat);
  s.locked = true;
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}
const deletes = (calls, from) => calls.slice(from).filter((c) => c.method === 'deleteMessage').length;
const replies = (calls, from, chat) => sent(calls.slice(from), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).map((c) => String(c.body.text || ''));

test('جروب مقفول: أمر العضو بينفّذ ورسالته مش بتتمسح', async () => {
  const { env, chat, calls } = await lockedScene();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'نقاطي'));
  assert.equal(deletes(calls, b), 0, 'رسالة الأمر اتمسحت');
  assert.ok(replies(calls, b, chat).some((t) => t.includes('نقطة')), 'مفيش رد على الأمر');
});

test('جروب مقفول: أمر المشرف (اللي مش صاحب البوت) بينفّذ', async () => {
  const { env, chat, calls } = await lockedScene();
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
  const api = calls.slice(b).filter((c) => c.method === 'restrictChatMember').length;
  assert.equal(api, 1, 'الكتم مش اتنفّذ');
});

test('جروب مقفول: الكلام العادي لسه بيتمسح', async () => {
  const { env, chat, calls } = await lockedScene();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'ازيك يا شباب عاملين ايه النهاردة'));
  assert.equal(deletes(calls, b), 1, 'الكلام العادي مااتمسحش');
});

test('«طرده» و«امسح» بيتعرفوا كأوامر في القفل', () => {
  for (const t of ['طرده', 'اطرده', 'امسح', 'نقاطي', 'كت']) assert.equal(isCommandMessage(t), true, t);
  for (const t of ['كلام عادي', 'ازيك يا شباب', 'انا رايح الشغل']) assert.equal(isCommandMessage(t), false, t);
});
