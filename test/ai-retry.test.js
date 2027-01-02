// 2026-12-31 · قرار main: محاولة تانية واحدة بس (٤٠٠ms) لو المزوّد فشل بخطأ شبكة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { askAi } from '../src/ai.js';

test('فشل شبكة مرة واحدة: المحاولة التانية بتنجح', async () => {
  const { env } = makeEnv({ owner: 1 });
  let n = 0;
  env.AI = { run: async () => { n += 1; if (n === 1) throw new Error('network'); return { response: 'تمام يا صاحبي' }; } };
  const out = await askAi(env, { text: 'قولي حاجة', until: Date.now() + 8000, maxProviders: 1 });
  assert.equal(out.ok, true, 'المحاولة التانية مشتغلتش');
  assert.match(String(out.text), /تمام/);
  assert.equal(n, 2, 'عدد المحاولات مش ٢ بالظبط');
});

test('فشل شبكة مرتين: مفيش محاولة تالتة', async () => {
  const { env } = makeEnv({ owner: 1 });
  let n = 0;
  env.AI = { run: async () => { n += 1; throw new Error('network'); } };
  const out = await askAi(env, { text: 'قولي حاجة تانية', until: Date.now() + 8000, maxProviders: 1 });
  assert.equal(out.ok, false);
  assert.equal(n, 2, 'زاد عن محاولتين');
});

// ٢ يناير: لما المهلة تكسب السباق، لازم نعرف مين كان بيحاول — مش tried:null.
test('trace بيتسجل: مين اتحاول وكام ثانية', async () => {
  const { env } = makeEnv({ owner: 1 });
  env.AI = { run: async () => { throw new Error('network'); } };
  const trace = { tried: [] };
  const out = await askAi(env, { text: 'سؤال للتتبع', until: Date.now() + 8000, maxProviders: 1, trace });
  assert.equal(out.ok, false);
  assert.ok(trace.tried.length >= 1, 'المحاولة اتسجلت في trace');
  assert.equal(trace.tried[0].name, 'workers');
  assert.equal(trace.tried[0].ok, false);
  assert.ok(typeof trace.tried[0].ms === 'number');
});

test('من غير trace: مفيش كسر', async () => {
  const { env } = makeEnv({ owner: 1 });
  env.AI = { run: async () => ({ response: 'تمام' }) };
  const out = await askAi(env, { text: 'سؤال عادي', until: Date.now() + 8000, maxProviders: 1 });
  assert.equal(out.ok, true);
});
