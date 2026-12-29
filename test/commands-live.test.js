// 2026-12-29 · محمد: كل أمر في السجل لازم يرد بحاجة — مفيش أمر مسجّل وبيسكت.
// التست ده بيلف على الـ٨٣ أمر كلهم وبيتأكد إن فيه رد (رسالة · كارت صورة · تعديل · توست).
import test from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY } from '../src/commands-registry.js';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

// أوامر مقصود إنها تسكت في الحالة دي (لو اتضافت واحدة، تتكتب هنا بالسبب).
const SILENT_BY_DESIGN = new Set([]);

test('كل الأوامر في السجل بترد فعلاً', async () => {
  const rows = [...REGISTRY.values()];
  assert.ok(rows.length >= 80, 'السجل صغير');
  const silent = [];
  let id = 0;
  for (const cmd of rows) {
    const { env, calls } = makeEnv({ owner: 1, admins: [] });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'جروب', 1);
    const before = calls.length;
    await handleUpdate(env, { update_id: (id += 1), message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: { id: 21, first_name: 'عضو' }, text: cmd.text } });
    const out = calls.slice(before).filter((c) => ['sendMessage', 'sendPhoto', 'editMessageText', 'answerCallbackQuery'].includes(c.method));
    if (!out.length && !SILENT_BY_DESIGN.has(cmd.text)) silent.push(cmd.text);
  }
  assert.deepEqual(silent, [], `أوامر مسجّلة وبتسكت: ${silent.join(' · ')}`);
});
