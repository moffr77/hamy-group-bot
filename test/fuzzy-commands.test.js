// ٢ يناير: غلطة حرف واحد في الأمر مايخليش البوت يسكت — «فزورا» = «فزوره».
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { fuzzyCommandAtStart } from '../src/commands-registry.js';

let n = 0;
const msg = (c, u, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'جروب' }, from: { id: u, first_name: 'عضو' }, text } });

test('غلطة حرف واحد بتتصحح لأقرب أمر مسجّل', () => {
  assert.equal(fuzzyCommandAtStart(['فزورا'])?.text, 'فزوره');
  assert.equal(fuzzyCommandAtStart(['المشنقا'])?.text, 'المشنقه');
});

test('الكلام العادي مايتحولش لأمر', () => {
  for (const w of ['كويس', 'كلام', 'كلام عادي', 'النهاردة يوم طويل']) assert.equal(fuzzyCommandAtStart(w.split(' ')), null, w);
});

test('«فزورا» في الجروب بتفتح الفزورة فعلًا', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  const b = calls.length;
  await handleUpdate(env, msg(chat, 21, 'فزورا'));
  const out = sent(calls.slice(b), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).map((c) => String(c.body.text || ''));
  assert.ok(out.some((t) => t.includes('الفزوره')), JSON.stringify(out));
});
