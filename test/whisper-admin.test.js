// 2026-12-29 · شاشة الهمسات لصاحب البوت بس: الزرار مبيظهرش لغيره، والـcallback بيترفض.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleCallback, panelKeyboard } from '../src/features.js';

const OWNER = 8368500979, ADMIN = 2, MEMBER = 21;
let n = 0;

test('الزرار بيظهر لصاحب البوت بس', () => {
  assert.match(JSON.stringify(panelKeyboard({}, { owner: true })), /wa:0/);
  assert.doesNotMatch(JSON.stringify(panelKeyboard({}, { owner: false })), /wa:0/);
});

test('صاحب البوت يفتح الشاشة، والأدمن التاني والعضو بيترفضوا', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const press = async (uid) => {
    const before = calls.length;
    await handleCallback(env, { id: 'x' + (++n), data: 'wa:0', from: { id: uid, first_name: 'u' }, message: { message_id: 5, chat: { id: chat, type: 'supergroup' } } });
    return calls.slice(before);
  };
  const isScreen = (c) => ['sendMessage', 'editMessageText'].includes(c.method) && /همسات الجروب/.test(String(c.body.text || ''));
  const ownerOut = await press(OWNER);
  assert.ok(ownerOut.some(isScreen), 'صاحب البوت مفتحش الشاشة');
  for (const uid of [ADMIN, MEMBER]) {
    const out = await press(uid);
    assert.ok(!out.some(isScreen), `العضو ${uid} شاف الشاشة`);
    assert.ok(out.some((c) => c.method === 'answerCallbackQuery'), 'مفيش رد رفض');
  }
});

// 2026-12-30 · محمد: صلاحية قراءة الهمسات لوحدها لآيدي معيّن (whisper_reader) —
// بيقرا الهمسات بس، ومش أدمن ومش بيقدر يطرد أو يقفل.
const READER = 8320831051;

test('قارئ الهمسات بيفتح الشاشة، ولسه مش أدمن', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const press = async (uid) => {
    const before = calls.length;
    await handleCallback(env, { id: 'y' + (++n), data: 'wa:0', from: { id: uid, first_name: 'u' }, message: { message_id: 5, chat: { id: chat, type: 'supergroup' } } });
    return calls.slice(before);
  };
  const isScreen = (c) => ['sendMessage', 'editMessageText'].includes(c.method) && /همسات الجروب/.test(String(c.body.text || ''));
  const readerOut = await press(READER);
  assert.ok(readerOut.some(isScreen), 'قارئ الهمسات مفتحش الشاشة');
  // بره الشاشة: «مسح المقروء» مسموح (جزء من قراءة الهمسات)، لكن مش صلاحيات أدمن.
  const { roleOf } = await import('../src/features.js');
  const role = await roleOf(env, chat, READER);
  assert.ok(!['creator', 'administrator', 'admin', 'owner'].includes(String(role)), 'قارئ الهمسات بقى أدمن: ' + role);
});

test('قارئ الهمسات يقرا «الهمسات» في الجروب، والعضو العادي لأ', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const say = async (uid, text) => {
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' }, text } });
    return calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || ''));
  };
  const reader = await say(READER, 'الهمسات');
  assert.ok(reader.some((t) => /همسات/.test(t) && !/لصاحب البوت/.test(t)), 'قارئ الهمسات ملقاش الهمسات: ' + JSON.stringify(reader));
  const member = await say(MEMBER, 'الهمسات');
  assert.ok(member.some((t) => /لصاحب البوت/.test(t)), 'العضو العادي شاف الهمسات: ' + JSON.stringify(member));
});

test('الصلاحية منفصلة: قارئ الهمسات مش صاحب البوت', async () => {
  const { canReadWhispers, isOwner } = await import('../src/owner.js');
  const { env } = makeEnv({ owner: OWNER });
  assert.equal(canReadWhispers(env, READER), true, 'قارئ الهمسات مش مقبول');
  assert.equal(isOwner(env, READER), false, 'قارئ الهمسات بقى صاحب البوت');
  assert.equal(canReadWhispers(env, MEMBER), false, 'عضو عادي بقى قارئ همسات');
  assert.equal(canReadWhispers(env, OWNER), true, 'صاحب البوت لازم يفضل قارئ');
});

test('قارئ الهمسات: «الاعدادات» بتفتحله شاشة الهمسات مش اللوحة، والعضو العادي بيترفض', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const say = async (uid, text) => {
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' }, text } });
    return calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || ''));
  };
  const reader = await say(READER, 'الاعدادات');
  assert.ok(reader.some((t) => /همسات الجروب/.test(t)), 'قارئ الهمسات ملقاش شاشة الهمسات من «الاعدادات»: ' + JSON.stringify(reader));
  assert.ok(!reader.some((t) => /الترحيب|الهمسة شغالة|إعدادات الجروب/.test(t)), 'قارئ الهمسات شاف لوحة الإعدادات');
  const member = await say(MEMBER, 'الاعدادات');
  assert.ok(!member.some((t) => /همسات الجروب/.test(t)), 'عضو عادي شاف الهمسات');
  assert.ok(member.length > 0, 'العضو العادي مردش عليه خالص');
});

test('زرار اللوحة (c:panel): قارئ الهمسات بيوصله الهمسات، والعضو بيترفض', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const press = async (uid) => {
    const before = calls.length;
    await handleCallback(env, { id: 'z' + (++n), data: 'g:panel', from: { id: uid, first_name: 'u' }, message: { message_id: 5, chat: { id: chat, type: 'supergroup' } } });
    return calls.slice(before);
  };
  const readerOut = await press(READER);
  assert.ok(readerOut.some((c) => c.method === 'sendMessage' && /همسات الجروب/.test(String(c.body.text || ''))), 'قارئ الهمسات ملقاش الشاشة من الزرار');
  const memberOut = await press(MEMBER);
  assert.ok(!memberOut.some((c) => c.method === 'sendMessage' && /همسات الجروب/.test(String(c.body.text || ''))), 'عضو عادي شاف الشاشة من الزرار');
});
