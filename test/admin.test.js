// أوامر الإدارة على عضو عادي: النتيجة من الداتابيز واستدعاءات تيليجرام، مش من نص الرسالة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  const s = await getSettings(box.env, chat);
  s.warn_limit = 3;
  s.warn_action = 'kick';
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}
// ردود الإدارة بقت كارت فيه صورة العضو، فبنستثني قراءة الصورة من قايمة استدعاءات العقاب
// getMe: البوت بيسأل عن آيديه مرة عشان يتأكد إنه أدمن قبل أي أمر إداري — مش جزء من العقوبة
const SKIP = ['sendMessage', 'getChatMember', 'getMe', 'getUserProfilePhotos', 'sendPhoto'];
const apiCalls = (calls, from) => calls.slice(from).filter((c) => !SKIP.includes(c.method)).map((c) => c.method);

test('الأدمن بيبعت كتم على عضو عادي → كتم ناعم متسجل', async () => {
  const { env, chat, calls, db } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
  const mute = db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  assert.equal(mute?.mode, 'delete', 'الكتم الناعم متسجل');
  // بقى بيعمل الاتنين: تقييد حقيقي في تيليجرام + مسح رسايله
  assert.deepEqual(apiCalls(calls, b), ['restrictChatMember'], 'كتم حقيقي في تيليجرام');
});

test('الأدمن بيحظر ويطرد → استدعاءات تيليجرام الصح', async () => {
  const { env, chat, calls } = await setup();
  let b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'حظر', MEMBER));
  assert.deepEqual(apiCalls(calls, b), ['banChatMember']);
  b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'طرد', OTHER));
  assert.deepEqual(apiCalls(calls, b), ['banChatMember', 'unbanChatMember'], 'الطرد = حظر + فك');
});

test('الإنذارات بتزيد وبتنفّذ العقوبة عند الحد', async () => {
  const { env, chat, db, calls } = await setup();
  await handleUpdate(env, reply(chat, ADMIN, 'انذار', MEMBER));
  assert.equal(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).warnings, 1);
  await handleUpdate(env, reply(chat, ADMIN, 'انذار', MEMBER));
  assert.equal(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).warnings, 2);
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'انذار', MEMBER));
  assert.ok(apiCalls(calls, b).includes('banChatMember'), 'وصل للحد فنفّذ الطرد');
  assert.equal(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).warnings, 0, 'العدّاد رجع صفر');
});

test('عضو عادي ميقدرش يستخدم أوامر الإدارة', async () => {
  const { env, chat, calls, db } = await setup();
  for (const cmd of ['كتم', 'حظر', 'انذار']) {
    const b = calls.length;
    await handleUpdate(env, reply(chat, MEMBER, cmd, OTHER));
    assert.ok(!apiCalls(calls, b).some((m) => /ChatMember/.test(m)), 'مفيش استدعاء إداري لـ ' + cmd);
    assert.equal(db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, OTHER), undefined, 'مفيش كتم لـ ' + cmd);
    assert.ok(!(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, OTHER)?.warnings > 0), 'مفيش إنذار لـ ' + cmd);
  }
  await handleUpdate(env, msg(chat, MEMBER, 'قفل الكل'));
  const s = await getSettings(env, chat);
  assert.equal(Object.values(s.locks || {}).filter(Boolean).length, 0, 'الشات فضل مفتوح');
});

test('قفل الكل وفتح الكل', async () => {
  const { env, chat } = await setup();
  await handleUpdate(env, msg(chat, ADMIN, 'قفل الكل'));
  const locked = await getSettings(env, chat);
  assert.ok(Object.values(locked.locks).filter(Boolean).length > 0, 'اتقفل');
  await handleUpdate(env, msg(chat, ADMIN, 'فتح الكل'));
  const opened = await getSettings(env, chat);
  assert.equal(Object.values(opened.locks).filter(Boolean).length, 0, 'اتفتح');
});

test('قفل الجروب: العضو العادي بيتمنع والأدمن بيكتب، والحالة في الداتابيز', async () => {
  const { env, chat, calls, db } = await setup();
  let b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'قفل الجروب'));
  // 2026-12-28 · القفل بقى بالمسح من البوت مش بتقييد إعدادات تليجرام.
  assert.ok(!apiCalls(calls, b).includes('setChatPermissions'), 'مفيش تقييد للجروب');
  const lockedSettings = await getSettings(env, chat);
  assert.equal(lockedSettings.locked, true, 'الحالة في الداتابيز = مقفول');

  b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'السلام عليكم'));
  assert.ok(apiCalls(calls, b).includes('deleteMessage'), 'رسالة العضو اتمسحت');

  // 2026-12-30 · القفل بقى يمسح كلام المشرفين كمان — صاحب البوت بس هو اللي بيكتب.
  b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'كلام الأدمن'));
  assert.ok(apiCalls(calls, b).includes('deleteMessage'), 'كلام الأدمن لازم يتمسح');

  b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'فتح الجروب'));
  assert.ok(!apiCalls(calls, b).includes('setChatPermissions'), 'الفتح مش محتاج setChatPermissions');
  const opened = await getSettings(env, chat);
  assert.equal(opened.locked, false, 'الحالة = مفتوح');

  b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'رجعنا نتكلم'));
  assert.ok(!apiCalls(calls, b).includes('deleteMessage'), 'العضو رجع يكتب عادي');
});

test('عضو عادي ميقدرش يقفل الجروب', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'قفل الجروب'));
  assert.ok(!apiCalls(calls, b).includes('setChatPermissions'), 'مفيش استدعاء قفل');
  assert.equal((await getSettings(env, chat)).locked, undefined, 'الحالة متغيرتش');
});

test('قفل الجروب بيرجّع الصلاحيات زي ما كانت بالحرف (snapshot)', async () => {
  const { env, chat, calls } = await setup();
  const before = (await import('../src/tg.js')).chatPermissions(env, chat);
  await handleUpdate(env, msg(chat, OWNER, 'قفل الجروب'));
  const locked = await getSettings(env, chat);
  assert.equal(locked.locked, true);
  assert.deepEqual(locked.locked_perms, await before, 'الصورة اتخزنت قبل القفل');

  // 2026-12-28 · القفل مابقاش بيلمس صلاحيات تليجرام، فمفيش رجوع صلاحيات.
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'فتح الجروب'));
  const restore = calls.slice(b).find((c) => c.method === 'setChatPermissions');
  assert.equal(restore, undefined, 'مفيش رجوع صلاحيات — مفيش تقييد من الأساس');
  assert.equal((await getSettings(env, chat)).locked, false, 'الحالة رجعت مفتوح');
});

test('صاحب البوت بيكتب والجروب مقفول (القفل بالمسح مش بالتقييد)', async () => {
  const { env, chat, calls } = await setup();
  await handleUpdate(env, msg(chat, OWNER, 'قفل الجروب'));
  assert.equal((await getSettings(env, chat)).locked, true);
  const OWNER_ID = OWNER;
  const b = calls.length;
  await handleUpdate(env, { update_id: 999, message: { message_id: 55, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: OWNER_ID, first_name: 'محمد' }, text: 'كلام صاحب البوت' } });
  assert.ok(!apiCalls(calls, b).includes('deleteMessage'), 'كلامه عدّى والجروب مقفول');
  const b2 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'كلام عضو عادي'));
  assert.ok(apiCalls(calls, b2).includes('deleteMessage'), 'كلام العادي اتمسح');
});
