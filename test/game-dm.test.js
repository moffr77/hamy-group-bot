// ألعاب الخاص وأوامرها: الزخرفة لازم تشتغل بعد ما الكارت بيقولها،
// وضغطة الزرار لازم ترد حتى لو الرسالة وصلت isolate تاني (الحالة من D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { arena } from '../src/arena.js';
import { registerGroup } from '../src/store.js';

const USER = 8368500979;
let n = 0;
const priv = (text) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: USER, type: 'private' }, from: { id: USER, first_name: 'محمد' }, text },
});
const press = (data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + (++n),
    from: { id: USER, first_name: 'محمد' },
    message: { message_id: 700 + n, chat: { id: USER, type: 'private' } },
    data,
  },
});

test('«زخرفه محمد» في الخاص بترد بالزخرفة نفسها (مش كارت رئيسي)', async () => {
  const { env, calls } = makeEnv({ owner: USER });
  await handleUpdate(env, priv('زخرفه محمد'));
  const out = calls.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.match(out, /زخرفة «محمد»/, 'لازم يطلع الزخرفة');
  assert.ok(!/الرئيسية/.test(out), 'مش الكارت الرئيسي');
});

test('«صح ولا غلط» في الخاص: اللعبة تبدأ، والزرار يرد حتى بعد ما الذاكرة تتمسح', async () => {
  const { env, calls } = makeEnv({ owner: USER });
  await handleUpdate(env, priv('صح ولا غلط'));
  const start = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.ok(start && /صح ولا غلط/.test(start.body.text || ''), 'اللعبة بدأت');
  const kb = typeof start.body.reply_markup === 'string' ? JSON.parse(start.body.reply_markup) : start.body.reply_markup;
  const data = kb.inline_keyboard.flat().find((b) => String(b.callback_data).startsWith('tf:')).callback_data;
  assert.ok(data);

  // محاكاة isolate تاني: الذاكرة فاضية والحالة في D1 بس.
  arena.clear();
  const before = calls.length;
  await handleUpdate(env, press(data));
  const after = calls.slice(before);
  const answered = after.filter((c) => c.method === 'editMessageText').map((c) => c.body.text || '').join('\n');
  assert.match(answered, /✅|❌/, 'الزرار لازم يرد بنتيجة مش «السؤال ده خلص»');
});

test('«صح ولا غلط»: الرد بيقول حكم صريح + النقط (مش عنوان مبهم)', async () => {
  const { env, calls } = makeEnv({ owner: USER });
  await handleUpdate(env, priv('صح ولا غلط'));
  const start = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = typeof start.body.reply_markup === 'string' ? JSON.parse(start.body.reply_markup) : start.body.reply_markup;
  const tf = kb.inline_keyboard.flat().filter((b) => String(b.callback_data).startsWith('tf:'));
  arena.clear();
  const before = calls.length;
  await handleUpdate(env, press(tf[0].callback_data));
  // النتيجة بقت رسالة جديدة (مش تعديل) — التعديل في جروبات حقيقية كان بيضيع
  const edited = calls.slice(before).filter((c) => c.method === 'sendMessage').at(-1).body.text;
  assert.match(edited, /إجابتك (صح|غلط)/, 'حكم صريح على إجابة العضو');
  assert.match(edited, /الجملة دي <b>(صح|غلط)<\/b>/, 'بيقول الجملة كانت صح ولا غلط');
  assert.match(edited, /نقط|مفيش نقط/, 'وبيقول النقط');
});

test('«سؤال» في الجروب: الضغط بيبعت حكم صريح كرسالة في الشات + النقط', async () => {
  const { env, calls } = makeEnv({ owner: USER, admins: [USER] });
  const CHAT = -5235880963 - (++n);
  await registerGroup(env, CHAT, 'اختبار Cyborg', USER);
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: CHAT, type: 'supergroup', title: 'اختبار Cyborg' }, from: { id: USER, first_name: 'محمد' }, text: 'سؤال' } });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = typeof card.body.reply_markup === 'string' ? JSON.parse(card.body.reply_markup) : card.body.reply_markup;
  // الزرار الصح هو اللي الآيدي بتاعه aq:<i>:<i>
  const btn = kb.inline_keyboard.flat().find((b) => {
    const p = String(b.callback_data).split(':');
    return p[0] === 'aq' && p[1] === p[2];
  });
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 999,
    callback_query: { id: 'cbq', from: { id: USER, first_name: 'محمد' }, message: { message_id: 12, chat: { id: CHAT, type: 'supergroup' }, text: card.body.text }, data: btn.callback_data },
  });
  const texts = calls.slice(before)
    .filter((c) => ['sendMessage', 'editMessageText'].includes(c.method))
    .map((c) => c.body.text || '')
    .join('\n');
  assert.ok(texts, 'لازم تطلع رسالة نتيجة');
  assert.match(texts, /إجابتك (صح|غلط)/, 'حكم صريح');
  assert.match(texts, /الإجابة الصح/, 'بيقول الإجابة الصح');
  assert.match(texts, /5 نقط|مفيش نقط/, 'وبيقول النقط');
});

test('«سؤال»: الإجابة الصح بالنص الكامل + الاسم الأول بس', async () => {
  const { env, calls } = makeEnv({ owner: USER, admins: [USER] });
  const CHAT = -5235880963 - (++n);
  await registerGroup(env, CHAT, 'اختبار Cyborg', USER);
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: CHAT, type: 'supergroup', title: 'اختبار Cyborg' }, from: { id: USER, first_name: 'Mohamed', last_name: 'farag' }, text: 'سؤال' } });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = typeof card.body.reply_markup === 'string' ? JSON.parse(card.body.reply_markup) : card.body.reply_markup;
  // الزرار الصح هو اللي الآيدي بتاعه aq:<i>:<i>
  const btn = kb.inline_keyboard.flat().find((b) => {
    const p = String(b.callback_data).split(':');
    return p[0] === 'aq' && p[1] === p[2];
  });
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 999,
    callback_query: { id: 'cbq2', from: { id: USER, first_name: 'Mohamed', last_name: 'farag' }, message: { message_id: 12, chat: { id: CHAT, type: 'supergroup' }, text: card.body.text }, data: btn.callback_data },
  });
  const texts = calls.slice(before)
    .filter((c) => ['sendMessage', 'editMessageText'].includes(c.method))
    .map((c) => c.body.text || '')
    .join('\n');
  assert.match(texts, /الإجابة الصح: <b>[أبجد]\) .+<\/b>/, 'الإجابة الصح بنصها مش بالحرف لوحده');
  assert.match(texts, /Mohamed/, 'الاسم الأول');
  assert.ok(!/farag/.test(texts), 'من غير اسم العيلة');
});

test('كارت قديم مقفول: الضغط عليه ميديش نقط', async () => {
  const { env, calls } = makeEnv({ owner: USER, admins: [USER] });
  const CHAT = -5235880963 - (++n);
  await registerGroup(env, CHAT, 'اختبار Cyborg', USER);
  const say = (t, i) => handleUpdate(env, { update_id: 100 + i, message: { message_id: 100 + i, date: 1, chat: { id: CHAT, type: 'supergroup', title: 'اختبار Cyborg' }, from: { id: USER, first_name: 'محمد' }, text: t } });
  await say('سؤال', 1);
  const firstCard = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb1 = typeof firstCard.body.reply_markup === 'string' ? JSON.parse(firstCard.body.reply_markup) : firstCard.body.reply_markup;
  // رقم كارت السؤال الأول (من الحالة المحفوظة) قبل ما يتقفل
  const row = env.__db ? null : null;
  const { first: q1 } = await import('../src/store.js');
  const saved = await q1(env, 'SELECT value FROM state WHERE key = ?', [`card:${CHAT}`]);
  const firstMsgId = JSON.parse(saved.value).msgId;
  await say('صح ولا غلط', 2); // كارت جديد → القديم بيتقفل
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 999,
    callback_query: { id: 'cbOld', from: { id: USER, first_name: 'محمد' }, message: { message_id: firstMsgId, chat: { id: CHAT, type: 'supergroup' } }, data: kb1.inline_keyboard.flat()[0].callback_data },
  });
  const out = calls.slice(before);
  const verdict = out.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join(' ');
  assert.ok(!/5 نقط/.test(verdict), 'مفيش نقط من كارت قديم');
});
