// الواجهة (Mini App): التحقق من initData، والصلاحيات، وتعديل الإعدادات من غير البوت.
import test from 'node:test';
import assert from 'node:assert/strict';

import { verifyInitData, handleAppApi } from '../src/miniapp.js';
import { registerGroup, getSettings } from '../src/store.js';
import { makeEnv, uniqueChat } from './fake.js';

const TOKEN = 'test-token';
const OWNER = 700;
const ADMIN = 701;
const MEMBER = 702;

async function hmacHex(keyBytes, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** يبني initData موقّع زي اللي تيليجرام بيبعته. */
async function signInitData(user, { token = TOKEN, authDate = Math.floor(Date.now() / 1000) } = {}) {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAExample',
    user: JSON.stringify(user),
  });
  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = await hmacHex(new TextEncoder().encode('WebAppData'), token);
  const hash = await hmacHex(Buffer.from(secret, 'hex'), checkString);
  params.set('hash', hash);
  return params.toString();
}

function post(env, body) {
  return handleAppApi(env, new Request('https://x/app/api', { method: 'POST', body: JSON.stringify(body) }));
}

test('initData الموقّع بيتقبل، وأي تحريف فيه بيترفض', async () => {
  const user = { id: OWNER, first_name: 'محمد' };
  const good = await signInitData(user);
  assert.equal((await verifyInitData(TOKEN, good)).id, OWNER);

  const tampered = good.replace('AAExample', 'AAOther');
  assert.equal(await verifyInitData(TOKEN, tampered), null, 'تغيير أي حقل بيكسر التوقيع');

  const wrongToken = await signInitData(user, { token: 'other-token' });
  assert.equal(await verifyInitData(TOKEN, wrongToken), null, 'توكن تاني مش بيتقبل');

  const old = await signInitData(user, { authDate: Math.floor(Date.now() / 1000) - 60 * 60 * 30 });
  assert.equal(await verifyInitData(TOKEN, old), null, 'بيانات أقدم من يوم مالهاش لازمة');
});

test('الواجهة بترجّع جروبات الأدمن وباقي بياناته', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب المذاكرة', OWNER);

  const initData = await signInitData({ id: OWNER, first_name: 'محمد' });
  const res = await post(env, { initData, action: 'me' });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.user.name, 'محمد');
  assert.ok(body.groups.some((g) => g.chat_id === chat), 'الجروب اللي بيديره موجود');
  assert.equal(body.total_locks, body.groups.reduce((sum, g) => sum + g.locks, 0), 'عدد الأقفال الشغالة = مجموع أقفال جروباته');
  assert.equal(body.rank, 1, 'أول لاعب في الداتابيز');
  assert.ok(body.players >= 1, 'عدد اللاعبين بيتحسب');
});

test('قفل من الواجهة بيتحفظ في نفس إعدادات البوت', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const initData = await signInitData({ id: ADMIN, first_name: 'مشرف' });

  const res = await post(env, { initData, action: 'toggle_lock', chatId: chat, key: 'links' });
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.settings.locks.links, true);
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, true, 'الإعداد اتحفظ فعلًا في القاعدة');
});

test('مين مش أدمن ميقدرش يغيّر حاجة، ومين مش موقّع ميشوفش حاجة', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);

  const member = await signInitData({ id: MEMBER, first_name: 'عضو' });
  const denied = await post(env, { initData: member, action: 'toggle_lock', chatId: chat, key: 'links' });
  assert.equal(denied.status, 403);
  assert.equal((await getSettings(env, chat)).locks.links, false, 'مفيش تغيير');

  const anonymous = await post(env, { initData: 'user=%7B%7D&hash=deadbeef', action: 'me' });
  assert.equal(anonymous.status, 401);
});

test('الحماية الجاهزة والعقوبة بيتغيّروا من الواجهة', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const initData = await signInitData({ id: ADMIN, first_name: 'مشرف' });

  const strong = await (await post(env, { initData, action: 'preset', chatId: chat, key: 'strong' })).json();
  assert.equal(strong.settings.locks.media, true);
  assert.equal(strong.settings.locks.words, true);

  const before = (await getSettings(env, chat)).penalty;
  const cycled = await (await post(env, { initData, action: 'cycle_penalty', chatId: chat })).json();
  assert.notEqual(cycled.settings.penalty, before);
});

test('الواجهة بتعرف الحماية الجاهزة الشغالة دلوقتي', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const initData = await signInitData({ id: OWNER, first_name: 'محمد' });

  const before = await (await post(env, { initData, action: 'group', chatId: chat })).json();
  assert.equal(before.settings.preset, null, 'جروب جديد مفيهوش أقفال = مفيش حماية جاهزة متطابقة');

  await post(env, { initData, action: 'preset', chatId: chat, key: 'light' });
  const light = await (await post(env, { initData, action: 'group', chatId: chat })).json();
  assert.equal(light.settings.preset, 'light', 'بعد ما دوست خفيفة');

  await post(env, { initData, action: 'preset', chatId: chat, key: 'strong' });
  const after = await (await post(env, { initData, action: 'group', chatId: chat })).json();
  assert.equal(after.settings.preset, 'strong', 'بعد ما دوست قوية');

  await post(env, { initData, action: 'toggle_lock', chatId: chat, key: 'gifs' });
  const mixed = await (await post(env, { initData, action: 'group', chatId: chat })).json();
  assert.equal(mixed.settings.preset, null, 'قفل مخصص مش تابع لأي حماية جاهزة');
});

test('عدد الأعضاء بيتقرا من تيليجرام مش من جدول البوت', async () => {
  const { env, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // ٣ أعضاء مسجلين في الداتابيز — الرقم المعروض لازم يبقى رد تيليجرام (١٣٧) مش ٣
  for (const id of [OWNER, ADMIN, MEMBER]) {
    db.prepare('INSERT INTO members (chat_id, user_id, first_name) VALUES (?, ?, ?)').run(chat, id, 'عضو');
  }
  const initData = await signInitData({ id: OWNER, first_name: 'محمد' });
  const body = await (await post(env, { initData, action: 'group', chatId: chat })).json();
  assert.equal(body.members, 137, 'الرقم من getChatMemberCount');

  // ولما تيليجرام يفشل: «—» مش رقم من الداتابيز
  const broken = { ...env, SETTINGS: { get: async () => null, put: async () => {} } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: false, description: 'not enough rights' }) });
  const failed = await (await handleAppApi(broken, new Request('https://x/app/api', { method: 'POST', body: JSON.stringify({ initData, action: 'group', chatId: chat }) }))).json();
  globalThis.fetch = realFetch;
  assert.equal(failed.members, null, 'لو تيليجرام رفض، مفيش رقم');
});

test('التوب بيعرض اسم حقيقي من تيليجرام لو الاسم مش متخزن', async () => {
  const { env, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // لاعب عنده نقط بس من غير اسم متخزن (زي اللي بيدخل من لعبة)
  db.prepare('INSERT INTO members (chat_id, user_id, points) VALUES (?, ?, ?)').run(chat, 999111, 50);
  const initData = await signInitData({ id: OWNER, first_name: 'محمد' });
  const body = await (await post(env, { initData, action: 'me' })).json();
  assert.equal(body.top[0].name, 'اسم999111', 'الاسم اتجاب من getChatMember واستُخدم');
  const stored = db.prepare('SELECT first_name FROM members WHERE user_id = 999111').get();
  assert.equal(stored.first_name, 'اسم999111', 'والاسم اتخزن مش كل مرة');
});
