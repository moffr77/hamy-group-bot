// الاختبار الذاتي: /diag?selftest=… بيشغّل نفس معالج الرسايل على update صناعي،
// وكل نداء لتليجرام بيتسجل بدل ما يتبعت — فبنشوف رد البوت الحقيقي من غير تيليجرام.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup, saveSettings, getSettings } from '../src/store.js';

const KEY = 'diag-test-key';

async function diag(env, spec) {
  const { default: worker } = await import('../src/index.js');
  const url = `https://bot.test/diag?key=${KEY}&selftest=${encodeURIComponent(JSON.stringify(spec))}`;
  const res = await worker.fetch(new Request(url), env, {});
  return { status: res.status, body: await res.json() };
}

async function scene() {
  const { env, calls, db } = makeEnv({ owner: 1, admins: [] });
  db.prepare("INSERT INTO config (key, value) VALUES ('diag:key', ?)").run(KEY);
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  return { env, calls, db, chat };
}

test('المفتاح الغلط = 403', async () => {
  const { env, chat } = await scene();
  const { default: worker } = await import('../src/index.js');
  const res = await worker.fetch(new Request(`https://bot.test/diag?key=wrong&selftest=%7B%7D`), env, {});
  assert.equal(res.status, 403);
  void chat;
});

test('ايدي: بيرجّع الرد اللي كان هيتبعت، ومن غير أي إرسال حقيقي', async () => {
  const { env, calls, chat } = await scene();
  const { status, body } = await diag(env, { chatId: chat, userId: 77, text: 'ايدي' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.ok(body.calls.some((c) => /لايكات/.test(String(c.text))), JSON.stringify(body.calls));
  // ولا رسالة خرجت لتليجرام
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('ردود مميزة: الإضافة والرد في نفس الاختبار', async () => {
  const { env, calls, chat } = await scene();
  const add = await diag(env, { chatId: chat, userId: 1, text: 'اضف رد مميز تجربة | رد التجربة', isAdmin: true });
  assert.equal(add.body.ok, true);

  const hit = await diag(env, { chatId: chat, userId: 77, text: 'عايز تجربة' });
  assert.ok(hit.body.calls.some((c) => /رد التجربة/.test(String(c.text))), JSON.stringify(hit.body.calls));
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('كيبورد: الأزرار بترجع في الرد', async () => {
  const { env, chat } = await scene();
  const { body } = await diag(env, { chatId: chat, userId: 1, text: 'كيبورد زر١ | زر٢', isAdmin: true });
  const withKeyboard = body.calls.find((c) => c.buttons?.keyboard);
  assert.ok(withKeyboard, JSON.stringify(body.calls));
  assert.equal(withKeyboard.buttons.keyboard.length, 2);
});

test('جنسي: التحديد والقراءة', async () => {
  const { env, chat } = await scene();
  await diag(env, { chatId: chat, userId: 77, text: 'تحديد جنسي ولد' });
  const { body } = await diag(env, { chatId: chat, userId: 77, text: 'جنسي' });
  assert.ok(body.calls.some((c) => /ولد/.test(String(c.text))), JSON.stringify(body.calls));
});

test('منعه: الكلمة بتتمسح من العضو بس', async () => {
  const { env, chat } = await scene();
  await diag(env, { chatId: chat, userId: 1, text: 'منعه كلمة', isAdmin: true, replyTo: 77 });
  const hit = await diag(env, { chatId: chat, userId: 77, text: 'فيها كلمة' });
  assert.ok(hit.body.calls.some((c) => c.method === 'deleteMessage'), JSON.stringify(hit.body.calls));
});

test('تحدي اليوم: الكارت بيرجع بزراراته', async () => {
  const { env, chat } = await scene();
  const { body } = await diag(env, { chatId: chat, userId: 77, text: 'تحدي اليوم' });
  const card = body.calls.find((c) => /تحدي اليوم/.test(String(c.text)));
  assert.ok(card, JSON.stringify(body.calls));
  assert.ok(card.buttons?.inline_keyboard?.length);
});

test('أمر إداري من غير أدمن: البوت بيرفض', async () => {
  const { env, chat } = await scene();
  const { body } = await diag(env, { chatId: chat, userId: 77, text: 'قفل الروابط', isAdmin: false });
  assert.ok(body.calls.some((c) => /مشرف|أدمن/.test(String(c.text))), JSON.stringify(body.calls));
});
