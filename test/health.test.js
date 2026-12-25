// صحة التخزين: /health بيقول حالة الداتابيز، والمساعدات بترجّع نفس القيم القديمة
// حتى لما الداتابيز تقع — بس دلوقتي الخطأ بيتسجل بدل ما يختفي.
import test from 'node:test';
import assert from 'node:assert/strict';

import { all, dbStatus, defaultSettings, first, getSettings, run } from '../src/store.js';
import { makeEnv, uniqueChat } from './fake.js';

test('/health بيرجّع حالة التوكن والتخزين وصحة الداتابيز', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.bot, 'HamyGroupBot');
  assert.equal(body.storage, true);
  assert.equal(body.db.ok, true, 'داتابيز سليمة = مفيش أخطاء');
  assert.equal(body.db.errors, 0);
  assert.ok(body.db.ops > 0, 'الفحص نفسه بيعدّ عملياته');
});

test('داتابيز واقعة: نفس القيم الفاضية القديمة، والخطأ بيتسجل بدل ما يختفي', async () => {
  const { env } = makeEnv();
  const before = dbStatus().errors;
  env.DB = {
    prepare() {
      throw new Error('D1_ERROR: network unavailable');
    },
  };
  assert.equal(await first(env, 'SELECT 1'), null);
  assert.deepEqual(await all(env, 'SELECT 1'), []);
  assert.equal(await run(env, 'UPDATE members SET points = 0'), false);

  const after = dbStatus();
  assert.ok(after.errors > before, 'كل فشل بيتحسب');
  assert.match(after.last_error, /network unavailable/);
  assert.match(after.last_op, /^run: UPDATE members/);
});

test('الجروب بيفضل شغال على الإعدادات الافتراضية لو الداتابيز وقعت', async () => {
  const { env } = makeEnv();
  env.DB = {
    prepare() {
      throw new Error('D1_ERROR: timeout');
    },
  };
  const settings = await getSettings(env, uniqueChat());
  assert.deepEqual(settings.locks, defaultSettings().locks);
  assert.equal(settings.games.enabled, true);
});

// ---------- /health بيقول كمان: الكرون لسه بيشتغل؟ وتيليجرام لسه بيوصّل هنا؟ ----------

test('/health بيقول نبض الكرون وحالة الـwebhook من غير ما يقلب الدنيا', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.cron.ok, null, 'لسه مفيش نبض مسجّل = مش بنحكم');
  assert.equal(body.cron.last_at, null);
  assert.equal(body.webhook.ok, true);
  assert.equal(body.webhook.matches, true, 'العنوان المسجّل هو نفس عنوان الوركر');
  assert.deepEqual(body.warn, [], 'كله تمام = مفيش تحذيرات');
  assert.equal(body.ok, true, 'الحقل القديم زي ما هو');
});

test('كرون واقف من ٤٠ دقيقة وويب هوك على عنوان تاني: /health بيحذّر', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const old = new Date(Date.now() - 40 * 60 * 1000).toISOString();
  await run(env, "INSERT INTO config (key, value) VALUES ('cron:last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [old]);
  globalThis.__hookUrl = 'https://elsewhere.test/';
  try {
    const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
    assert.equal(body.cron.ok, false);
    assert.ok(body.cron.age_seconds >= 2400, 'العمر بالثواني');
    assert.equal(body.webhook.matches, false);
    assert.ok(body.warn.includes('cron_stale'));
    assert.ok(body.warn.includes('webhook_url'));
  } finally {
    delete globalThis.__hookUrl;
  }
});

test('الكرون بيسجّل نبضه في D1 كل دورة', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const waited = [];
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-25T12:00:00Z'), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited.push(p),
  });
  await Promise.allSettled(waited);
  const row = await first(env, "SELECT value FROM config WHERE key = 'cron:last'");
  assert.equal(row.value, '2026-12-25T12:00:00.000Z', 'النبض مكتوب في D1 مش في الذاكرة');
});
