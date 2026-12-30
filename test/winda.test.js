import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1;
const ADMIN = 2;
const MEMBER = 77;
let n = 0;
const m = (chat, from, text, extra = {}) => ({
  message_id: ++n,
  date: 1,
  chat: { id: chat, type: 'supergroup', title: 'احا' },
  from: { id: from, first_name: 'عضو' + from },
  text,
  ...extra,
});
const msg = (chat, from, text, extra = {}) => ({ update_id: ++n, message: m(chat, from, text, extra) });

async function scene(extra = {}) {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN], ...extra });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const lastText = (calls) => {
  const sends = calls.filter((c) => c.method === 'sendMessage');
  return sends.length ? String(sends[sends.length - 1].body.text || '') : '';
};

// ---------------- منعه ----------------

test('منعه: كلمة ممنوعة على عضو واحد بتتمسح، والباقي بيكتبوا عادي', async () => {
  const { env, calls, chat } = await scene();
  const target = m(chat, MEMBER, 'أهلاً');
  await handleUpdate(env, msg(chat, ADMIN, 'منعه خروف', { reply_to_message: target }));

  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'انت خروف أوي'));
  const del = calls.slice(before).find((c) => c.method === 'deleteMessage');
  assert.ok(del, 'رسالة العضو المفروض تتمسح');

  // عضو تاني بيكتب نفس الكلمة: مفيش مسح
  const before2 = calls.length;
  await handleUpdate(env, msg(chat, 88, 'انت خروف أوي'));
  assert.equal(calls.slice(before2).some((c) => c.method === 'deleteMessage'), false);
});

// ---------------- الردود ----------------

test('ردود مميزة: الكلمة بتجيب الرد الجاهز', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اضف رد مميز فيصل | تعال يا فيصل يتكلموا عنك'));
  await handleUpdate(env, msg(chat, MEMBER, 'وين فيصل'));
  assert.match(lastText(calls), /تعال يا فيصل/);
});

test('رد انلاين: كلمة بترجّع رسالة بزرار لينك', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اضف رد انلاين الموقع | افتح الموقع | https://example.com/x'));
  await handleUpdate(env, msg(chat, MEMBER, 'فين الموقع'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const button = last.body.reply_markup?.inline_keyboard?.[0]?.[0];
  assert.equal(button?.url, 'https://example.com/x');
});

test('اضف ردي: الرد بيتسجل وبعدها اسم العضو بيجيب الرد', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'اضف ردي'));
  await handleUpdate(env, msg(chat, MEMBER, 'أنا موجود يا جماعة'));
  assert.match(lastText(calls), /اتسجل/);

  await handleUpdate(env, msg(chat, 99, 'يا عضو77 انت فين'));
  const said = calls.slice(-3).map((c) => String(c.body.caption || c.body.text || '')).join(' ');
  assert.match(said, /أنا موجود يا جماعة/);
});

test('كيبورد: بيتبعت reply_markup بأزرار', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'كيبورد زر اول | زر تاني'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const rows = last.body.reply_markup?.keyboard;
  assert.equal(rows?.length, 2);
  assert.equal(rows[0][0].text, 'زر اول');
});

// ---------------- جنسي ----------------

test('جنسي: بيتسجل وبيتقري', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'تحديد جنسي ولد'));
  await handleUpdate(env, msg(chat, MEMBER, 'جنسي'));
  assert.match(lastText(calls), /ولد/);
});

// ---------------- قفل التعديل ----------------

test('قفل التعديل: تعديل لينك بيتحذف، وتعديل نص لنص بيعدي', async () => {
  const { env, calls, chat } = await scene();

  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, edited_message: m(chat, MEMBER, 'شوف https://bad.example') });
  assert.ok(calls.slice(before).some((c) => c.method === 'deleteMessage'), 'تعديل فيه لينك لازم يتمسح');
  assert.ok(
    calls.slice(before).some((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(OWNER)),
    'المالك لازم ياخد إشعار',
  );

  const before2 = calls.length;
  await handleUpdate(env, { update_id: ++n, edited_message: m(chat, MEMBER, 'كلام عادي بس') });
  assert.equal(calls.slice(before2).some((c) => c.method === 'deleteMessage'), false);
});

// ---------------- برنت ----------------

test('برنت: بيوري مين كتم العضو وامتى', async () => {
  const { env, calls, chat } = await scene();
  const target = m(chat, MEMBER, 'سبام');
  await handleUpdate(env, msg(chat, ADMIN, 'كتم', { reply_to_message: target }));
  await handleUpdate(env, msg(chat, ADMIN, 'برنت', { reply_to_message: target }));
  assert.match(lastText(calls), /كتم/);
});

// ---------------- لايك ايدي ----------------

test('لايك ايدي: الزرار بيزوّد العداد', async () => {
  const { env, calls, db, chat } = await scene();
  await handleUpdate(env, {
    update_id: ++n,
    callback_query: {
      id: 'cb1',
      from: { id: 99, first_name: 'ليّك' },
      data: `wl:${chat}:${MEMBER}`,
      message: { message_id: 5, chat: { id: chat, type: 'supergroup' } },
    },
  });
  const row = db.prepare('SELECT likes FROM id_likes WHERE chat_id = ? AND user_id = ?').get(String(chat), MEMBER);
  assert.equal(Number(row?.likes), 1);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery'));
});

// ---------------- مانع الإباحي ----------------

test('مانع الإباحي: صورة مخالفة بتتمسح وبيتسجل تحذير', async () => {
  const { env, calls, db, chat } = await scene();
  const settings = await getSettings(env, chat);
  await saveSettings(env, chat, { ...settings, extras: { ...settings.extras, porn: { enabled: true, limit: 3, mute_minutes: 60 } } });
  env.AI = { run: async () => ({ description: 'yes' }) };

  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, '', { photo: [{ file_id: 'small' }, { file_id: 'big' }] }));
  assert.ok(calls.slice(before).some((c) => c.method === 'deleteMessage'), 'الصورة لازم تتمسح');
  const row = db.prepare('SELECT value FROM state WHERE key = ?').get(`porn:${chat}:${MEMBER}`);
  assert.equal(Number(row?.value), 1);
});

test('مانع الإباحي مقفول: مفيش أي فحص ولا مسح', async () => {
  const { env, calls, chat } = await scene();
  env.AI = { run: async () => ({ description: 'yes' }) };
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, '', { photo: [{ file_id: 'small' }, { file_id: 'big' }] }));
  assert.equal(calls.slice(before).some((c) => c.method === 'deleteMessage'), false);
  assert.equal(calls.slice(before).some((c) => c.method === 'getFile'), false);
});

// ---------------- متفاعلين ----------------

test('متفاعلين: التوب من سجل الرسايل', async () => {
  const { env, calls, db, chat } = await scene();
  const at = new Date().toISOString();
  for (let i = 0; i < 3; i += 1) {
    db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)').run(String(chat), 500 + i, MEMBER, at);
  }
  db.prepare('INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)').run(String(chat), 600, 99, at);
  await handleUpdate(env, msg(chat, MEMBER, 'متفاعلين'));
  assert.match(lastText(calls), /المتفاعلين/);
  assert.match(lastText(calls), /رسالة/);
});

// ---------------- القنوات ----------------

test('قفل القنوات: رسالة قناة بتتحذف والقناة بتتحظر', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'قفل القنوات بالحظر'));
  const before = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    message: {
      message_id: ++n,
      date: 1,
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: 777000, first_name: 'قناة', is_bot: true },
      sender_chat: { id: -1001234567890, type: 'channel', title: 'قناة اخبار' },
      text: 'خبر مهم',
    },
  });
  assert.ok(calls.slice(before).some((c) => c.method === 'deleteMessage'));
  assert.ok(calls.slice(before).some((c) => c.method === 'banChatSenderChat'));
});

// ---------------- أسباب العقوبات ----------------

test('2026-12-31 · الكلام الزيادة بعد الأمر مابقاش أمر خالص (قرار محمد)', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'تفعيل الاسباب للمشرفين'));
  const target = m(chat, MEMBER, 'سبام زيادة');
  const before = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'كتم مسبب مشاكل', { reply_to_message: target }));
  assert.equal(calls.slice(before).some((c) => c.method === 'restrictChatMember'), false, 'مفيش كتم');
});

test('من غير تفعيل الأسباب: الكلام الزيادة مش أمر', async () => {
  const { env, calls, chat } = await scene();
  const target = m(chat, MEMBER, 'سبام زيادة');
  const before = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'كتم مسبب مشاكل', { reply_to_message: target }));
  assert.equal(calls.slice(before).some((c) => c.method === 'restrictChatMember'), false);
});

// ---------------- إصلاحات بعد الاختبار التشخيصي ----------------

test('رد مميز: بيشتغل فورًا بعد الإضافة (من غير ما الكاش يعلّق)', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اضف رد مميز تجربة | رد التجربة'));
  await handleUpdate(env, msg(chat, MEMBER, 'عايز تجربة'));
  assert.match(lastText(calls), /رد التجربة/);
});

test('كيبورد: الأزرار بتروح مع رسالة عادية كمان، مش بس رسالة التأكيد', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'كيبورد زر١ | زر٢'));
  await handleUpdate(env, msg(chat, MEMBER, 'نقاطي'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(last.body.reply_markup?.keyboard?.[0]?.[0]?.text, 'زر١');
});

test('كيبورد مسح: الأزرار بتختفي من الرسايل اللي بعدها', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'كيبورد زر١ | زر٢'));
  await handleUpdate(env, msg(chat, ADMIN, 'كيبورد مسح'));
  await handleUpdate(env, msg(chat, MEMBER, 'نقاطي'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(last.body.reply_markup?.keyboard, undefined);
});

test('قفل التعديل: أمر شات بيرد في الجروب وبيمنع تعديل اللينك', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'قفل التعديل'));
  assert.match(lastText(calls), /قفل التعديل اتفعّل/);

  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, edited_message: m(chat, MEMBER, 'شوف https://x.example') });
  assert.ok(calls.slice(before).some((c) => c.method === 'deleteMessage'));

  await handleUpdate(env, msg(chat, ADMIN, 'فتح التعديل'));
  const before2 = calls.length;
  await handleUpdate(env, { update_id: ++n, edited_message: m(chat, MEMBER, 'شوف https://x.example') });
  assert.equal(calls.slice(before2).some((c) => c.method === 'deleteMessage'), false);
});

test('رد انلاين: بيبعت كلام مفهوم مش الكلمة المفتاحية', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اضف رد انلاين موقع | افتح | https://example.com'));
  await handleUpdate(env, msg(chat, MEMBER, 'فين موقع'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(last.body.text, '🔗 افتح 👇');
  assert.equal(last.body.reply_markup?.inline_keyboard?.[0]?.[0]?.url, 'https://example.com');
});

test('رد انلاين: النص الرابع الاختياري بيتستخدم لو موجود', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, ADMIN, 'اضف رد انلاين موقع | افتح | https://example.com | اتفضل الموقع بتاعنا'));
  await handleUpdate(env, msg(chat, MEMBER, 'فين موقع'));
  const last = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(last.body.text, 'اتفضل الموقع بتاعنا');
});
