import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { getSettings, registerGroup, saveSettings } from '../src/store.js';
import { addGateChannel, addGateChannelSmart, clearGate, getGate, isSubscribed, looksLikeBotUse, sendGate } from '../src/subgate.js';

const OWNER = 1;
const ADMIN = 4242;
const MEMBER = 77;
const CHANNEL = -1009999999999;

let n = 0;
const msg = (chat, from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: extra.chatType || 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text, ...extra },
});

async function scene({ subscribers = [], channel = CHANNEL } = {}) {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN], channel, subscribers });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const st = await getSettings(env, chat);
  st.whisper = { enabled: true };
  st.games = { enabled: true };
  await saveSettings(env, chat, st);
  if (channel) await addGateChannel(env, String(channel), 'سورس Cyborg');
  return { env, calls, db, chat };
}

const texts = (calls, from) => sent(calls, 'sendMessage').filter((c) => !from || c.body.chat_id === from).map((c) => c.body.text || '');

test('قناة مش متظبطة = الباب مفتوح ومفيش أي فحص', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const sub = await isSubscribed(env, MEMBER);
  assert.equal(sub.gate, false);
  assert.equal(sub.ok, true);
  assert.equal(sent(calls, 'getChatMember').length, 0);
});

test('مش مشترك في الخاص: رسالة اشتراك واحدة بس ومفيش أي وظيفة', async () => {
  const ctx = await scene();
  await handleUpdate(ctx.env, msg(MEMBER, MEMBER, 'نقاطي', { chatType: 'private' }));
  const out = texts(ctx.calls, MEMBER);
  assert.equal(out.length, 1, out.join(' | '));
  assert.match(out[0], /اشترك في «سورس Cyborg»/, 'نص هادي ومختصر');
  const kb = sent(ctx.calls, 'sendMessage')[0].body.reply_markup.inline_keyboard;
  assert.ok(kb[0][0].url.includes('t.me'));
  assert.equal(kb[1][0].callback_data, 'sub:check');
});

test('مشترك: البوت شغال عادي', async () => {
  const ctx = await scene({ subscribers: [MEMBER] });
  await handleUpdate(ctx.env, msg(MEMBER, MEMBER, 'نقاطي', { chatType: 'private' }));
  assert.doesNotMatch(texts(ctx.calls, MEMBER).join(' '), /اشترك/);
});

test('الكاش: فحص واحد بس في الساعة', async () => {
  const ctx = await scene({ subscribers: [MEMBER] });
  await isSubscribed(ctx.env, MEMBER);
  await isSubscribed(ctx.env, MEMBER);
  await isSubscribed(ctx.env, MEMBER);
  assert.equal(sent(ctx.calls, 'getChatMember').filter((c) => String(c.body.chat_id) === String(CHANNEL)).length, 1);
  // بعد force بيتفحص تاني
  await isSubscribed(ctx.env, MEMBER, { force: true });
  assert.equal(sent(ctx.calls, 'getChatMember').filter((c) => String(c.body.chat_id) === String(CHANNEL)).length, 2);
});

test('الجروب: البوابة مقفولة — غير المشترك بيستخدم البوت على طول', async () => {
  const ctx = await scene({ subscribers: [] });
  await handleUpdate(ctx.env, msg(ctx.chat, 555, 'همسه'));
  const toUser = texts(ctx.calls, 555);
  assert.equal(toUser.filter((t) => /اشترك/.test(t)).length, 0, 'مفيش رسالة اشتراك بسبب طلب جروب');
});

test('الجروب: الأدمن بيكمل عادي حتى لو مش مشترك', async () => {
  const ctx = await scene({ subscribers: [] });
  await handleUpdate(ctx.env, msg(ctx.chat, ADMIN, 'تثبيت', { reply_to_message: { message_id: 9, from: { id: MEMBER } } }));
  assert.doesNotMatch(texts(ctx.calls, ctx.chat).join(' '), /اشترك في قناة/);
  assert.ok(sent(ctx.calls, 'pinChatMessage').length >= 1);
});

test('الجروب: الكلام العادي مش بيتقفل على المشتركين ولا غيرهم', async () => {
  const ctx = await scene();
  await handleUpdate(ctx.env, msg(ctx.chat, 555, 'صباح الخير يا جماعة'));
  assert.equal(texts(ctx.calls, ctx.chat).length, 0);
});

test('«تحققت» بتعيد الفحص وبتفتح الباب', async () => {
  const ctx = await scene({ subscribers: [MEMBER] });
  // الأول مش مشترك في الكاش
  await isSubscribed(ctx.env, MEMBER, { force: true });
  ctx.db.prepare('UPDATE sub_checks SET ok = 0 WHERE user_id = ?').run(MEMBER);
  await handleUpdate(ctx.env, {
    update_id: ++n,
    callback_query: { id: 'cb1', from: { id: MEMBER, first_name: 'عضو' }, data: 'sub:check', message: { message_id: 5, chat: { id: MEMBER, type: 'private' } } },
  });
  const answers = sent(ctx.calls, 'answerCallbackQuery').map((c) => c.body.text);
  assert.ok(answers.some((t) => /تمام/.test(t)), answers.join(' | '));
});

test('كلمات الاستخدام بتتعرف', () => {
  assert.equal(looksLikeBotUse({ text: 'همسه' }), true);
  assert.equal(looksLikeBotUse({ text: '/start' }), true);
  assert.equal(looksLikeBotUse({ text: 'ه' }), true);
  assert.equal(looksLikeBotUse({ text: 'ازيك يا صاحبي' }), false);
  assert.equal(looksLikeBotUse({ text: 'سؤال', reply_to_message: { from: { is_bot: true } } }), true);
});

test('المالك بيظبط القناة من الشات وبيلغيها', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [OWNER] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await handleUpdate(env, msg(chat, OWNER, 'قناة الاشتراك @source_cyborg'));
  assert.match(texts(calls, chat).at(-1), /source_cyborg/);
  assert.equal((await isSubscribed(env, MEMBER)).gate, true);
  await handleUpdate(env, msg(chat, OWNER, 'قناة الاشتراك'));
  assert.match(texts(calls, chat).at(-1), /source_cyborg/);
  await handleUpdate(env, msg(chat, OWNER, 'قناة الاشتراك قفل'));
  assert.equal((await isSubscribed(env, MEMBER)).gate, false);
  // غير المالك ميقدرش
  await handleUpdate(env, msg(chat, MEMBER, 'قناة الاشتراك @evil'));
  assert.equal((await isSubscribed(env, MEMBER)).gate, false);
});

test('البوت لما يتضاف في قناة: المالك بيوصله الآيدي وزرار الإضافة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [OWNER] });
  await handleUpdate(env, {
    update_id: ++n,
    my_chat_member: { chat: { id: -1007777777777, type: 'channel', title: '٢٠١ كتب Pdf' }, new_chat_member: { status: 'administrator' } },
  });
  const dm = sent(calls, 'sendMessage').at(-1);
  assert.equal(dm.body.chat_id, OWNER);
  assert.match(dm.body.text, /٢٠١ كتب Pdf/);
  assert.equal(dm.body.reply_markup.inline_keyboard[0][0].callback_data, 'sub:add:-1007777777777');
});

test('قناتين: لازم الاتنين، والرسالة بتعرض الناقص بس', async () => {
  const M2 = 88; // عضو مختلف عشان cooldown رسالة الاشتراك
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [M2] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await addGateChannel(env, String(CHANNEL), 'سورس Cyborg');
  await addGateChannel(env, '-1007777777777', '٢٠١ كتب Pdf');
  // مشترك في الأولى بس
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 1, ?)').run(M2, String(CHANNEL), new Date().toISOString());
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 0, ?)').run(M2, '-1007777777777', new Date().toISOString());
  const sub = await isSubscribed(env, M2);
  assert.equal(sub.ok, false);
  assert.equal(sub.missing.length, 1);
  assert.equal(sub.missing[0].title, '٢٠١ كتب Pdf');
  await handleUpdate(env, msg(M2, M2, 'نقاطي', { chatType: 'private' }));
  const out = texts(calls, M2).at(-1);
  assert.match(out, /٢٠١ كتب Pdf/);
  assert.doesNotMatch(out, /سورس Cyborg/);
  assert.equal(sent(calls, 'sendMessage').at(-1).body.reply_markup.inline_keyboard.length, 2); // قناة + تحققت
});

test('قناة بترجع خطأ من تيليجرام: الباب بيفضل مفتوح والخطأ بيتسجل', async () => {
  const { env, db } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [] });
  await addGateChannel(env, String(CHANNEL), 'سورس Cyborg');
  globalThis.__fail = { getChatMember: 'Bad Request: member list is inaccessible' };
  const sub = await isSubscribed(env, 999, { force: true });
  globalThis.__fail = null;
  assert.equal(sub.ok, true, 'مش هنقفل الباب بسبب عطل');
  const logged = db.prepare("SELECT * FROM admin_log WHERE action = 'gate_error'").all();
  assert.equal(logged.length, 1);
});

test('المالك بيعدّي دايمًا حتى لو الكاش سلبي', async () => {
  const { env, db } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [] });
  await addGateChannel(env, String(CHANNEL), 'سورس Cyborg');
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 0, ?)').run(OWNER, String(CHANNEL), new Date().toISOString());
  const sub = await isSubscribed(env, OWNER);
  assert.equal(sub.ok, true);
  assert.equal(sub.owner, true);
});

test('لينك الزرار: يوزرنيم لو موجود، واللينك كنص في الرسالة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [] });
  const res = await addGateChannelSmart(env, String(CHANNEL));
  assert.equal(res.added, true);
  const url = res.channels[0].url;
  assert.match(url, /^https:\/\/t\.me\//);
  assert.doesNotMatch(url, /^https:\/\/t\.me\/c\//, 'مش رابط داخلي');
  const sub = await isSubscribed(env, 555);
  await sendGate(env, 555, 555, sub);
  const body = sent(calls, 'sendMessage').at(-1).body;
  assert.ok(body.text.includes(url), 'اللينك موجود في نص الرسالة');
});

test('زرار الإضافة: تعديل الرسالة + شيل الكيبورد + سطر واحد، ومفيش تكرار', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [OWNER] });
  const cb = (id) => ({ update_id: ++n, callback_query: { id: 'cb' + id, from: { id: OWNER, first_name: 'محمد' }, data: `sub:add:${id}`, message: { message_id: 9, chat: { id: OWNER, type: 'private' } } } });
  await handleUpdate(env, cb('-1005555555555'));
  const edit = sent(calls, 'editMessageText').at(-1);
  assert.match(edit.body.text, /تمت إضافة/);
  assert.deepEqual(edit.body.reply_markup.inline_keyboard, []);
  assert.ok(sent(calls, 'answerCallbackQuery').some((c) => /تمت إضافة/.test(c.body.text || '')));
  assert.match(sent(calls, 'sendMessage').at(-1).body.text, /شغال على:/);
  // تاني مرة: مضافة خلاص ومفيش تعديل جديد
  const before = sent(calls, 'editMessageText').length;
  await handleUpdate(env, cb('-1005555555555'));
  assert.equal(sent(calls, 'editMessageText').length, before);
  assert.ok(sent(calls, 'answerCallbackQuery').some((c) => /مضافة خلاص/.test(c.body.text || '')));
});

test('إشعار «البوت بقى في قناة» مرة واحدة لكل قناة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [OWNER] });
  const upd = { update_id: ++n, my_chat_member: { chat: { id: -1008888888888, type: 'channel', title: 'قناة' }, new_chat_member: { status: 'member' } } };
  await handleUpdate(env, upd);
  await handleUpdate(env, { ...upd, update_id: ++n, my_chat_member: { ...upd.my_chat_member, new_chat_member: { status: 'administrator' } } });
  const notes = sent(calls, 'sendMessage').filter((c) => /البوت بقى في قناة/.test(c.body.text || ''));
  assert.equal(notes.length, 1);
});

test('«تحققت» بعد الاشتراك: الواجهة الرئيسية على طول', async () => {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN], channel: CHANNEL, subscribers: [MEMBER] });
  await addGateChannel(env, String(CHANNEL), 'سورس Cyborg');
  db.prepare('INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, 0, ?)').run(MEMBER, String(CHANNEL), new Date().toISOString());
  await handleUpdate(env, {
    update_id: ++n,
    callback_query: { id: 'cb9', from: { id: MEMBER, first_name: 'عضو' }, data: 'sub:check', message: { message_id: 5, chat: { id: MEMBER, type: 'private' } } },
  });
  const texts = sent(calls, 'sendMessage').map((c) => c.body.text || '');
  assert.ok(texts.includes('تم ✅'), texts.join(' | '));
  assert.ok(sent(calls, 'sendPhoto').length >= 1, 'كارت الواجهة اتبعت');
  const edit = sent(calls, 'editMessageText').at(-1);
  assert.deepEqual(edit.body.reply_markup.inline_keyboard, []);
});

test('تلات قنوات: الخاص بيطلب التلاتة، والرسالة فيها زرار لكل واحدة', async () => {
  const U = 9099; // مستخدم جديد عشان كولداون رسالة الاشتراك (١٠ دقايق) ميمنعش الاختبار
  const CH = { '-1005721449130': [], '-1003945976264': [], '-1005890976345': [U] };
  const { env, calls } = makeEnv({ owner: 1, channels: CH });
  await addGateChannel(env, '-1005721449130', 'سورس Cyborg', 'https://t.me/CyborgSource');
  await addGateChannel(env, '-1003945976264', '٢٠١ كتب Pdf', 'https://t.me/cCFIWnW4qXIzM2Q0');
  await addGateChannel(env, '-1005890976345', 'حبر على ورق', 'https://t.me/hibr_ala_waraq');

  const sub = await isSubscribed(env, U);
  assert.equal(sub.ok, false, 'مشترك في واحدة بس → البوابة مقفولة');
  assert.equal(sub.missing.length, 2, 'الناقص قناتين');

  await sendGate(env, U, U, sub);
  const msg = calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(U)).at(-1);
  const kb = typeof msg.body.reply_markup === 'string' ? JSON.parse(msg.body.reply_markup) : msg.body.reply_markup;
  const buttons = kb.inline_keyboard.flat().map((b) => b.text);
  assert.ok(buttons.some((t) => /سورس Cyborg/.test(t)), 'زرار القناة الأولى');
  assert.ok(buttons.some((t) => /كتب Pdf/.test(t)), 'زرار القناة التانية');
  assert.ok(buttons.some((t) => /تحققت/.test(t)), 'زرار التحقق');
  assert.ok(!buttons.some((t) => /حبر على ورق/.test(t)), 'المشترك فيها مش بيتبعتله زرار');
});

// 2026-12-29 · محمد: «الهمسات لما تحوله في الخاص تشتغل ويبعت حتى لو مش مشترك في القناة».
test('الهمسة في الخاص بتشتغل لعضو مش مشترك في القناة', async () => {
  const { run } = await import('../src/store.js');
  const { env, calls, chat } = await scene({ subscribers: [] });
  // العضو عمل همسة من الجروب → توكن في state
  const token = 'ABC123';
  await run(env, 'INSERT OR REPLACE INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
    `wtok:${token}`,
    JSON.stringify({ exp: Date.now() + 600000, from: MEMBER, to: 555, to_name: 'سارة', chat, id: 'w-1', mid: 40 }),
    new Date().toISOString(),
  ]);
  // ١) /start whisper_<token> في الخاص — مش مشترك، ولازم ياخد الطلب مش بوابة الاشتراك
  let b = calls.length;
  await handleUpdate(env, msg(MEMBER, MEMBER, `/start whisper_${token}`, { chatType: 'private' }));
  const dm1 = texts(calls.slice(b), MEMBER).join(' | ');
  assert.doesNotMatch(dm1, /اشترك/, 'بوابة الاشتراك وقفت الهمسة');
  assert.match(dm1, /اكتب همستك/, `مطلبش النص: ${dm1}`);
  // ٢) النص في الخاص → كارت في الجروب + «تم ✓» في الخاص
  b = calls.length;
  await handleUpdate(env, msg(MEMBER, MEMBER, 'وحشتني', { chatType: 'private' }));
  const dm2 = texts(calls.slice(b), MEMBER).join(' | ');
  assert.match(dm2, /تم/, `مفيش تأكيد في الخاص: ${dm2}`);
  const group = sent(calls.slice(b), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.ok(group.length >= 1, 'الهمسة مبعتتش للجروب');
  assert.match(String(group[0].body.text || ''), /همسة|🤫/, 'كارت الهمسة مش ظاهر');
});

// 2026-12-29 · محمد: «الهمسات تشتغل عند المرسل والمستلم ويكتب في البوت بدون ما يشترك».
test('المستلم (مش مشترك) يقدر يكتب للبوت في الخاص لو ليه همسة', async () => {
  const { run } = await import('../src/store.js');
  const { env, calls, chat } = await scene({ subscribers: [] });
  await run(
    env,
    'INSERT INTO whispers (id, chat_id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ['w-2', String(chat), MEMBER, 555, 'همسة', new Date().toISOString()],
  );
  const b = calls.length;
  await handleUpdate(env, msg(555, 555, 'شكرا على الهمسة', { chatType: 'private' }));
  const said = texts(calls.slice(b), 555).join(' | ');
  assert.doesNotMatch(said, /اشترك/, 'المستلم اتقفل عليه بسبب الاشتراك');
  const { whisperGateExempt } = await import('../src/features.js');
  assert.equal(await whisperGateExempt(env, 555), true, 'المستلم مش معفي من البوابة');
});

test('اللي ملوش همسة لسه بيتقفل في الخاص', async () => {
  const { env, calls } = await scene({ subscribers: [] });
  const b = calls.length;
  await handleUpdate(env, msg(999, 999, 'عايز ألعب', { chatType: 'private' }));
  assert.match(texts(calls.slice(b), 999).join(' | '), /اشترك|القناة/, 'البوابة بقت مفتوحة للكل');
});

// 2026-12-29 · محمد: أزرار الهمسة في الخاص (زي «رؤية الهمسة») لازم تشتغل للمستلم
// حتى لو مش مشترك — البوابة كانت بتقفله على الأزرار كمان.
test('زر همسة في الخاص بيفتح للمستلم المش مشترك', async () => {
  const { run } = await import('../src/store.js');
  const { env, calls, chat } = await scene({ subscribers: [] });
  await run(
    env,
    'INSERT INTO whispers (id, chat_id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ['w-3', String(chat), MEMBER, 666, 'همسة', new Date().toISOString()],
  );
  const b = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    callback_query: {
      id: 'cb-w3',
      from: { id: 666, first_name: 'مستلم' },
      data: 'wa:view:w-3',
      message: { message_id: 12, chat: { id: 666, type: 'private' } },
    },
  });
  const toasts = sent(calls.slice(b), 'answerCallbackQuery').map((c) => String(c.body.text || '')).join(' | ');
  assert.doesNotMatch(toasts, /اشترك/, 'البوابة قفلت زر الهمسة على المستلم');
});
