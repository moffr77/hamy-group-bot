// 2026-12-31 · قرار main: القفل والكتم ما يمسّوش المشرفين ولا صاحب الجروب.
// الصلاحية بتتقرأ من تيليجرام (getChatMember) وقت التنفيذ، مش من كاش.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function setup(locked = false) {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  const s = await getSettings(box.env, chat);
  if (locked) { s.locked = true; await saveSettings(box.env, chat, s); }
  return { ...box, chat };
}

const deletes = (calls, from) => calls.slice(from).filter((c) => c.method === 'deleteMessage').length;

test('القفل: رسالة المشرف بتفضل، رسالة العضو بتتمسح', async () => {
  const { env, chat, calls } = await setup(true);
  let b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'كلام مشرف'));
  assert.equal(deletes(calls, b), 0, 'رسالة المشرف مااتمسحتش');
  b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'كلام عضو'));
  assert.equal(deletes(calls, b), 1, 'رسالة العضو اتمسحت');
});

test('القفل: صاحب الجروب بيكتب عادي', async () => {
  const { env, chat, calls } = await setup(true);
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'كلام صاحب الجروب'));
  assert.equal(deletes(calls, b), 0);
});

test('كتم مشرف مرفوض وبقول السبب — ومفيش تقييد', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, OWNER, 'كتم', ADMIN));
  const after = calls.slice(b);
  assert.equal(after.filter((c) => c.method === 'restrictChatMember').length, 0, 'مفيش تقييد لمشرف');
  const said = after.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || '')).join(' ');
  assert.match(said, /مفيش كتم على مشرف/, 'الرفض بيتقال صريح');
});

test('طرد وحظر مشرف مرفوضين كمان', async () => {
  for (const word of ['طرد', 'حظر']) {
    const { env, chat, calls } = await setup();
    const b = calls.length;
    await handleUpdate(env, reply(chat, OWNER, word, ADMIN));
    const after = calls.slice(b);
    assert.equal(after.filter((c) => ['banChatMember', 'kickChatMember'].includes(c.method)).length, 0, `${word}: مفيش تنفيذ على مشرف`);
  }
});

test('كتم عضو عادي لسه شغال', async () => {
  const { env, chat, calls, db } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
  const after = calls.slice(b);
  assert.equal(after.filter((c) => c.method === 'restrictChatMember').length, 1, 'التقييد اتنفّذ');
  const row = db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  assert.equal(row?.mode, 'delete');
});

test('صف كتم قديم على مشرف مابيمسحش رسايله', async () => {
  const { env, chat, calls, db } = await setup();
  db.prepare('INSERT INTO mutes (chat_id, user_id, mode, until) VALUES (?, ?, ?, ?)').run(chat, ADMIN, 'delete', null);
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'رسالة مشرف مكتم قديم'));
  assert.equal(deletes(calls, b), 0, 'رسالة المشرف متمسحتش رغم صف الكتم');
});
