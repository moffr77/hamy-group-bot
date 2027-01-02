// عدّاد قراءات D1 لازم يعدّ كل استعلام — مش اللي بيعدّي من first/all/run بس.
// ٢ يناير: العدّاد قال ٢٧ ألف وCloudflare قالت ٦٠ ألف، فالتحذير البدري كان هيفوت.
import test from 'node:test';
import assert from 'node:assert/strict';
import { meterDb, rowsToday } from '../src/store.js';
import { makeEnv } from './fake.js';

test('meterDb بيعدّ الاستعلامات اللي بتتنادى على env.DB مباشرة', async () => {
  const { env } = makeEnv();
  const before = (await rowsToday(env)).live;
  // شيم بيرجّع meta.rows_read زي D1 الحقيقي (sqlite المحلي مش بيرجّعه)
  const stmt = () => ({
    bind() {
      return this;
    },
    all: async () => ({ results: [], meta: { rows_read: 7 } }),
    first: async () => ({ results: [], meta: { rows_read: 7 } }),
    run: async () => ({ success: true, meta: { rows_read: 7, changes: 1 } }),
  });
  env.DB = { prepare: stmt };
  meterDb(env);
  // استعلام مباشر زي botlog في كل رسالة — مش من first/all/run
  await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind('x').all();
  await env.DB.prepare('SELECT 1 AS x').first();
  const after = (await rowsToday(env)).live;
  assert.ok(after >= before + 14, `العدّاد زاد بالقراءتين (${before} → ${after})`);
});

test('meterDb مايكسرش السلسلة: bind ثم all وبيرجّع نفس النتيجة', async () => {
  const { env } = makeEnv();
  meterDb(env);
  const res = await env.DB.prepare('SELECT ? AS x').bind('قيمة').all();
  assert.equal(res.results[0].x, 'قيمة');
  const one = await env.DB.prepare('SELECT ? AS y').bind(7).first();
  assert.equal(one.y, 7);
  const w = await env.DB.prepare('INSERT OR REPLACE INTO state (key, value, updated_at) VALUES (?,?,?)').bind('m1', 'v', new Date().toISOString()).run();
  assert.equal(w.success ?? true, true);
});

test('meterDb بيتنادى مرتين من غير ما يلفّ مرتين', async () => {
  const { env } = makeEnv();
  meterDb(env);
  const wrapped = env.DB;
  meterDb(env);
  assert.equal(env.DB, wrapped, 'نفس الغلاف — مفيش تكرار');
});
