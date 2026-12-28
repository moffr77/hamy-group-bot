// «رتبتي» — رتبة العضو في الجروب: المالك · مالك الجروب · أدمن عادي · عضو.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 7001, MEMBER = 7002;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });

async function fresh() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}

const lastReply = (calls) => textOf(sent(calls, 'sendMessage').filter((c) => c.body.chat_id !== undefined).pop());
// بنقارن النص من غير تاجات — الصياغات بتتغير والرتبة هي اللي لازم تبان.
const plain = (t) => String(t || '').replace(/<[^>]+>/g, ' ');

test('رتبتي: العضو العادي بيشوف «عضو»', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, MEMBER, 'رتبتي'));
  const reply = lastReply(calls);
  assert.match(plain(reply), /عضو/);
  assert.doesNotMatch(plain(reply), /أدمن عادي/, 'العضو مش أدمن');
});

test('رتبتي: الأدمن بيشوف «أدمن عادي»', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, ADMIN, 'رتبتي'));
  assert.match(plain(lastReply(calls)), /أدمن عادي/);
});

test('رتبتي: صاحب البوت بيشوف «المالك» مش «أدمن عادي»', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, OWNER, 'رتبتي'));
  const reply = plain(lastReply(calls));
  assert.match(reply, /المالك/);
  assert.doesNotMatch(reply, /أدمن عادي/, 'المالك مش أدمن عادي');
});

test('رتبتي: مالك الجروب (creator) بيشوف «مالك الجروب»', async () => {
  const { env, chat, calls } = await fresh();
  // بنخلي تيليجرام يقول creator لعضو مش صاحب البوت
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/getChatMember')) {
      calls.push({ method: 'getChatMember', body: JSON.parse(init.body) });
      return { ok: true, json: async () => ({ ok: true, result: { status: 'creator', user: { id: 9 } } }) };
    }
    return real(url, init);
  };
  try {
    await handleUpdate(env, msg(chat, 9, 'رتبتي'));
  } finally {
    globalThis.fetch = real;
  }
  assert.match(plain(lastReply(calls)), /مالك الجروب/);
});

test('رتبتي: لو تيليجرام رفض، البوت بيقول إنه مش عارف بدل ما يخمّن', async () => {
  const { env, chat, calls } = await fresh();
  globalThis.__fail = { getChatMember: 'Bad Request: chat not found' };
  try {
    await handleUpdate(env, msg(chat, MEMBER, 'رتبتي'));
  } finally {
    globalThis.__fail = null;
  }
  const reply = lastReply(calls);
  assert.match(plain(reply), /تيليجرام/);
  assert.doesNotMatch(plain(reply), /عضو|أدمن|مالك/, 'مفيش تخمين');
});

test('رتبتي: اللي مش في الجروب بياخد رد صريح', async () => {
  const { env, chat, calls } = await fresh();
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/getChatMember')) {
      calls.push({ method: 'getChatMember', body: JSON.parse(init.body) });
      return { ok: true, json: async () => ({ ok: true, result: { status: 'left', user: { id: 11 } } }) };
    }
    return real(url, init);
  };
  try {
    await handleUpdate(env, msg(chat, 11, 'رتبتي'));
  } finally {
    globalThis.fetch = real;
  }
  assert.match(plain(lastReply(calls)), /(?:مش لاقيك في الجروب|مش (?:عضو )?في الجروب)/);
});

test('رتبتي: قراءة بس — مفيش ترقية ولا كتم ولا طرد ولا حذف', async () => {
  const { env, chat, calls, db } = await fresh();
  const logsBefore = db.prepare('SELECT count(*) c FROM admin_log').get().c;
  await handleUpdate(env, msg(chat, MEMBER, 'رتبتي'));
  await handleUpdate(env, msg(chat, ADMIN, 'رتبتي'));
  const bad = ['restrictChatMember', 'banChatMember', 'promoteChatMember', 'demoteChatMember', 'deleteMessage', 'setChatPermissions'];
  for (const m of bad) assert.equal(sent(calls, m).length, 0, 'مفيش نداء ' + m);
  assert.equal(db.prepare('SELECT count(*) c FROM admin_log').get().c, logsBefore, 'مفيش سطر في سجل الإدارة');
});
