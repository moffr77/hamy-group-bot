// 2026-12-31 · «يوت طاهر القلب نقي ذاكر لله» كان بيتمنع لأن «ذاكر» أمر مسجّل.
// الكلمات الشائعة في وسط الجملة ممنوع توقف البحث أو السؤال.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commandAllowed, commandInMiddle, WEAK_COMMANDS } from '../src/commands-registry.js';

test('اسم أغنية فيه كلمة أمر شائعة (ذاكر) مش بيتمنع', () => {
  const tokens = ['يوت', 'طاهر', 'القلب', 'نقي', 'ذاكر', 'لله'];
  assert.equal(commandAllowed(tokens, false), true);
  assert.equal(commandInMiddle(tokens), null);
});

test('كل الكلمات الشائعة بتتخطى في وسط الجملة', () => {
  for (const w of WEAK_COMMANDS) {
    assert.equal(commandInMiddle(['كلام', 'عادي', w, 'بعدها']), null, `«${w}» وقفت جملة`);
  }
});

test('الأمر الشائع لوحده لسه شغال في أول الرسالة', () => {
  assert.equal(commandAllowed(['ذاكر'], false), true);
  assert.equal(commandAllowed(['ذاكر', 'ساعتين'], false), true);
  assert.equal(commandAllowed(['توب'], false), true);
});

test('سطر الفشل في الجروب بيطلع مرة وبعدها بيسكت ١٠ دقايق', async () => {
  const { makeEnv, sent } = await import('./fake.js');
  const { maybeGroupFailureLine, GROUP_FAIL_LINE } = await import('../src/ai.js');
  const { env, calls } = makeEnv({ owner: 1 });
  const msg = { message_id: 11, date: 1, chat: { id: -100999, type: 'supergroup', title: 'اختبار' }, from: { id: 5, first_name: 'عضو' }, text: 'سؤال' };
  assert.equal(await maybeGroupFailureLine(env, msg, { error: 'deadline' }), true, 'أول فشل مبعتش سطر');
  const lines = sent(calls, 'sendMessage').map((c) => String(c.body.text || ''));
  assert.ok(lines.includes(GROUP_FAIL_LINE), `السطر مش موجود: ${JSON.stringify(lines)}`);
  assert.equal(await maybeGroupFailureLine(env, msg, { error: 'deadline' }), false, 'كرر السطر قبل ١٠ دقايق');
});
