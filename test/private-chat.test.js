// 2026-12-31 · شكوى محمد على الخاص: الهوية محلية فورية، ومفيش قطع في نص الجملة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';

let n = 0;
const dm = (chat, uid, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'private', first_name: 'ت' }, from: { id: uid, first_name: 'محمد' }, text } });

test('«انت مين» و«مين عملك» بيردوا محليًا من غير موديل', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  for (const q of ['انت مين؟', 'مين عملك؟', 'مين اللي عملك', 'مين صاحب البوت؟']) {
    const b = calls.length;
    await handleUpdate(env, dm(chat, 1, q));
    const out = sent(calls.slice(b), 'sendMessage').map((c) => String(c.body.text || '')).join(' ');
    assert.match(out, /Cyborg/, `«${q}» ماردش بالهوية: ${out}`);
  }
});

test('في الجروب: الهوية من غير اسم محمد', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  const b = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: 2, first_name: 'عضو' }, text: 'انت مين؟' } });
  const out = sent(calls.slice(b), 'sendMessage').map((c) => String(c.body.text || '')).join(' ');
  assert.match(out, /Cyborg/);
  assert.doesNotMatch(out, /محمد/, 'اسم المالك ممنوع في الجروب');
});
