import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { ORDER_SECTIONS, handleOrdersCommand, ordersCallback, ordersCard } from '../src/orders.js';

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
}).message;

const press = (chat, data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + n,
    from: { id: 11, first_name: 'عضو11' },
    data,
    message: { message_id: 44, chat: { id: chat, type: 'supergroup' } },
  },
}).callback_query;

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}

test('تسعة أقسام بالظبط، وكل قسم ليه عنوان وسطور', () => {
  assert.equal(ORDER_SECTIONS.length, 9);
  assert.equal(new Set(ORDER_SECTIONS.map((s) => s.id)).size, 9);
  for (const section of ORDER_SECTIONS) {
    assert.ok(section.title && section.title.length > 3, section.id);
    assert.ok(section.lines.length >= 2, section.id);
  }
});

test('الكارت فيه رقم القسم والأسهم وزر البداية', () => {
  const first = ordersCard(0);
  assert.match(first.text, /اوامرك/);
  assert.match(first.text, /القسم 1 من 9/);
  const firstDatas = first.keyboard.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(firstDatas.includes('ord:1'), 'مفيش «القسم اللي بعده»');
  assert.ok(!firstDatas.includes('ord:-1'), 'مفيش سهم لقسم قبل الأول');
  assert.ok(firstDatas.includes('ord:home'));

  const last = ordersCard(8);
  const lastDatas = last.keyboard.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(lastDatas.includes('ord:7'));
  assert.ok(!lastDatas.includes('ord:9'));
  assert.match(last.text, /القسم 9 من 9/);
});

test('«الاوامر» من الجروب بتفتح القسم الأول', async () => {
  const { env, calls, chat } = await scene();
  await handleOrdersCommand(env, msg(chat, 11, 'الاوامر'));
  const sent = calls.at(-1);
  assert.match(String(sent.body.text), /اوامرك/);
  assert.ok(sent.body.reply_markup);
  assert.equal(await handleOrdersCommand(env, msg(chat, 11, 'كاس')), false);
});

test('الزرار بيقلّب الأقسام ويرجع للبداية', async () => {
  const { env, calls, chat } = await scene();
  await handleOrdersCommand(env, msg(chat, 11, 'الاوامر'));
  assert.equal(await ordersCallback(env, press(chat, 'ord:5')), true);
  const edit = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit.body.text), /لعبه البنك/);
  assert.match(String(edit.body.text), /القسم 6 من 9/);

  assert.equal(await ordersCallback(env, press(chat, 'ord:home')), true);
  const home = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(home.body.text), /القسم 1 من 9/);
  assert.equal(await ordersCallback(env, press(chat, 'rl:home')), false);
});

test('الوصل الحقيقي: «الاوامر» من الشات والزرار بيرد', async () => {
  const { handleUpdate } = await import('../src/index.js');
  const { env, calls, chat } = await scene();
  await handleUpdate(env, { update_id: 9301, message: msg(chat, 11, 'الاوامر') });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(card.body.text), /اوامرك/);
  await handleUpdate(env, { update_id: 9302, callback_query: press(chat, 'ord:2') });
  const edit = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit.body.text), /الالعاب/);
});
