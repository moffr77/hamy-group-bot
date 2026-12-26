// النشر المجدول: بيتبعت في ميعاده مرة واحدة، وإعادة التشغيل مش بتنشر تاني.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { enqueuePost, sendDue, feedTask } from '../src/publish.js';

const CH = '-1005890976345';

test('البوست بيستنى ميعاده وبيتبعت مرة واحدة', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const past = new Date(Date.now() - 60000).toISOString();
  const future = new Date(Date.now() + 3600000).toISOString();
  await enqueuePost(env, '<blockquote>آية</blockquote>\n\nhttps://youtu.be/x', past);
  await enqueuePost(env, 'لسه بدري', future);

  const first = await sendDue(env);
  assert.equal(first.length, 1, 'بعت اللي ميعاده جه بس');
  assert.equal(first[0].ok, true);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
  const sent = calls.filter((c) => c.method === 'sendMessage')[0].body;
  assert.equal(sent.parse_mode, 'HTML', 'HTML عشان البلوك كوت');
  assert.equal(sent.disable_web_page_preview, true, 'المعاينة مقفولة');
  assert.equal(String(sent.chat_id), CH);

  // «إعادة تشغيل»: نفس البوست مش بيتبعت تاني
  const second = await sendDue(env);
  assert.equal(second.length, 0, 'مفيش تكرار بعد إعادة التشغيل');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
});

test('الفشل بيتسجل ومش بيعيد المحاولة كل دقيقة', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  await enqueuePost(env, 'بوست', new Date(Date.now() - 60000).toISOString());
  globalThis.__fail = { sendMessage: 'Bad Request: can\'t parse entities' };
  try {
    const out = await sendDue(env);
    assert.equal(out[0].ok, false);
  } finally { globalThis.__fail = null; }
  const again = await sendDue(env);
  assert.equal(again.length, 0, 'الصف اتقفل بعد الفشل');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
});

test('التغذية من URL معطّلة لما المفتاح فاضي', async () => {
  const { env } = makeEnv({ owner: 1 });
  const off = await feedTask(env);
  assert.equal(off.skipped, 'off');
});
