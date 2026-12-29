import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { bumpDaily, cairoDayHour, handleMemberStats } from '../src/memberstats.js';

const OWNER = 1;
let n = 0;

const msg = (chat, from, text, replyTo = null) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
    ...(replyTo ? { reply_to_message: { message_id: 9, from: { id: replyTo, first_name: 'عضو' + replyTo } } } : {}),
  },
}).message;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('العدّاد بيسجل اليوم والساعة بتوقيت القاهرة', async () => {
  const { day, hour } = cairoDayHour(new Date('2026-12-29T03:30:00Z')); // ٥:٣٠ ص القاهرة
  assert.equal(day, '2026-12-29');
  assert.equal(hour, 5);
});

test('رسائلي: بيجمع عدّاد الرسايل ويقول المركز', async () => {
  const { env, calls, chat } = await scene();
  await bumpDaily(env, chat, 11);
  await bumpDaily(env, chat, 11);
  await bumpDaily(env, chat, 12);
  assert.ok(await handleMemberStats(env, msg(chat, 11, 'رسائلي'), { raw: 'رسائلي' }));
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /2/);
  assert.match(said, /مركزك/);
});

test('رسائلي من غير رسايل: بيقول كده بصراحة', async () => {
  const { env, calls, chat } = await scene();
  await handleMemberStats(env, msg(chat, 11, 'رسائلي'), { raw: 'رسائلي' });
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /لسه/);
});

test('تفاعلي: رسايل النهاردة بس', async () => {
  const { env, calls, chat } = await scene();
  await bumpDaily(env, chat, 11);
  await handleMemberStats(env, msg(chat, 11, 'تفاعلي'), { raw: 'تفاعلي' });
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /النهاردة/);
});

test('المجموعه: عدد الأعضاء ورسايل النهاردة', async () => {
  const { env, calls, chat } = await scene();
  await bumpDaily(env, chat, 11);
  await handleMemberStats(env, msg(chat, 11, 'المجموعه'), { raw: 'المجموعه' });
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /المجموعة/);
  assert.match(said, /رسايل النهاردة/);
});

test('نشاط الجروب: آخر أسبوع ووقت الذروة', async () => {
  const { env, calls, chat } = await scene();
  await bumpDaily(env, chat, 11);
  await bumpDaily(env, chat, 12);
  await handleMemberStats(env, msg(chat, 11, 'نشاط الجروب'), { raw: 'نشاط الجروب' });
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /آخر ٧ أيام/);
  assert.match(said, /وقت الذروة/);
});

test('الاختصارات: قايمة ثابتة', async () => {
  const { env, calls, chat } = await scene();
  await handleMemberStats(env, msg(chat, 11, 'الاختصارات'), { raw: 'الاختصارات' });
  const said = String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text);
  assert.match(said, /ن = نقاطي/);
});

test('أمر مش من بتاعنا: بيرجع false', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleMemberStats(env, msg(chat, 11, 'ازيك'), { raw: 'ازيك' }), false);
});
