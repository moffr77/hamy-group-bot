// «مسح <رقم>» — أدمن بس، من سجل البوت، بحدود تيليجرام (١٠٠ في النداء + ٤٨ ساعة).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { logMessage, purgeMessages, recentIds } from '../src/purge.js';

const OWNER = 1, ADMIN = 8001, MEMBER = 8002;
let n = 0;
const msg = (c, u, t, id) => ({ update_id: ++n, message: { message_id: id || ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cbq = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });

async function fresh() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}

const lastText = (calls) => textOf(sent(calls, 'sendMessage').pop());

test('مسح: العضو العادي بيترفض ومفيش أي حذف', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 5; i += 1) await logMessage(env, chat, 100 + i, MEMBER);
  await handleUpdate(env, msg(chat, MEMBER, 'مسح 3'));
  assert.match(lastText(calls), /أدمن/, 'الرد بيقول إنها للأدمن');
  assert.equal(sent(calls, 'deleteMessages').length, 0, 'مفيش نداء حذف');
});

test('مسح ١٠٠: الأدمن بيمسح من السجل، والعدد اللي بيقوله هو اللي اتمسح', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 120; i += 1) await logMessage(env, chat, 500 + i, MEMBER);
  await handleUpdate(env, msg(chat, ADMIN, 'مسح 100'));
  const call = sent(calls, 'deleteMessages')[0];
  assert.equal(call.body.message_ids.length, 100, '١٠٠ آي دي في النداء الواحد');
  assert.match(lastText(calls), /<b>100<\/b>/, 'العدد اللي اتمسح ظاهر في الرد');
  // الـ١٠٠ اللي اتمسحوا اتشالوا من السجل؛ فضل ٢٠ + رسالة الأمر نفسها
  assert.equal((await recentIds(env, chat, 500)).length, 21, 'الـ١٠٠ اللي اتمسحوا اتشالوا من السجل');
});

test('مسح ١٠٠٠: بيتقسم ١٠ نداءات × ١٠٠ (حد تيليجرام)', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 1000; i += 1) await logMessage(env, chat, 1000 + i, MEMBER);
  const res = await purgeMessages(env, chat, 1000);
  assert.equal(res.found, 1000);
  assert.equal(res.deleted, 1000);
  assert.equal(res.calls, 10, '١٠ نداءات');
  assert.equal(sent(calls, 'deleteMessages').length, 10);
  assert.ok(res.ms >= 0 && res.seconds >= 0, 'الوقت متقاس');
});

test('مسح: رسايل أقدم من ٤٨ ساعة مابتتبعتش لتيليجرام وبتتقال بصراحة', async () => {
  const { env, chat, calls } = await fresh();
  const old = new Date(Date.now() - 50 * 60 * 60 * 1000).toISOString();
  await logMessage(env, chat, 900, MEMBER, old);
  await logMessage(env, chat, 901, MEMBER);
  await handleUpdate(env, msg(chat, ADMIN, 'مسح 10'));
  const call = sent(calls, 'deleteMessages')[0];
  assert.ok(call.body.message_ids.includes(901), 'الحديث اتبعت');
  assert.ok(!call.body.message_ids.includes(900), 'القديم ماتبعتش لتيليجرام');
  assert.match(lastText(calls), /٤٨ ساعة/, 'بيقول إن فيه رسايل أقدم من ٤٨ ساعة');
});

test('مسح ٥٠٠+: بيطلب تأكيد الأول، ومفيش حذف قبل الضغط', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 600; i += 1) await logMessage(env, chat, 2000 + i, MEMBER);
  await handleUpdate(env, msg(chat, ADMIN, 'مسح 500'));
  assert.equal(sent(calls, 'deleteMessages').length, 0, 'مفيش حذف قبل التأكيد');
  assert.match(lastText(calls), /متأكد/);
  const kb = sent(calls, 'sendMessage').pop().body.reply_markup.inline_keyboard[0];
  assert.equal(kb[0].callback_data, 'purge:ok:500');
});

test('مسح ٥٠٠: بعد التأكيد بيمسح فعلًا — والأدمن بس اللي يقدر يأكد', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 600; i += 1) await logMessage(env, chat, 2000 + i, MEMBER);
  await handleUpdate(env, cbq(chat, MEMBER, 'purge:ok:500'));
  assert.equal(sent(calls, 'deleteMessages').length, 0, 'العضو مش قادر يأكد');
  await handleUpdate(env, cbq(chat, ADMIN, 'purge:ok:500'));
  assert.equal(sent(calls, 'deleteMessages').length, 5, '٥ نداءات × ١٠٠');
});

test('مسح: «مسح 1000» بالأرقام العربية كمان شغالة، والرقم الغريب بيترفض', async () => {
  const { env, chat, calls } = await fresh();
  for (let i = 1; i <= 20; i += 1) await logMessage(env, chat, 3000 + i, MEMBER);
  await handleUpdate(env, msg(chat, ADMIN, 'مسح ١٠'));
  assert.match(lastText(calls), /<b>10<\/b>/, 'الرقم العربي اتحول لاتيني واتنفذ');
  await handleUpdate(env, msg(chat, ADMIN, 'مسح 99999'));
  assert.match(lastText(calls), /أكبر عدد/);
});

test('سجل الرسايل بيتسجل لوحده لما أي حد يكتب في الجروب', async () => {
  const { env, chat } = await fresh();
  await handleUpdate(env, msg(chat, MEMBER, 'أهلا', 777));
  assert.deepEqual(await recentIds(env, chat, 10), [777]);
});
