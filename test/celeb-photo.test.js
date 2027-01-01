// 2027-01-01 · دفعة «مشاهير»: اللعبة بقت بصورة حقيقية (زي ويندا)، والقايمة اتوسّعت.
// لو مفيش صورة لاسم، بنجرّب اللي بعده؛ ولو مفيش صور خالص، بننزل بالتلميح النصي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup, first } from '../src/store.js';
import { startCeleb, handleCeleb, HINTS } from '../src/celeb.js';

const OWNER = 1;

test('القايمة اتوسّعت ومفيش اسم متكرر', () => {
  assert.ok(HINTS.length >= 60, `القايمة ${HINTS.length} بس`);
  const names = HINTS.map((h) => h[1]);
  assert.equal(new Set(names).size, names.length, 'فيه اسم متكرر');
});

test('الصورة بتنزل مع الكابشن والقواعد', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const res = await startCeleb(env, chat);
  assert.equal(res.started, true);
  assert.equal(res.photo, true, 'منزلش صورة');
  const photo = sent(calls, 'sendPhoto').at(-1);
  assert.ok(photo, 'مفيش sendPhoto');
  const cap = String(photo.body.caption || '');
  assert.match(cap, /مشاهير/);
  assert.match(cap, /مين المشهور/, `الكابشن: ${cap.slice(0, 60)}`);
});

test('مفيش صور خالص: بتنزل بالتلميح النصي واللعبة تفضل شغالة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('wikipedia.org')) return { ok: false, status: 404, json: async () => null };
    return realFetch(url, init);
  };
  try {
    const res = await startCeleb(env, chat);
    assert.equal(res.started, true, 'اللعبة اتقفلت من غير صورة');
    assert.equal(res.photo, false);
    const msg = sent(calls, 'sendMessage').at(-1);
    assert.match(String(msg?.body?.text || ''), /مشاهير/, 'مفيش تلميح نصي');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('الإجابة الصح بتكسب نقطة والجولة اللي بعدها بتنزل', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const res = await startCeleb(env, chat, { index: 0 });
  const row = await first(env, 'SELECT name FROM celeb_games WHERE chat_id = ?', [String(chat)]);
  assert.equal(row?.name, res.name);
  const handled = await handleCeleb(env, { chat: { id: chat }, from: { id: 4242, first_name: 'سارة' }, text: String(row.name) });
  assert.equal(handled, true);
  const texts = sent(calls, 'sendMessage').map((c) => String(c.body.text || ''));
  assert.ok(texts.some((t) => /اجابه صح|إجابة صح/.test(t)), 'مفيش تأكيد إجابة صح');
});
