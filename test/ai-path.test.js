// 2026-12-31 · قرار main: التحية بتروح للموديل، ومفيش سطر جاهز بيرد بدل الموديل.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reactTo } from '../src/persona.js';
import { isIdentityQuestion, identityLine } from '../src/ai.js';
import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';

test('التحية مش بتتقفل في persona — لازم توصل للموديل', () => {
  for (const g of ['السلام عليكم', 'ازيك', 'اخبارك ايه', 'صباح الخير', 'عامل ايه', 'هاي']) {
    assert.equal(reactTo(g), null, `«${g}» لسه بتترد محليًا`);
  }
});

test('الهوية معروفة محليًا: الاسم في الخاص بس', () => {
  assert.ok(isIdentityQuestion('انت مين؟'));
  assert.ok(isIdentityQuestion('مين اللي عملك'));
  assert.match(identityLine(true), /محمد/);
  assert.doesNotMatch(identityLine(false), /محمد/);
  assert.match(identityLine(false), /صاحب البوت/);
});

test('رسالة تحية في الخاص بتوصل لنداء الموديل فعلًا', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  env.GROQ_API_KEY = 'test-key';
  const chat = uniqueChat();
  const seen = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(typeof url === 'string' ? url : url?.url || '');
    if (u.includes('groq.com')) {
      seen.push(u);
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'أهلين يا صاحبى، عامل ايه النهاردة؟' } }] }) };
    }
    return real(url, init);
  };
  try {
    await handleUpdate(env, { update_id: 9, message: { message_id: 9, date: 1, chat: { id: chat, type: 'private', first_name: 'ت' }, from: { id: 1, first_name: 'محمد' }, text: 'السلام عليكم' } });
  } finally {
    globalThis.fetch = real;
  }
  assert.ok(seen.length >= 1, 'مفيش أي نداء للموديل على رسالة تحية');
});
