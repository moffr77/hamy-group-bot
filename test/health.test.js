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
