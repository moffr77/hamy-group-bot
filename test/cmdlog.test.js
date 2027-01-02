// ٢ يناير: تشخيص «البوت بيرد على محمد بس» — سجل أوامر في الجروبات من غير أي تغيير سلوك.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { logCmd, readCmdLog, looksLikeCommand } from '../src/cmdlog.js';

const upd = (chat, uid, text) => ({ update_id: 1, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: { id: uid, first_name: 'عضو' }, text } });

test('شكل الأمر: أمر مسجّل وفعل إشرافي بالعامية بيتسجلوا، والكلام العادي لأ', () => {
  assert.equal(looksLikeCommand('نقاطي'), true, 'أمر مسجّل');
  assert.equal(looksLikeCommand('الالعاب'), true);
  assert.equal(looksLikeCommand('اطرد ده'), true, 'فعل إشرافي بالعامية');
  assert.equal(looksLikeCommand('امسح الكل'), true);
  assert.equal(looksLikeCommand('ازيك يا شباب عاملين ايه النهاردة'), false);
});

test('السجل بيسجّل مين بعت الأمر وهل اتنفّذ', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  await handleUpdate(env, upd(chat, 22, 'نقاطي'));
  const rows = await readCmdLog(env, chat);
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.equal(rows[0].u, 22);
  assert.equal(rows[0].h, true, 'الأمر اتنفّذ');
});

test('الأمر اللي اتساب من غير تنفيذ بيتسجل بـ h:false', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  await handleUpdate(env, upd(chat, 33, 'اطرد ده'));
  const rows = await readCmdLog(env, chat);
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.equal(rows[0].h, false);
});

test('الكلام العادي مش بيتسجل خالص', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  await handleUpdate(env, upd(chat, 44, 'ازيك يا شباب عاملين ايه النهاردة'));
  assert.equal((await readCmdLog(env, chat)).length, 0);
});

test('السجل بيقف عند ٦٠ سطر ويفضل شغال', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  for (let i = 0; i < 65; i += 1) await logCmd(env, chat, { u: i, t: 'نقاطي', h: true });
  const rows = await readCmdLog(env, chat, 100);
  assert.equal(rows.length, 60, 'العدد: ' + rows.length);
  assert.equal(rows.at(-1).u, 64, 'آخر سطر هو الأحدث');
});

// ٢ يناير: الأمر المسجّل من غير وسيط لازم يقول شكله الصح بدل السكوت.
test('«ابحث» و«اسرق» لوحدهم بيردوا بسطر الاستخدام', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  for (const word of ['ابحث', 'اسرق', 'شرطة']) {
    const before = calls.length;
    await handleUpdate(env, upd(chat, 21, word));
    const out = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).map((c) => String(c.body.text || ''));
    assert.ok(out.length >= 1, `«${word}» مردّش: ${JSON.stringify(out)}`);
    assert.ok(out[0].trim().length > 3, `«${word}»: رد فاضي`);
  }
});
