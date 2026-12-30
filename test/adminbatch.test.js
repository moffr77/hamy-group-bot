// دفعة الإدارة: أوامر كتير بأشكال كتابة مختلفة، من أدمن ومن عضو عادي،
// والتحقق من نتيجة كل أمر في الداتابيز واستدعاءات تيليجرام — مش من نص الرسالة بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { handlePrivate } from '../src/features.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { runSalahReminder, setSalahReminder, toggleSalahReminder, isSalahDue, SALAH_GAP_MS } from '../src/salah-reminder.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22, THIRD = 23;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}

const SKIP = ['sendMessage', 'getChatMember', 'getMe', 'getUserProfilePhotos', 'sendPhoto', 'getChat', 'getChatMemberCount'];
const apiCalls = (calls, from) => calls.slice(from).filter((c) => !SKIP.includes(c.method)).map((c) => c.method);
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '');
const captions = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendPhoto').map((c) => c.body.caption || '');
const said = (calls, from) => [...texts(calls, from), ...captions(calls, from)].join('\n');

// ---------- رد السلام ----------

// 2026-12-29 · محمد: مفيش رد في الجروب غير على منشن أو رد على رسالة البوت.
// 2026-12-29 · محمد: «في حاجات ثابتة تتنفذ برضو لو حد قال سلام عليكم أو أي صيغة
// سلام يرد» — رد السلام نص ثابت، فشغال في الجروب حتى من غير منشن.
test('التحية في الجروب بترد — من غير منشن كمان', async () => {
  const { env, chat, calls } = await setup();
  for (const hello of ['السلام عليكم', 'سلام عليكم', 'السَّلامُ عَلَيكُم', 'سلام عليكم ورحمة الله وبركاته']) {
    for (const line of [hello, `${hello} @HamyGroupBot`]) {
      const b = calls.length;
      await handleUpdate(env, msg(chat, MEMBER, line));
      assert.match(said(calls, b), /وعليكم السلام ورحمة الله وبركاته/, `«${line}» مردش`);
    }
  }
});

// 2026-12-29 · محمد: «صلاه عل النبي برضو» — نص ثابت في الجروبات.
test('الصلاة على النبي: رد ثابت على الصيغ المعروفة', async () => {
  const { env, chat, calls } = await setup();
  for (const line of ['صلي على النبي', 'صلى الله على محمد', 'اللهم صل على محمد', 'صلاة على النبي', 'صلوا على النبي']) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, MEMBER, line));
    assert.match(said(calls, b), /اللهم صلِّ وسلِّم على نبينا محمد/, `«${line}» مردش`);
  }
  // كلام عادي فيه «صل» مش صلاة على النبي — مفيش رد
  const b2 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'هو صلى امتى النهاردة؟'));
  assert.doesNotMatch(said(calls, b2), /وسلِّم على نبينا محمد/);
});

test('2026-12-31 · التحية في الخاص بتروح للموديل — مفيش رد جاهز', async () => {
  const { env, calls } = await setup();
  const b = calls.length;
  await handlePrivate(env, { chat: { id: MEMBER, type: 'private' }, from: { id: MEMBER, first_name: 'u' }, text: 'السلام عليكم' });
  assert.doesNotMatch(said(calls, b), /وعليكم السلام/, 'لسه فيه رد جاهز للتحية');
});

test('كلام عادي مش تحية مش بياخد رد السلام', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'السلام عليكم ورحمة الله @HamyGroupBot'));
  assert.match(said(calls, b), /وعليكم السلام/, 'التحية لازم تترد');
  const b2 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'عليكم السلام'));
  assert.doesNotMatch(said(calls, b2), /وعليكم السلام/, '«عليكم السلام» مش تحية تتبادل');
});

test('2026-12-31 · مفيش رد سلام جاهز في الخاص (بيروح للموديل)', async () => {
  for (const hello of ['السلام عليكم', 'السلام عليكم؟', 'السلام عليكم!']) {
    const { env, calls } = makeEnv({ owner: OWNER });
    const U = { id: OWNER, first_name: 'محمد' };
    await handlePrivate(env, { chat: { id: OWNER, type: 'private' }, from: U, text: hello });
    assert.doesNotMatch(said(calls, 0), /وعليكم السلام ورحمة الله وبركاته/, `«${hello}» في الخاص`);
  }
});

// ---------- تذكير الصلاة على النبي ----------

test('تذكير الصلاة: مقفول افتراضيًا — مفيش أي رسالة لحد ما الأدمن يشغّله', async () => {
  const { env, chat, calls } = await setup();
  const now = Date.now();
  assert.equal(await runSalahReminder(env, now), 0, 'مفيش إرسال في جروب لسه مشغّلش');
  assert.equal(said(calls, 0), '', 'ولا رسالة واحدة');
  await setSalahReminder(env, chat, true);
  const first = await runSalahReminder(env, now);
  assert.equal(first, 0, 'أول مرة مش بيبعت — بيبدأ العدّ من دلوقتي');
  assert.ok((await getSettings(env, chat)).salahReminder?.lastAt, 'العدّ اتظبط');
  const early = await runSalahReminder(env, now + 60 * 60 * 1000);
  assert.equal(early, 0, 'مش بيتبعت قبل ١٧ ساعة');
  const later = await runSalahReminder(env, now + SALAH_GAP_MS + 2 * 60 * 60 * 1000);
  assert.ok(later >= 1, 'بيتبعت بعد ١٧ ساعة');
  assert.match(said(calls, 0), /اللهم صلّ/, 'نص التذكير فيه الصلاة على النبي');
});

test('قفل تذكير الصلاة: أدمن بس، وبيمنع الإرسال فعلًا', async () => {
  const { env, chat, calls } = await setup();
  // عضو عادي: مفيش تغيير
  let b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'قفل تذكير الصلاة'));
  assert.match(said(calls, b), /أدمن|ادمن|مشرف/, 'العضو العادي بيترفض');
  assert.notEqual((await getSettings(env, chat)).salahReminder?.enabled, false, 'إعدادات العضو العادي متغيّرتش');

  // أدمن: بيقفل
  b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'قفل تذكير الصلاة'));
  assert.equal((await getSettings(env, chat)).salahReminder?.enabled, false);
  assert.match(said(calls, b), /قفلت/);
  await runSalahReminder(env, Date.now());
  assert.doesNotMatch(said(calls, b), /اللهم صلّ/, 'مفيش تذكير بعد القفل');

  // وتشغيله تاني
  b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'شغل تذكير الصلاة'));
  assert.notEqual((await getSettings(env, chat)).salahReminder?.enabled, false);
  assert.equal(await toggleSalahReminder(env, chat), false, 'الأمر بيقلب الحالة');
});

test('isSalahDue: مقفول افتراضيًا وبيحترم الوقت لما يتشغّل', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(isSalahDue({}, now), false, 'مفيش تشغيل = مفيش تذكير');
  assert.equal(isSalahDue({ salahReminder: { enabled: false } }, now), false);
  assert.equal(isSalahDue({ salahReminder: { enabled: true } }, now), true, 'متشغّل ولسه مبعتش');
  assert.equal(isSalahDue({ salahReminder: { enabled: true, lastAt: new Date(now - 3600e3).toISOString() } }, now), false);
  assert.equal(isSalahDue({ salahReminder: { enabled: true, lastAt: new Date(now - SALAH_GAP_MS - 3600e3).toISOString() } }, now), true);
});

// ---------- تحديد العضو: رد · منشن · @يوزر · آيدي ----------

test('الأمر بيشتغل على العضو بـ@اليوزر', async () => {
  const { env, chat, calls, db } = await setup();
  db.prepare('INSERT INTO members (chat_id, user_id, first_name, username, last_seen) VALUES (?, ?, ?, ?, ?)')
    .run(chat, THIRD, 'تالت', 'Ahmed_Test', 1);
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'كتم @Ahmed_Test'));
  assert.deepEqual(apiCalls(calls, b), ['restrictChatMember']);
  assert.equal(db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, THIRD)?.mode, 'delete');
  assert.match(said(calls, b), /كتم/, 'رد فيه اسم العملية');
});

test('الأمر بيشتغل على العضو بالآيدي الرقمي', async () => {
  const { env, chat, calls, db } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'حظر 5551234'));
  assert.deepEqual(apiCalls(calls, b), ['banChatMember']);
  const logged = db.prepare('SELECT action FROM admin_log WHERE chat_id = ? AND target = ?').get(chat, 5551234);
  assert.equal(logged?.action, 'ban', 'الحظر متسجل في سجل الإدارة');
});

test('الأمر بيشتغل بمنشن داخلي (text_mention)', async () => {
  const { env, chat, calls, db } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'طرد ده', {
    entities: [{ type: 'text_mention', offset: 5, length: 3, user: { id: 777888, first_name: 'حد' } }],
  }));
  assert.deepEqual(apiCalls(calls, b), ['banChatMember', 'unbanChatMember']);
});

test('من غير هدف: سكوت تام — مفيش تنفيذ ومفيش أي رسالة', async () => {
  const { env, chat, calls } = await setup();
  // 2026-12-29 · محمد: «رفع مشرف» لصاحب البوت بس — فالسكوت بيتقاس عليه من المالك،
  // والأدمن بياخد سطر «لصاحب البوت بس» (ده متغطي في تست تاني).
  for (const [cmd, who] of [['كتم', ADMIN], ['طرد', ADMIN], ['حظر', ADMIN], ['رفع مشرف', OWNER], ['ثبت', ADMIN], ['انذار', ADMIN]]) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, who, cmd));
    assert.deepEqual(apiCalls(calls, b), [], `«${cmd}» من غير هدف مينفّذش`);
    assert.equal(said(calls, b).trim(), '', `«${cmd}» من غير هدف لازم يسكت تمامًا`);
  }
});

// ---------- كل الأوامر الإدارية: أدمن ينفّذ، عضو عادي يترفض ----------

const CASES = [
  ['كتم', MEMBER, ['restrictChatMember']],
  ['إلغاء كتم', MEMBER, ['restrictChatMember']],
  ['فك الكتم', MEMBER, ['restrictChatMember']],
  ['طرد', MEMBER, ['banChatMember', 'unbanChatMember']],
  ['حظر', MEMBER, ['banChatMember']],
  ['إلغاء حظر', MEMBER, ['unbanChatMember']],
  ['فك الحظر', MEMBER, ['unbanChatMember']],
  ['رفع ادمن', MEMBER, ['promoteChatMember'], OWNER],
  ['رفع مشرف', MEMBER, ['promoteChatMember'], OWNER],
  ['ترقية مشرف', MEMBER, ['promoteChatMember'], OWNER],
  ['تنزيل مشرف', OTHER, ['promoteChatMember'], OWNER],
  ['شيل الادمن', OTHER, ['promoteChatMember'], OWNER],
  ['كتم؟', MEMBER, ['restrictChatMember']],
  ['كِتَم', MEMBER, ['restrictChatMember']],
];

test('الأدمن بينفّذ كل أمر إداري بكل صيغة كتابة', async () => {
  for (const [text, target, expected, actor] of CASES) {
    const { env, chat, calls } = await setup();
    const b = calls.length;
    await handleUpdate(env, reply(chat, actor || ADMIN, text, target));
    assert.deepEqual(apiCalls(calls, b), expected, `«${text}» المفروض ${expected.join('+')}`);
  }
});

test('العضو العادي: كل أمر إداري بيترفض ومفيش أي تنفيذ', async () => {
  for (const [text, target] of CASES) {
    const { env, chat, calls } = await setup();
    const b = calls.length;
    await handleUpdate(env, reply(chat, MEMBER, text, OTHER));
    assert.deepEqual(apiCalls(calls, b), [], `«${text}» من عضو عادي مينفعش ينفّذ`);
    assert.ok(said(calls, b).trim().length > 0, `«${text}» لازم يرد برسالة رفض`);
  }
});

test('قفل وفتح الجروب: رسالتين مختلفتين والحالة بتتغير', async () => {
  const { env, chat, calls } = await setup();
  for (const lockWord of ['قفل الجروب', 'اقفل الجروب', 'قفل الدردشة']) {
    let b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, lockWord));
    assert.equal((await getSettings(env, chat)).locked, true, `«${lockWord}» يقفل`);
    assert.match(said(calls, b), /مقفول/);
    assert.ok(!apiCalls(calls, b).includes('setChatPermissions'), 'القفل بالمسح مش بالتقييد');
    b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, lockWord === 'الجروب اتقفل' ? 'الجروب اتفتح' : lockWord.replace('اقفل', 'افتح').replace('قفل', 'فتح')));
    assert.equal((await getSettings(env, chat)).locked, false, 'وبيفتح تاني');
    assert.match(said(calls, b), /اتفتحت|مفتوح/);
  }
});

test('قفل نوع معيّن (روابط/صور/ملصقات) بيتسجل لوحده', async () => {
  const { env, chat, calls } = await setup();
  const pairs = [['قفل الروابط', 'links', true], ['فتح الروابط', 'links', false], ['قفل الصور', 'media', true], ['قفل الملصقات', 'stickers', true], ['فتح الملصقات', 'stickers', false]];
  for (const [text, key, value] of pairs) {
    await handleUpdate(env, msg(chat, ADMIN, text));
    assert.equal((await getSettings(env, chat)).locks?.[key], value, `«${text}»`);
  }
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'قفل الروابط'));
  assert.match(said(calls, b), /أدمن|ادمن|مشرف/, 'العضو العادي مش بيلف على الأقفال');
});

// ---------- البوت نفسه لازم يكون أدمن ----------

test('لو البوت مش أدمن: بيقول كده ومش بيحاول ينفّذ', async () => {
  const { env, chat, calls } = await setup();
  globalThis.__botStatus = 'member';
  try {
    const b = calls.length;
    await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
    assert.deepEqual(apiCalls(calls, b), [], 'مفيش تنفيذ والبوت مش أدمن');
    assert.match(said(calls, b), /مشرف/, 'بيشرح إنه لازم يكون مشرف');
    const b2 = calls.length;
    await handleUpdate(env, msg(chat, ADMIN, 'قفل الجروب'));
    assert.ok(!apiCalls(calls, b2).includes('setChatPermissions'), 'ومش بيقفل الجروب كمان');
  } finally {
    globalThis.__botStatus = undefined;
  }
});

test('الأدمن يفتح الكتم على عضو مكتوم فعلًا', async () => {
  const { env, chat, calls, db } = await setup();
  await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
  assert.ok(db.prepare('SELECT 1 FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER));
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'الغاء كتم', MEMBER));
  assert.deepEqual(apiCalls(calls, b), ['restrictChatMember']);
  assert.ok(!db.prepare('SELECT 1 FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER), 'الكتم اتشال من الداتابيز');
});

// ---------- الكرون: التذكير متوصل فعلًا في المهمة المجدولة ----------

test('الكرون بينادي تذكير الصلاة على النبي', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env, chat, calls } = await setup();
  const waited = [];
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-21T12:01:00Z'), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited.push(p),
  });
  await Promise.allSettled(waited);
  assert.equal((await getSettings(env, chat)).salahReminder?.lastAt, undefined, 'الكرون مش بيبعت في جروب مشغّلش');
  await setSalahReminder(env, chat, true);
  const waited2 = [];
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-21T12:01:00Z'), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited2.push(p),
  });
  await Promise.allSettled(waited2);
  assert.ok((await getSettings(env, chat)).salahReminder?.lastAt, 'لما يتشغّل، الكرون بيبدأ العدّ');
});


// 2026-12-29 · محمد: رفع المشرفين وتنزيلهم لصاحب البوت بس.
test('رفع/تنزيل المشرفين: الأدمن مرفوض، والمالك مسموح', async () => {
  const { env, chat, calls } = await setup();
  let b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'رفع مشرف', MEMBER));
  assert.deepEqual(apiCalls(calls, b), [], 'الأدمن رقّى مشرف');
  assert.match(said(calls, b), /لصاحب البوت/);
  b = calls.length;
  await handleUpdate(env, reply(chat, OWNER, 'رفع مشرف', MEMBER));
  assert.deepEqual(apiCalls(calls, b), ['promoteChatMember'], 'المالك مش قادر يرقّي');
});

// 2026-12-29 · محمد: «مسح انذاراته» بيصفّر التحذيرات وبيقول اللي حصل.
test('مسح انذاراته: بيصفّر التحذيرات ويكتب سطر تأكيد', async () => {
  const { env, chat, calls, db } = await setup();
  db.prepare('INSERT OR REPLACE INTO members (chat_id, user_id, first_name, warnings) VALUES (?, ?, ?, ?)').run(String(chat), MEMBER, 'عضو', 2);
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'مسح انذاراته', MEMBER));
  const row = db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(String(chat), MEMBER);
  assert.equal(Number(row.warnings), 0, 'الإنذارات ماتصفّرش');
  assert.match(said(calls, b), /مسحت إنذارات/);
  assert.match(said(calls, b), /كانت/);
});

// 2026-12-29 · محمد: «رفع مشرف» ٤ صلاحيات بس — مش صلاحيات كاملة.
// التست ده بيقفل الباب: أي حد يزوّد صلاحية في PROMOTE_RIGHTS لازم يفشل هنا الأول.
test('رفع مشرف: الصلاحيات المبعوتة لتيليجرام هي ال٤ بس', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, OWNER, 'رفع مشرف', MEMBER));
  const call = calls.slice(b).find((c) => c.method === 'promoteChatMember');
  assert.ok(call, 'لازم يتبعت promoteChatMember');
  const rights = Object.fromEntries(Object.entries(call.body).filter(([k]) => k.startsWith('can_')));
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
});
