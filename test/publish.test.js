// النشر المجدول: بيتبعت في ميعاده مرة واحدة، وإعادة التشغيل مش بتنشر تاني.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { enqueuePost, sendDue, feedTask } from '../src/publish.js';
import { run, first } from '../src/store.js';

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

test('الفشل: ٣ محاولات بتباعد وبعدها يتقفل', async () => {
  const { env } = makeEnv({ owner: 1 });
  await enqueuePost(env, 'بوست', new Date(Date.now() - 60000).toISOString());
  globalThis.__fail = { sendMessage: 'Bad Request: can\'t parse entities' };
  try {
    const first = await sendDue(env);
    assert.equal(first[0].ok, false);
    assert.equal(first[0].attempts, 1);
    assert.equal(first[0].closed, undefined, 'لسه هيعيد المحاولة');

    // المحاولة اللي بعدها مش في نفس الدقيقة (تباعد)
    const immediately = await sendDue(env);
    assert.equal(immediately.length, 0, 'مش بيحاول كل دقيقة');

    // نقدّم الميعاد ونفشل تاني لحد ما المحاولات تخلص
    for (let i = 0; i < 2; i += 1) {
      await run(env, 'UPDATE posts SET due_at = ? WHERE sent_at IS NULL', [new Date(Date.now() - 1000).toISOString()]);
      await sendDue(env);
    }
  } finally { globalThis.__fail = null; }
  const closed = await first(env, 'SELECT attempts, error FROM posts LIMIT 1');
  assert.equal(Number(closed.attempts), 3, '٣ محاولات بالظبط');
  assert.ok(closed.error, 'اتسجل فشل بعد التلاتة');
  await run(env, 'UPDATE posts SET due_at = ? WHERE sent_at IS NULL', [new Date(Date.now() - 1000).toISOString()]);
  const after = await sendDue(env);
  assert.equal(after.length, 0, 'مش بيحاول تاني بعد ٣ محاولات');
});

test('علامات التشكيل بتوصل زي ما هي (الرسم العثماني)', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const ayah = '<blockquote>وَأَمَّا بِنِعْمَةِ رَبِّكَ فَحَدِّثْ</blockquote>';
  await enqueuePost(env, ayah, new Date(Date.now() - 60000).toISOString());
  await sendDue(env);
  const body = calls.filter((c) => c.method === 'sendMessage').at(-1).body.text;
  assert.equal(body, ayah, 'النص بيتنشر حرفيًا من غير أي تطبيع');
});

test('التغذية من URL معطّلة لما المفتاح فاضي', async () => {
  const { env } = makeEnv({ owner: 1 });
  const off = await feedTask(env);
  assert.equal(off.skipped, 'off');
});

test('الكرون لو اشتغل مرتين في نفس الدقيقة البوست بيتبعت مرة واحدة بس', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const now = new Date();
  await enqueuePost(env, '<blockquote>آية</blockquote>\n\nhttps://youtu.be/y', new Date(now.getTime() - 60000).toISOString());
  // الاتنين بيقروا نفس الطابور في نفس اللحظة — زي تريجر الدقيقة وتريجر العشر دقايق
  const [a, b] = await Promise.all([sendDue(env, now), sendDue(env, now)]);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1, 'رسالة واحدة بس');
  assert.equal(a.length + b.length, 1, 'عملية واحدة بس استلمت البوست');
});

test('لو البوست فشل، المحاولة التانية بتعيده من غير ما تكرره', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const now = new Date();
  await enqueuePost(env, 'بوست', new Date(now.getTime() - 60000).toISOString());
  globalThis.__fail = { sendMessage: 'Too Many Requests: retry after 30' };
  const first = await sendDue(env, now);
  assert.equal(first[0].ok, false, 'فشل');
  globalThis.__fail = null;
  const afterRetryAt = new Date(Date.now() + 3 * 60 * 1000);
  const second = await sendDue(env, afterRetryAt);
  assert.equal(second[0].ok, true, 'نجح في المحاولة التانية');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 2, 'محاولتين بالظبط');
});

test('بعد الإرسال، due_at بيرجع لميعاده الأصلي والسجل بيبان صح', async () => {
  const { env } = makeEnv({ owner: 1 });
  const now = new Date();
  const due = new Date(now.getTime() - 60000).toISOString();
  await enqueuePost(env, 'بوست', due);
  await sendDue(env, now);
  const row = await first(env, 'SELECT due_at, sent_at, message_id FROM posts ORDER BY id LIMIT 1');
  assert.equal(row.due_at, due, 'الميعاد الأصلي رجع زي ما هو');
  assert.ok(row.sent_at, 'وقت البعت متسجل');
  assert.ok(row.message_id, 'message_id متسجل');
});

// ---------- ٢ يناير: البوست اللي فات وقته مايتنشرش متأخر ----------
// القراءة اتقفلت ٧:٥٦م وبوست ٩:٣٠م فضل في الطابور؛ من غير الحد ده كان هيطلع ٢ص.
test('بوست متأخر ٤ ساعات: بيتقفل بسببه ومش بيتنشر', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const late = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
  await enqueuePost(env, 'بوست فات وقته', late);

  const res = await sendDue(env);
  assert.equal(res.length, 1);
  assert.equal(res[0].ok, false);
  assert.equal(res[0].skipped, true);
  assert.match(res[0].error, /^late: 2[34]\d min/);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0, 'مفيش رسالة اتبعتت');

  const row = await first(env, 'SELECT sent_at, error FROM posts WHERE id = ?', [res[0].id]);
  assert.equal(row.sent_at, null);
  assert.match(row.error, /^late:/, 'السبب متسجل — مش سكوت');
});

test('متأخر ساعة إلا ربع: لسه بيتنشر', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const late = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  await enqueuePost(env, 'متأخر شوية بس مقبول', late);
  const res = await sendDue(env);
  assert.equal(res[0].ok, true);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
});

test('حد التأخير من config بيتغيّر', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  await run(env, "INSERT INTO config (key, value) VALUES ('post_max_late_minutes','180') ON CONFLICT(key) DO UPDATE SET value='180'");
  const late = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await enqueuePost(env, 'متأخر ساعتين والحد ١٨٠', late);
  const res = await sendDue(env);
  assert.equal(res[0].ok, true, 'الحد ١٨٠ دقيقة فساعتين لسه مقبول');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
});
