// ٢ يناير: الستريم أكل ٩ ثواني من غير حرف واحد، والسلسلة ضربت مهلة.
// لازم أول حرف يجي بسرعة، وإلا نسيب المحاولة بدري.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { callGeminiStream } from '../src/ai.js';

test('ستريم بيسكت من غير أي حرف: بيتساب بدري مش بعد ٩ ثواني', async () => {
  const { env } = makeEnv();
  env.GEMINI_API_KEY_8 = 'test-key';
  env.GEMINI_FIRST_TOKEN_MS = '120';
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    body: {
      getReader() {
        return { read: () => new Promise(() => {}) }; // بيسكت للأبد
      },
    },
  });
  const t0 = Date.now();
  const res = await callGeminiStream(env, [{ role: 'user', content: 'قول حاجة' }], { until: Date.now() + 9000 });
  const took = Date.now() - t0;
  assert.equal(res.ok, false);
  assert.equal(res.error, 'stream_stall');
  assert.ok(took < 1500, `ساب المحاولة بدري (${took}ms)`);
  assert.equal(res.detail.stall, true);
});

test('ستريم بيرد بحرف واحد: بيكمّل عادي ومبيتسابش', async () => {
  const { env } = makeEnv();
  env.GEMINI_API_KEY_8 = 'test-key';
  env.GEMINI_FIRST_TOKEN_MS = '120';
  let sent = false;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    body: {
      getReader() {
        return {
          read: async () => {
            if (sent) return { done: true, value: undefined };
            sent = true;
            const line = 'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'تمام يا صاحبي.' }] } }] }) + '\n';
            return { done: false, value: new TextEncoder().encode(line) };
          },
        };
      },
    },
  });
  const res = await callGeminiStream(env, [{ role: 'user', content: 'قول حاجة' }], { until: Date.now() + 9000 });
  assert.equal(res.ok, true);
  assert.match(String(res.text), /تمام/);
});
