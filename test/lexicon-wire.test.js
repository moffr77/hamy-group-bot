// معجم محمد متوصّل بالمسار الحقيقي: الهزار بس لما حد ينادي البوت، التعاطف
// بيغلب الهزار، والسكوت لسه موجود لما محدش ينادي. وكتم @يوزر بيوصّل لتيليجرام
// لما اليوزرنيم مش في الكاش.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { SYMPATHY, NEVER_SAY } from '../src/egyptian-lexicon.js';
import { setAiGroups } from '../src/ai-switch.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text, extra = {}) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
    ...extra,
  },
});

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  // 2026-12-29 · كلام البوت في الجروبات مقفول افتراضيًا؛ التستات دي بتقيس المحرّك.
  await setAiGroups(box.env, true);
  return { ...box, chat };
}

// بيردّ على أي نداء تيليجرام مش موجود في الهارنس بقيمة بنحددها
function stubTelegram(calls, table) {
  const base = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const method = String(url).split('/').pop();
    if (Object.prototype.hasOwnProperty.call(table, method)) {
      const body = init.body ? JSON.parse(init.body) : {};
      calls.push({ method, body });
      return { ok: true, json: async () => ({ ok: true, result: table[method](body) }) };
    }
    return base(url, init);
  };
  return () => {
    globalThis.fetch = base;
  };
}

test('رسالة موجّهة للبوت عن موقف حزين → تعاطف، مش هزار', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, 501, 'يا بوت بابا مات'));
  const out = sent(calls.slice(b), 'sendMessage').map(textOf);
  assert.equal(out.length, 1, 'رد واحد بس');
  assert.ok(SYMPATHY.includes(out[0]), `الرد لازم يبقى من قايمة التعاطف، جه: ${out[0]}`);
  for (const bad of NEVER_SAY) assert.ok(!out[0].includes(bad), 'مفيش كلمة ممنوعة');
});

test('نداء عادي مش في النكت ولا الألغاز → معجم محمد بيرد بدل السكوت', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, 502, 'يا بوت ازيك'));
  const out = sent(calls.slice(b), 'sendMessage').map(textOf);
  assert.equal(out.length, 1, 'رد واحد');
  assert.ok(out[0].trim().length > 0, 'الرد مش فاضي');
});

test('كلام عام من غير نداء → سكوت تام زي ما هو', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  for (const text of ['الجو حلو النهاردة', 'انا جعان اوي', 'هههههه', 'تمام']) {
    await handleUpdate(env, msg(chat, 503, text));
  }
  assert.deepEqual(sent(calls.slice(b), 'sendMessage'), [], 'مفيش أي رد على الكلام العام');
});

test('كتم @يوزر مش في الكاش → البوت بيسأل تيليجرام ويكتم الآيدي الصح', async () => {
  const { env, chat, calls, db } = await setup();
  const restore = stubTelegram(calls, {
    getChatAdministrators: () => [
      { status: 'administrator', user: { id: 5550009, first_name: 'مشرف', username: 'mod_user' } },
    ],
  });
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, 'كتم @mod_user'));
    const restricted = sent(calls.slice(b), 'restrictChatMember').map((c) => c.body.user_id);
    assert.deepEqual(restricted, [5550009], 'اتكتم الآيدي اللي تيليجرام قال عليه');
    const mute = db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, 5550009);
    assert.ok(mute, 'الكتم متسجل');
  } finally {
    restore();
  }
});

test('كتم @يوزر تيليجرام نفسه مش عارفه → سكوت، مفيش كتم بالغلط', async () => {
  const { env, chat, calls } = await setup();
  const restore = stubTelegram(calls, {
    getChatAdministrators: () => [],
    getChat: () => ({ id: '-100999', type: 'supergroup', title: 'جروب' }),
  });
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, 'كتم @ghost_user_xyz'));
    assert.deepEqual(sent(calls.slice(b), 'restrictChatMember'), [], 'مفيش تقييد');
    const inGroup = sent(calls.slice(b), 'sendMessage').filter((c) => String(c.body.chat_id) === String(chat));
    assert.deepEqual(inGroup, [], 'الجروب مش بيشوف حاجة');
  } finally {
    restore();
  }
});

test('getChat بيرجّع عضو بآيدي موجب → الكتم بيوصله', async () => {
  const { env, chat, calls } = await setup();
  const restore = stubTelegram(calls, {
    getChatAdministrators: () => [],
    getChat: () => ({ id: 7125429383, first_name: 'عضو', username: 'plain_member' }),
  });
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, 'كتم @plain_member'));
    assert.deepEqual(sent(calls.slice(b), 'restrictChatMember').map((c) => c.body.user_id), [7125429383]);
  } finally {
    restore();
  }
});

test('شتيمة للبوت → رد مش مدح، والكلام الحقيقي بيسيب مكانه للذكاء الصناعي', async () => {
  const { moodOf, replyTo } = await import('../src/egyptian-lexicon.js');
  assert.equal(moodOf('انت غبي'), 'mock', 'الشتيمة تتقري هزار مش مدح');
  assert.equal(moodOf('إيه الحلاوة دي'), 'mock', 'كلمة من معجم محمد بتحدد الفئة');
  assert.equal(moodOf('راحت عليه'), 'fail');
  assert.equal(replyTo('هو انت ازاي شغال'), null, 'سؤال جد مفيش له رد جاهز');
});

test('يوزرنيم مش موجود في أي مصدر → رسالة توضيح في الخاص، ومفيش كتم', async () => {
  const { env, chat, calls } = await setup();
  const restore = stubTelegram(calls, {
    getChatAdministrators: () => [],
    getChat: () => ({ id: '-100999', type: 'supergroup', title: 'جروب' }),
  });
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, 'كتم @MADMAD_MIDO'));
    assert.deepEqual(sent(calls.slice(b), 'restrictChatMember'), [], 'مفيش تقييد');
    const dms = sent(calls.slice(b), 'sendMessage').filter((c) => String(c.body.chat_id) === String(OWNER));
    assert.equal(dms.length, 1, 'رسالة توضيح واحدة في الخاص');
    assert.match(textOf(dms[0]), /MADMAD_MIDO/);
    const inGroup = sent(calls.slice(b), 'sendMessage').filter((c) => String(c.body.chat_id) === String(chat));
    assert.deepEqual(inGroup, [], 'الجروب مش بيشوف حاجة');
  } finally {
    restore();
  }
});

test('عضو كتب رسالة → كتم @يوزره وبعدها الغاء الكتم بيشتغلوا', async () => {
  const { env, chat, calls } = await setup();
  const MEMBER_ID = 8222029829;
  await handleUpdate(env, { update_id: 1, message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: MEMBER_ID, first_name: 'ميدو', username: 'MADMAD_MIDO' }, text: 'السلام عليكم' } });
  let b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'كتم @MADMAD_MIDO'));
  assert.deepEqual(sent(calls.slice(b), 'restrictChatMember').map((c) => c.body.user_id), [MEMBER_ID], 'اتكتم من الخريطة');
  b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'الغاء كتم @MADMAD_MIDO'));
  const restricted = sent(calls.slice(b), 'restrictChatMember');
  assert.ok(restricted.length >= 1, 'نداء فك الكتم اتبعت');
  assert.equal(restricted[0].body.user_id, MEMBER_ID);
});

test('كل أمر إداري بيقبل @يوزرنيم من السجل الدائم (مش من كاش الجروب)', async () => {
  const { env, chat, calls } = await setup();
  const ID = 7125429383;
  const { rememberUser } = await import('../src/store.js');
  // عضو اتكتم قبل كده في جروب تاني، فالبوت عارفه في السجل بس مش في members هنا
  await rememberUser(env, { id: ID, username: 'MADMAD_MIDO', first_name: 'ميدو' }, 'cmd:mute');
  const SKIP = ['sendMessage', 'sendPhoto', 'getChatMember', 'getMe', 'getUserProfilePhotos', 'getChatAdministrators', 'getChat'];
  const rows = [];
  for (const cmd of ['كتم @MADMAD_MIDO', 'الغاء كتم @MADMAD_MIDO', 'طرد @MADMAD_MIDO', 'حظر @MADMAD_MIDO', 'الغاء حظر @MADMAD_MIDO']) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, cmd));
    const api = calls.slice(b).filter((c) => !SKIP.includes(c.method)).map((c) => `${c.method}:${c.body.user_id ?? ''}`);
    rows.push([cmd, api.join(',')]);
  }
  for (const [cmd, api] of rows) assert.ok(api.length > 0, `«${cmd}» مردّش بأي نداء: ${api}`);
  // التحذير/الإنذار مالهمش نداء تيليجرام — لازم يطلع في رسالة فيها رقم التحذير
  for (const cmd of ['انذار @MADMAD_MIDO', 'تحذير @MADMAD_MIDO']) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, cmd));
    const out = calls.slice(b)
      .filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto')
      .map((c) => c.body.text || c.body.caption || '')
      .join(' ');
    assert.match(out, /تحذير|انذار|إنذار/, `«${cmd}» مطلعش تحذير: ${out.slice(0, 80)}`);
  }
});

test('لو الخاص فشل (البوت مش قادر يبعت للأدمن) → التوضيح بيروح للجروب', async () => {
  const { env, chat, calls } = await setup();
  const restore = stubTelegram(calls, {
    getChatAdministrators: () => [],
    getChat: () => ({ id: '-100999', type: 'supergroup', title: 'جروب' }),
  });
  // الخاص بس هو اللي بيفشل (زي تيليجرام لما العضو مفتحش محادثة مع البوت)
  const base = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/sendMessage') && init.body) {
      const body = JSON.parse(init.body);
      if (Number(body.chat_id) > 0) {
        calls.push({ method: 'sendMessage', body });
        return { ok: true, json: async () => ({ ok: false, error_code: 403, description: 'bot can\'t initiate conversation with a user' }) };
      }
    }
    return base(url, init);
  };
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, 'رفع مشرف @Yousefazb'));
    const inGroup = sent(calls.slice(b), 'sendMessage').filter((c) => String(c.body.chat_id) === String(chat));
    assert.equal(inGroup.length, 1, 'رسالة توضيح في الجروب لما الخاص يفشل');
    assert.match(textOf(inGroup[0]), /Yousefazb/);
  } finally {
    globalThis.fetch = base;
    restore();
  }
});

test('«رفع مشرف» بالآيدي بيشتغل (المسار موصول فعلاً)', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, OWNER, 'رفع مشرف 7125429383'));
  const promoted = sent(calls.slice(b), 'promoteChatMember').map((c) => c.body.user_id);
  assert.deepEqual(promoted, [7125429383], 'نداء الرفع اتبعت بالآيدي');
});

test('كل أمر إداري + كلمة وصف: ينفّذ أو يوضّح — مش يسكت', async () => {
  const { env, chat, calls } = await setup();
  const { rememberUser } = await import('../src/store.js');
  await rememberUser(env, { id: 7125429383, username: 'ali_vx', first_name: 'علي' }, 'cmd:mute');
  // 2026-12-31 · قرار محمد: الأمر = الأمر نفسه + هدف واحد بس. كلمة وصف زيادة = مش أمر.
  const CASES = [
    ['كتم @ali_vx', 'restrictChatMember'],
    ['طرد 7125429383', 'banChatMember'],
    ['حظر @ali_vx', 'banChatMember'],
    ['رفع مشرف @ali_vx', 'promoteChatMember'],
    ['كتم مشرف @ali_vx', null],
    ['طرد عضو 7125429383', null],
    ['حظر مستخدم @ali_vx', null],
    ['تحذير مخالف @ali_vx', null],
    ['ثبت رسالة', null],
    ['تنزيل مشرف @ali_vx', 'promoteChatMember'], // «تنزيل مشرف» صيغة كاملة للأمر، مش كلمة زيادة
    ['كتم كلام كتير هنا', null],
  ];
  for (const [cmd, expectMethod] of CASES) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, cmd));
    const after = calls.slice(b);
    const api = after.filter((c) => !['sendMessage', 'sendPhoto', 'getChatMember', 'getMe', 'getUserProfilePhotos', 'getChatAdministrators', 'getChat'].includes(c.method));
    const said = after.filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto').map((c) => c.body.text || c.body.caption || '').join(' ');
    if (!expectMethod) assert.equal(api.length, 0, `«${cmd}» نفّذ حاجة وهو مش أمر: ${api.map((c) => c.method)}`);
    assert.ok(api.length > 0 || said.length > 0, `«${cmd}» سكت تمامًا`);
    if (expectMethod) assert.ok(api.some((c) => c.method === expectMethod), `«${cmd}» منفّذش ${expectMethod}: ${api.map((c) => c.method)}`);
  }
});

// 2026-12-29 · محمد: «تمام» ردًا على البوت لازم رد فيه محتوى — السياق من رسالة البوت
// اللي العضو رد عليها، حتى لو العضو لسه جديد ومفيش تاريخ ليه.
test('«تمام» ردًا على البوت بيرد بمحتوى من سياق رسالة البوت', async () => {
  const { env, calls, chat } = await setup();
  const before = calls.length;
  await handleUpdate(env, msg(chat, 77, 'تمام', {
    reply_to_message: {
      message_id: 500, from: { id: 1, first_name: 'Cyborg', is_bot: true },
      text: 'كلمه اليوم: تفاحة — خمّن الكلمة', chat: { id: chat, type: 'supergroup' },
    },
  }));
  const out = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.ok(out.length >= 1, 'مفيش رد خالص على «تمام»');
  const reply = String(out.at(-1).body.text || '').trim();
  assert.ok(reply.length > 0, 'رد فاضي');
  assert.notEqual(reply, 'تمام', 'ردّ بنفس الكلمة');
  assert.match(reply, /تفاحة|كلمه اليوم/, 'الرد مش مبني على سياق رسالة البوت');
});
