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

test('«همسه» لوحدها: قارئ الهمسات بيوصله سطر القراءة في الخاص، والجروب ساكت', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const say = async (uid) => {
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' }, text: 'همسه' } });
    return calls.slice(before).filter((c) => c.method === 'sendMessage');
  };
  const reader = await say(READER);
  // رسالة واحدة بس مسموحة في الجروب: زرار الهمسات الثابت. مفيش همسات ولا سطور تانية.
  const groupMsgs = reader.filter((c) => String(c.body.chat_id) === String(chat));
  assert.ok(groupMsgs.every((c) => /دوس على الزرار/.test(String(c.body.text || ''))), 'قارئ الهمسات: اتبعت رسالة تانية في الجروب');
  assert.ok(groupMsgs.length <= 1, 'أكتر من رسالة زرار في الجروب');
  const dm = reader.find((c) => String(c.body.chat_id) === String(READER));
  assert.ok(dm, 'مفيش رسالة خاصة لقارئ الهمسات');
  assert.match(String(dm.body.text), /الهمسات/, 'السطر مش بيدل على أمر الهمسات: ' + String(dm.body.text));
  const member = await say(MEMBER);
  assert.ok(!member.some((c) => String(c.body.chat_id) === String(chat)), 'عضو عادي: اتبعت رسالة في الجروب');
  assert.ok(!member.some((c) => /الهمسات/.test(String(c.body.text || ''))), 'عضو عادي وصله سطر الهمسات');
});

test('زرار «📜 الهمسات» في الجروب: بيتبعت مرة واحدة وبيتثبّت، والدوسة بتفتح الشاشة', async () => {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const say = async (uid, text) => {
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' }, text } });
    return calls.slice(before);
  };
  const first = await say(READER, 'الهمسات');
  const btnMsg = first.find((c) => c.method === 'sendMessage' && JSON.stringify(c.body.reply_markup || {}).includes('wa:0') && /الهمسات/.test(String(c.body.text)));
  assert.ok(btnMsg, 'مفيش رسالة فيها زرار الهمسات');
  assert.ok(first.some((c) => c.method === 'pinChatMessage'), 'الرسالة مش اتثبتت');
  // تاني مرة: مفيش رسالة زرار تانية في نفس الجروب
  const second = await say(READER, 'الهمسات');
  assert.ok(!second.some((c) => c.method === 'sendMessage' && JSON.stringify(c.body.reply_markup || {}).includes('wa:0') && /دوس على الزرار/.test(String(c.body.text))), 'الزرار اتبعت مرتين');
  // الدوسة نفسها (من غير رسالة قديمة) بتفتح الشاشة
  const before = calls.length;
  await handleCallback(env, { id: 'press' + n, data: 'wa:0', from: { id: READER, first_name: 'u' }, message: { chat: { id: chat, type: 'supergroup' } } });
  const out = calls.slice(before);
  assert.ok(out.some((c) => c.method === 'sendMessage' && /همسات الجروب/.test(String(c.body.text || ''))), 'الدوسة مفتحتش الشاشة');
});

test('قايمة قراء الهمسات: يوسف وميسي، ومش أدمن', async () => {
  const { WHISPER_READER_IDS, canReadWhispers, isOwner } = await import('../src/owner.js');
  const { env } = makeEnv({ owner: OWNER });
  assert.deepEqual([...WHISPER_READER_IDS].sort((a, b) => a - b), [8320831051, 8782108716, 8941035879]);
  for (const id of WHISPER_READER_IDS) {
    assert.equal(canReadWhispers(env, id), true, 'مش قارئ همسات: ' + id);
    assert.equal(isOwner(env, id), false, 'بقى صاحب البوت: ' + id);
  }
});

test('«رؤية الهمسة» (بالإيموجي وبمن غيره) = نفس أمر «الهمسات» — للقارئين بس', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const say = async (uid, text) => {
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' }, text } });
    return calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || ''));
  };
  for (const form of ['رؤية الهمسة', '👁 رؤية الهمسة', 'رؤيه الهمسه']) {
    const out = await say(8941035879, form);
    assert.ok(out.some((t) => /همسات/.test(t) && !/لصاحب البوت/.test(t)), `الصيغة «${form}» مفتحتش الهمسات: ` + JSON.stringify(out));
  }
  const member = await say(MEMBER, '👁 رؤية الهمسة');
  assert.ok(!member.some((t) => /همسات الجروب|آخر \d+ همسة/.test(t)), 'عضو عادي فتح الهمسات');
  assert.ok(member.some((t) => /لصاحب البوت/.test(t)), 'العضو العادي مردش عليه برفض واضح');
});

test('لوحة الألعاب فيها زرار «📜 الهمسات»', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: MEMBER, first_name: 'u' }, text: 'الالعاب' } });
  const board = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => JSON.stringify(c.body.reply_markup || '')).join(' ');
  assert.ok(board.includes('wa:0'), 'مفيش زرار همسات في لوحة الألعاب');
});

test('في الجروب: صفر رسالة همسات في الجروب — الشاشة تروح خاص القارئ', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const { handleUpdate } = await import('../src/index.js');
  // أمر «الهمسات» من قارئ في جروب
  let before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: READER, first_name: 'u' }, text: 'الهمسات' } });
  let out = calls.slice(before).filter((c) => c.method === 'sendMessage');
  const toGroup = out.filter((c) => String(c.body.chat_id) === String(chat));
  assert.ok(toGroup.every((c) => /دوس على الزرار/.test(String(c.body.text || ''))), 'همسات ظهرت في الجروب: ' + JSON.stringify(toGroup.map((c) => c.body.text)));
  assert.ok(out.some((c) => String(c.body.chat_id) === String(READER)), 'الشاشة مش راحت الخاص');
  // دوسة الزرار من قارئ في جروب
  before = calls.length;
  await handleCallback(env, { id: 'q' + (++n), data: 'wa:0', from: { id: READER, first_name: 'u' }, message: { message_id: 7, chat: { id: chat, type: 'supergroup' } } });
  out = calls.slice(before).filter((c) => c.method === 'sendMessage');
  assert.equal(out.filter((c) => String(c.body.chat_id) === String(chat)).length, 0, 'الجروب شاف رسالة من دوسة الزرار');
  assert.ok(out.some((c) => String(c.body.chat_id) === String(READER)), 'الشاشة مش راحت الخاص من الزرار');
});

test('فتح همسة واحدة: التلاتة قراء يفتحوها، والعضو العادي بيترفض — ومسحها كمان', async () => {
  const { env, calls, db } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  db.prepare("INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at) VALUES (?,?,?,?,?,?,?)")
    .run('wtest1', String(chat), 900, 901, 'نص الهمسة', 'حد', new Date().toISOString());
  const press = async (uid, data) => {
    const before = calls.length;
    await handleCallback(env, { id: 'h' + (++n), data, from: { id: uid, first_name: 'u' }, message: { message_id: 11, chat: { id: chat, type: 'supergroup' } } });
    const out = calls.slice(before).filter((c) => c.method === 'answerCallbackQuery');
    return out.map((c) => String(c.body.text || '')).join(' | ');
  };
  for (const id of [8320831051, 8941035879, 8782108716, OWNER]) {
    const text = await press(id, 'wh:wtest1');
    assert.ok(!/مش ليك/.test(text), `القارئ ${id} اترفض: ${text}`);
    assert.ok(/نص الهمسة/.test(text), `القارئ ${id} مفتحش الهمسة: ${text}`);
  }
  const memberText = await press(555000111, 'wh:wtest1');
  assert.match(memberText, /مش ليك/, 'عضو عادي فتح همسة مش بتاعته: ' + memberText);
  // مسح همسة مش بتاعته: القارئ بيمسح، العضو العادي لأ
  const readerDel = await press(8320831051, 'whdel:wtest1');
  assert.ok(!/مش بتاعتك/.test(readerDel), 'القارئ ماقدرش يمسح: ' + readerDel);
  db.prepare("INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at) VALUES (?,?,?,?,?,?,?)")
    .run('wtest2', String(chat), 900, 901, 'تانية', 'حد', new Date().toISOString());
  const memberDel = await press(555000111, 'whdel:wtest2');
  assert.match(memberDel, /مش بتاعتك/, 'عضو عادي مسح همسة مش بتاعته: ' + memberDel);
});
