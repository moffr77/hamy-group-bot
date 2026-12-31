// 2026-12-29 · محمد: «وقف الذكاء الصناعي في الجروبات خالص، خليه شغال في الخاص،
// البوت ميتكلمش خالص، بس الأوامر كلها تشتغل».
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { aiGroupsOn, setAiGroups } from '../src/ai-switch.js';

const OWNER = 1, MEMBER = 77;
let n = 0;
const group = (chat, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: MEMBER, first_name: 'عضو' }, text } });
const dm = (text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: MEMBER, type: 'private' }, from: { id: MEMBER, first_name: 'محمد' }, text } });

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  env.AI = { run: async () => ({ response: 'رد من الموديل' }) };
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}
const groupMsgs = (calls, chat) => sent(calls, 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));

test('الافتراضي: مفتاح كلام الجروبات مقفول', async () => {
  const { env } = await scene();
  assert.equal(await aiGroupsOn(env), false);
});

// 2026-12-31 · قرار محمد: الذكاء في الجروبات شغال بالنداء بالاسم بس.
test('النداء بالاسم في الجروب ⇒ رد من الموديل', async () => {
  const { env, calls, chat } = await scene();
  for (const line of ['يا بوت اشرحلي الحاجة دي', 'سايبورغ ايه الاخبار', 'cyborg اشرحلي', '@HamyGroupBot اسأل 2 زايد 2 كام']) {
    const b = calls.length;
    await handleUpdate(env, group(chat, line));
    assert.ok(groupMsgs(calls.slice(b), chat).length >= 1, `مردش على النداء «${line}»`);
  }
});

test('اسم البوت وسط كلام عادي ⇒ صفر رد', async () => {
  const { env, calls, chat } = await scene();
  for (const line of ['انا شفت سايبورغ في فيلم امبارح', 'الاستاذ قال لنا عن سايبورغ والروبوتات', 'الجروب ده فيه سايبورغ كتير']) {
    const b = calls.length;
    await handleUpdate(env, group(chat, line));
    assert.equal(groupMsgs(calls.slice(b), chat).length, 0, `ردّ على «${line}» من غير نداء`);
  }
});

test('الخاص زي ما هو: الرد من الموديل شغال', async () => {
  const { env, calls } = await scene();
  const b = calls.length;
  await handleUpdate(env, dm('عايز أتعلم برمجة منين'));
  // 2026-12-31 · الرد النهائي بقى بيعدّل رسالة الانتظار، فبنجمع الاتنين.
  const out = [...sent(calls.slice(b), 'sendMessage'), ...sent(calls.slice(b), 'editMessageText')].map(textOf).join(' | ');
  assert.match(out, /رد من الموديل|تحت أمرك|برمجة/);
});

test('لما المفتاح يتفتح، الجروب بيرجع يرد (يعني المفتاح هو الحاجز الوحيد)', async () => {
  const { env, calls, chat } = await scene();
  await setAiGroups(env, true);
  assert.equal(await aiGroupsOn(env), true);
  const b = calls.length;
  await handleUpdate(env, group(chat, 'اسأل 2 زايد 2 كام'));
  assert.ok(groupMsgs(calls.slice(b), chat).length >= 1, 'مردش بعد ما فتحنا المفتاح');
});

test('الأوامر شغالة والذكاء مقفول', async () => {
  const { env, calls, chat } = await scene();
  const b = calls.length;
  await handleUpdate(env, group(chat, 'نقاطي'));
  assert.ok(groupMsgs(calls.slice(b), chat).length >= 1, 'الأمر ماشتغلش');
});

// 2026-12-29 · زرار «اسأل» في الجروب مش يودّي على فراغ: بيقول إن الذكاء في الخاص بس.
test('زرار «اسأل» في الجروب بيقول إن الذكاء في الخاص بس', async () => {
  const { env, calls, chat } = await scene();
  const b = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    callback_query: {
      id: 'cb-ai',
      from: { id: MEMBER, first_name: 'عضو' },
      data: 'c:ai',
      message: { message_id: 30, chat: { id: chat, type: 'supergroup' } },
    },
  });
  const out = sent(calls.slice(b), 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.match(out, /في الخاص بس/, `الزرار مش بيوضّح: ${out}`);
  const kb = sent(calls.slice(b), 'sendMessage').at(-1)?.body.reply_markup?.inline_keyboard?.flat() || [];
  assert.ok(kb.some((x) => String(x.url || '').includes('t.me/')), 'مفيش لينك للخاص');
});

// 2026-12-29 · محمد: «زرار اسأل يختفي» من قايمة الجروب — وفي الخاص زي ما هو.
test('كارت الجروب مفيش فيه زرار «اسأل»، وكارت الخاص فيه', async () => {
  const { markupOf, CARD } = await import('../src/cards.js');
  const groupKb = markupOf(CARD.main(), -100123).inline_keyboard.flat();
  assert.ok(groupKb.length > 0, 'كارت الجروب فضي');
  assert.equal(groupKb.some((x) => x.callback_data === 'c:ai'), false, 'زرار اسأل لسه في الجروب');
  assert.ok(groupKb.some((x) => String(x.callback_data || '').startsWith('c:')), 'باقي الأزرار ضاعت');

  const privKb = markupOf(CARD.main(), 777).inline_keyboard.flat();
  assert.ok(privKb.some((x) => x.callback_data === 'c:ai'), 'زرار اسأل اختفى من الخاص');
});

// 2026-12-29 · شرح الأوامر في الجروب ميقولش حاجة مش حقيقية (كان بيقول «الكلام العادي
// محتاج منشن أو رد على رسالة البوت» — والصح إن البوت مابيردش خالص في الجروبات).
test('شرح أوامر الجروب بيوصف الواقع: مفيش رد على كلام عادي', async () => {
  const { env, calls, chat } = await scene();
  const b = calls.length;
  await handleUpdate(env, group(chat, 'اوامر الجروب'));
  const out = sent(calls.slice(b), 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.match(out, /مابيردش على كلام عادي/, `الشرح لسه قديم: ${out.slice(0, 160)}`);
  assert.doesNotMatch(out, /الكلام العادي محتاج منشن/, 'لسه بيوعد برد على المنشن');
});
