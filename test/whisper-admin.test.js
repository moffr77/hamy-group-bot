// 2026-12-29 · شاشة الهمسات لصاحب البوت بس: الزرار مبيظهرش لغيره، والـcallback بيترفض.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleCallback, panelKeyboard } from '../src/features.js';

const OWNER = 8368500979, ADMIN = 2, MEMBER = 21;
let n = 0;

test('الزرار بيظهر لصاحب البوت بس', () => {
  assert.match(JSON.stringify(panelKeyboard({}, { owner: true })), /wa:0/);
  assert.doesNotMatch(JSON.stringify(panelKeyboard({}, { owner: false })), /wa:0/);
});

test('صاحب البوت يفتح الشاشة، والأدمن التاني والعضو بيترفضوا', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const press = async (uid) => {
    const before = calls.length;
    await handleCallback(env, { id: 'x' + (++n), data: 'wa:0', from: { id: uid, first_name: 'u' }, message: { message_id: 5, chat: { id: chat, type: 'supergroup' } } });
    return calls.slice(before);
  };
  const isScreen = (c) => ['sendMessage', 'editMessageText'].includes(c.method) && /همسات الجروب/.test(String(c.body.text || ''));
  const ownerOut = await press(OWNER);
  assert.ok(ownerOut.some(isScreen), 'صاحب البوت مفتحش الشاشة');
  for (const uid of [ADMIN, MEMBER]) {
    const out = await press(uid);
    assert.ok(!out.some(isScreen), `العضو ${uid} شاف الشاشة`);
    assert.ok(out.some((c) => c.method === 'answerCallbackQuery'), 'مفيش رد رفض');
  }
});
