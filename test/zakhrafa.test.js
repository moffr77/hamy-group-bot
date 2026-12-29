import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import {
  FRAMES,
  SHAPES,
  framesOf,
  loadPending,
  sendZakhrafa,
  shapesOf,
  styleList,
  zakhrafaCallback,
  zakhrafaCard,
} from '../src/zakhrafa.js';

const OWNER = 1;
let n = 0;

const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
});

const press = (chat, userId, data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + n,
    from: { id: userId, first_name: 'عضو' + userId },
    data,
    message: { message_id: 55, chat: { id: chat, type: 'supergroup' } },
  },
}).callback_query;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const items = (text) => String(text).split('\n').filter((line) => /^\d+\. /.test(line));

test('٣٠+ شكل و١٢ إطار، وكلهم بيسيبوا النص زي ما هو', () => {
  assert.ok(SHAPES.length >= 30, 'عدد الأشكال ' + SHAPES.length);
  assert.equal(FRAMES.length, 12);
  const shapes = shapesOf('محمد 2026');
  for (const item of shapes) {
    const plain = item.value.replace(/\u0640/g, ''); // الكشيدة بتزود مد جوه الكلمة
    assert.ok(plain.includes('2026'), 'الأرقام لازم تفضل: ' + item.name);
    assert.ok(plain.includes('محمد'), 'النص لازم يفضل: ' + item.name);
  }
  const frames = framesOf('محمد 2026');
  assert.equal(frames.length, 12);
  for (const frame of frames) assert.ok(frame.value.includes('محمد 2026'), frame.name);
});

test('الحروف المزخرفة للاتيني بس، والعربي مبيتعرضش ليه', () => {
  const latin = styleList('abc');
  assert.equal(latin.length, 6);
  assert.equal(latin.find((s) => s.name === 'عريض').value, '𝐚𝐛𝐜');
  assert.equal(styleList('محمد').length, 0);
  assert.equal(shapesOf('محمد').some((s) => s.name === 'عريض'), false);
});

test('الأشكال المكررة مش بتتعرض مرتين', () => {
  const values = shapesOf('محمد').map((s) => s.value);
  assert.equal(new Set(values).size, values.length);
});

test('«زخرف محمد» بتبعت كارت فيه ٦ أشكال وتلات أزرار', async () => {
  const { env, calls, chat } = await scene();
  await sendZakhrafa(env, chat, 'محمد', 11);
  const sent = calls.at(-1);
  assert.match(String(sent.body.text), /زخرفة «محمد»/);
  assert.equal(items(sent.body.text).length, 6);
  const tabs = sent.body.reply_markup.inline_keyboard[0].map((b) => b.callback_data);
  assert.deepEqual(tabs, ['zk:s:0', 'zk:f:0', 'zk:t:0']);
  assert.ok(await loadPending(env, chat, 11), 'النص لازم يتخزن');
});

test('الصفحات: ٦ في الصفحة، والتنقل لآخر صفحة', async () => {
  const { env, chat } = await scene();
  await sendZakhrafa(env, chat, 'محمد', 11);
  const first = await zakhrafaCard(env, chat, 11, { view: 's', page: 0 });
  assert.equal(items(first.text).length, 6);
  const second = await zakhrafaCard(env, chat, 11, { view: 's', page: 1 });
  assert.equal(items(second.text).length, 6);
  assert.notEqual(items(first.text)[0], items(second.text)[0]);
  // رقم الصفحة بره الحد بيرجع لآخر صفحة موجودة
  const huge = await zakhrafaCard(env, chat, 11, { view: 's', page: 99 });
  assert.match(huge.text, /صفحة 5 من 5/);
});

test('الإطارات: ١٢ على صفحتين', async () => {
  const { env, chat } = await scene();
  await sendZakhrafa(env, chat, 'محمد', 11);
  const p0 = await zakhrafaCard(env, chat, 11, { view: 'f', page: 0 });
  assert.match(p0.text, /إطارات/);
  assert.match(p0.text, /صفحة 1 من 2/);
  const p1 = await zakhrafaCard(env, chat, 11, { view: 'f', page: 1 });
  assert.match(p1.text, /صفحة 2 من 2/);
  assert.ok(p0.text.includes('╔'), 'الإطار لازم يبان');
});

test('الزرار بينقل بين الأشكال والإطارات والحروف', async () => {
  const { env, calls, chat } = await scene();
  await sendZakhrafa(env, chat, 'محمد', 11);
  assert.equal(await zakhrafaCallback(env, press(chat, 11, 'zk:f:0')), true);
  const edit = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit.body.text), /إطارات/);
  assert.equal(await zakhrafaCallback(env, press(chat, 11, 'zk:t:0')), true);
  const edit2 = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit2.body.text), /حروف/);
});

test('حد تاني بيدوس: بياخد نصيحة، ومش بيشوف زخرفة غيره', async () => {
  const { env, calls, chat } = await scene();
  await sendZakhrafa(env, chat, 'محمد', 11);
  assert.equal(await zakhrafaCallback(env, press(chat, 22, 'zk:f:0')), true);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /زخرف اسمك/.test(String(c.body.text))));
  assert.equal(calls.filter((c) => c.method === 'editMessageText').length, 0);
});

test('النص الطويل واللينكات مرفوضة', async () => {
  const { env, calls, chat } = await scene();
  await sendZakhrafa(env, chat, 'https://example.com', 11);
  assert.match(String(calls.at(-1).body.text), /لينك/);
  await sendZakhrafa(env, chat, 'ا'.repeat(61), 11);
  assert.match(String(calls.at(-1).body.text), /طويل/);
});

test('الوصل الحقيقي: «زخرف محمد» من الجروب وزرار الإطارات', async () => {
  const { handleUpdate } = await import('../src/index.js');
  const { env, calls, chat } = await scene();
  await handleUpdate(env, { update_id: 9101, message: msg(chat, 11, 'زخرف محمد').message });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(card.body.text), /زخرفة «محمد»/);
  assert.ok(card.body.reply_markup, 'الكارت من غير أزرار');

  await handleUpdate(env, { update_id: 9102, callback_query: press(chat, 11, 'zk:f:0') });
  const edit = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit.body.text), /إطارات/);
});
