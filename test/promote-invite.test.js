// 2026-12-30 · «رفع مشرف» لعضو مش في الجروب: بدل ما تيليجرام يرجّع خطأ خام،
// البوت بيقول السبب بالاسم واسم الجروب وبيبعت لينك دعوة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 8368500979, STRANGER = 9254597365;
let n = 0;

test('رفع مشرف لعضو مش في الجروب: سبب واضح + لينك دعوة', async () => {
  const box = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'جروب الاختبار ده', OWNER);
  globalThis.__tgFailMethod = 'promoteChatMember';
  globalThis.__tgInvite = 'https://t.me/+TestInvite123';
  const before = box.calls.length;
  await handleUpdate(box.env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب الاختبار ده' }, from: { id: OWNER, first_name: 'محمد' }, text: `رفع مشرف ${STRANGER}` } });
  globalThis.__tgFailMethod = null;
  const texts = box.calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join('\n');
  assert.ok(!/CHAT_ADMIN_INVITE_REQUIRED/.test(texts), 'الخطأ الخام ظهر للمستخدم: ' + texts);
  assert.match(texts, /مش عضو/, 'السبب مش واضح: ' + texts);
  assert.match(texts, /TestInvite123/, 'مفيش لينك دعوة: ' + texts);
  assert.match(texts, /جروب الاختبار ده/, 'اسم الجروب مش مذكور: ' + texts);
});

test('فشل عادي (مش مشكلة عضوية) مايبعتش لينك', async () => {
  const box = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  globalThis.__tgFailMethod = 'promoteChatMember';
  globalThis.__tgFailReason = 'Bad Request: not enough rights to change chat member status';
  const before = box.calls.length;
  await handleUpdate(box.env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: OWNER, first_name: 'محمد' }, text: `رفع مشرف ${STRANGER}` } });
  globalThis.__tgFailMethod = null;
  globalThis.__tgFailReason = null;
  const texts = box.calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join('\n');
  assert.match(texts, /أدمن كفاية|صلاحية/, 'السبب مش واضح: ' + texts);
  assert.ok(!/TestInvite123/.test(texts), 'بعت لينك من غير داعي: ' + texts);
});
