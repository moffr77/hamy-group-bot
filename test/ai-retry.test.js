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
