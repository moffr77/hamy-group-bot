// 2026-12-29 · محمد: المشرفين اللي اترفعوا بالبوت قبل كده أخدوا صلاحيات كاملة بالغلط.
// «صلاحيات المشرفين» بتراجع، و«الكل»/الرد على العضو بيرجّع الصلاحيات لل٤ بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { first, registerGroup } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

const fullRights = (id, name) => ({ status: 'administrator', can_promote_members: true, can_change_info: true, can_manage_chat: true, user: { id, first_name: name } });
const cleanRights = (id, name) => ({ status: 'administrator', user: { id, first_name: name } });

async function setup(admins) {
  globalThis.__chatAdmins = admins;
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
const promotes = (calls, from) => calls.slice(from).filter((c) => c.method === 'promoteChatMember');

test('صلاحيات المشرفين: المالك بيشوف مين صلاحياته زيادة — ومفيش تغيير', async () => {
  const { env, chat, calls } = await setup([
    { status: 'creator', user: { id: OWNER, first_name: 'u1' } },
    fullRights(ADMIN, 'مشرف زيادة'),
  ]);
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'صلاحيات المشرفين'));
  assert.match(texts(calls, b), /صلاحياتهم زيادة/);
  assert.equal(promotes(calls, b).length, 0, 'العرض لوحده مايغيّرش حاجة');
});

test('صلاحيات المشرفين الكل: بيرجّع الصلاحيات لل٤ بس ويسجل في admin_log', async () => {
  const { env, chat, calls } = await setup([
    { status: 'creator', user: { id: OWNER, first_name: 'u1' } },
    fullRights(ADMIN, 'مشرف زيادة'),
    cleanRights(MEMBER, 'عضو مشرف'),
  ]);
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'صلاحيات المشرفين الكل'));
  const calls2 = promotes(calls, b);
  assert.equal(calls2.length, 1, 'المشرف اللي على ال٤ مايتلمسش');
  assert.equal(calls2[0].body.user_id, ADMIN);
  const rights = Object.fromEntries(Object.entries(calls2[0].body).filter(([k]) => k.startsWith('can_')));
  assert.deepEqual(rights, {
    can_delete_messages: true,
    can_restrict_members: true,
    can_invite_users: true,
    can_pin_messages: true,
    can_manage_video_chats: false,
    can_change_info: false,
    can_promote_members: false,
    can_manage_chat: false,
  });
  assert.match(texts(calls, b), /ظبطت صلاحيات/);
  const row = await first(env, "SELECT target FROM admin_log WHERE action = 'fix_rights'");
  assert.equal(Number(row?.target), ADMIN);
});

test('صلاحيات المشرفين: مش المالك مبيعدّلش حاجة', async () => {
  const { env, chat, calls } = await setup([
    { status: 'creator', user: { id: OWNER, first_name: 'u1' } },
    fullRights(ADMIN, 'مشرف زيادة'),
  ]);
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'صلاحيات المشرفين الكل'));
  assert.equal(promotes(calls, b).length, 0);
  assert.match(texts(calls, b), /لصاحب البوت بس/);
});

test('صلاحيات المشرفين: كلهم على ال٤ → مفيش حاجة تتظبط', async () => {
  const { env, chat, calls } = await setup([
    { status: 'creator', user: { id: OWNER, first_name: 'u1' } },
    cleanRights(ADMIN, 'مشرف تمام'),
  ]);
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'صلاحيات المشرفين'));
  assert.match(texts(calls, b), /مفيش حاجة تتظبط/);
  assert.equal(promotes(calls, b).length, 0);
});

test('صلاحيات المشرفين: بالرد على المشرف بيعمل لوحده', async () => {
  const { env, chat, calls } = await setup([
    { status: 'creator', user: { id: OWNER, first_name: 'u1' } },
    fullRights(ADMIN, 'مشرف زيادة'),
    fullRights(MEMBER, 'مشرف تاني'),
  ]);
  const b = calls.length;
  await handleUpdate(env, reply(chat, OWNER, 'صلاحيات المشرفين', ADMIN));
  const calls2 = promotes(calls, b);
  assert.equal(calls2.length, 1);
  assert.equal(calls2[0].body.user_id, ADMIN);
});
