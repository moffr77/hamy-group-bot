import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { aiProvider, aiReady, askAi, cleanAiText, groupQuestion, aiRateOk, handleAiGroup } from '../src/ai.js';

const OWNER = 1;
const MEMBER = 77;
let n = 0;
const msg = (chat, from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text, ...extra },
});
const m = (chat, from, text, extra = {}) => msg(chat, from, text, extra).message;
const dm = (from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: from, type: 'private' }, from: { id: from, first_name: 'محمد' }, text, ...extra },
});

const stubAi = (env, reply) => {
  env.AI = { run: async () => ({ response: reply }) };
  return env;
};

async function scene(reply = 'أهلاً بيك يا غالي، تمام الحمد لله.') {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  stubAi(env, reply);
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('المزوّد: Workers AI موجود، ومفيش مزوّد = مش شغال', () => {
  assert.equal(aiProvider({ AI: { run() {} } }), 'workers');
  assert.equal(aiProvider({ GROQ_API_KEY: 'x', AI: { run() {} } }), 'groq');
  assert.equal(aiProvider({ GEMINI_API_KEY: 'x' }), 'gemini');
  assert.equal(aiProvider({}), null);
  assert.equal(aiReady({}), false);
});

test('التنضيف: مفيش Markdown ولا رموز غريبة ولا أكتر من إيموجي', () => {
  const raw = '**أهلاً** • ده *رد* فيه `كود` و [لينك](https://x.com) ورموز × ∆ € £ وتاني 🎉🎉🎉';
  const out = cleanAiText(raw);
  // الأقواس والشرطة و< > بقوا مسموحين (الكود محتاجهم)، والباقي لأ
  for (const bad of ['*', '•', '×', '∆', '€', '£', '`', 'https://']) {
    assert.equal(out.includes(bad), false, `الرمز ${bad} لسه موجود`);
  }
  const emoji = out.match(/\p{Extended_Pictographic}/gu) || [];
  assert.equal(emoji.length, 1);
  assert.match(out, /أهلاً/);
});

test('التنضيف: الكود بيفضل سليم (أقواس وشرطات و_ مكانها)', () => {
  const code = 'def max_in_list(lst):\n    if not lst:\n        return None\n    m = lst[0]\n    for x in lst[1:]:\n        if x > m:\n            m = x';
  const out = cleanAiText(code);
  assert.match(out, /lst\[0\]/);
  assert.match(out, /lst\[1:\]/);
  assert.match(out, /max_in_list/);
  assert.match(out, /x > m/);
});

test('التنضيف: اسم أي موديل أو مزوّد بيتشال من الرد', () => {
  const out = cleanAiText('أنا موديل llama 3. أنا مساعد البوت. اسألني أي حاجة.');
  assert.equal(/llama/i.test(out), false);
  assert.match(out, /مساعد البوت/);
});

test('التنضيف: الرد الطويل بيتقص عند جملة', () => {
  const long = 'دي جملة كاملة. '.repeat(200);
  const out = cleanAiText(long);
  assert.ok(out.length <= 900);
  assert.ok(out.endsWith('.'));
});

test('askAi بيرجع نص منظّف من Workers AI', async () => {
  const { env } = await scene('**تمام** يا صاحبي 🎉🎉');
  const res = await askAi(env, { text: 'ازيك' });
  assert.equal(res.ok, true);
  assert.equal(res.text.includes('*'), false);
  assert.equal((res.text.match(/\p{Extended_Pictographic}/gu) || []).length, 1);
});

test('askAi لو المزوّد وقع بيرجع فشل من غير ما يرمي', async () => {
  const { env } = await scene('');
  env.AI = { run: async () => { throw new Error('down'); } };
  const res = await askAi(env, { text: 'ازيك' });
  assert.equal(res.ok, false);
});

test('المدخل في الجروب: «اسأل …» و @المنشن والرد على البوت', async () => {
  const { env } = await scene();
  assert.equal(groupQuestion(env, m(1, MEMBER, 'اسأل يعني ايه API')).question, 'يعني ايه API');
  assert.equal(groupQuestion(env, m(1, MEMBER, 'يا بوت اسأل مين كسب')).question, 'مين كسب');
  assert.equal(groupQuestion(env, m(1, MEMBER, '@HamyGroupBot يعني ايه API')).question, 'يعني ايه API');
  const rep = m(1, MEMBER, 'طب وليه؟', {
    reply_to_message: { message_id: 5, from: { id: 999, is_bot: true, username: 'HamyGroupBot' }, text: 'الـAPI زي الجرسون' },
  });
  assert.equal(groupQuestion(env, rep).question, 'طب وليه؟');
  // رسالة عادية مش سؤال
  assert.equal(groupQuestion(env, m(1, MEMBER, 'صباح الخير يا جماعة')), null);
  // رد على إنسان مش على البوت
  const human = m(1, MEMBER, 'تمام', { reply_to_message: { message_id: 6, from: { id: 5, first_name: 'سارة' }, text: 'اه' } });
  assert.equal(groupQuestion(env, human), null);
});

test('«اسأل» لوحدها بتطلب السؤال', async () => {
  const { env, calls, chat } = await scene();
  const handled = await handleAiGroup(env, m(chat, MEMBER, 'اسأل'), {});
  assert.equal(handled, true);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /اكتب سؤالك/);
});

test('السؤال في الجروب بيتبعت للـAI والرد بيرجع من غير رموز', async () => {
  const { env, calls, chat } = await scene('**الجاوب** هو 4 🎉');
  await handleUpdate(env, msg(chat, MEMBER, 'اسأل 2 زايد 2 كام'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /الجاوب/);
  assert.equal(out.includes('*'), false);
  assert.ok(sent(calls, 'sendChatAction').length >= 1);
});

test('الخاص: أي رسالة حرة بتروح للـAI', async () => {
  const { env, calls } = await scene('أهلاً يا محمد، تحت أمرك.');
  await handleUpdate(env, dm(MEMBER, 'عايز أعرف أحسن طريقة أتعلم بيها برمجة'));
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /تحت أمرك/);
});

test('الخاص: أزرار القايمة لسه بتشتغل ومش بتروح للـAI', async () => {
  const { env, calls } = await scene('رد الـAI');
  await handleUpdate(env, dm(MEMBER, 'الالعاب'));
  const texts = sent(calls, 'sendMessage').map(textOf).join('\n');
  assert.equal(texts.includes('رد الـAI'), false);
});

test('حد المعدّل: 6 رسايل في الدقيقة وبعدها رسالة استنى', async () => {
  const { env, calls, chat } = await scene('تمام');
  for (let i = 0; i < 6; i += 1) assert.equal(await aiRateOk(env, MEMBER), true);
  assert.equal(await aiRateOk(env, MEMBER), false);
  await handleUpdate(env, msg(chat, MEMBER, 'اسأل حاجة كمان'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /استنى شوية/);
});
