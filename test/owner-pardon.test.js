// 2027-01-01 · شكوى محمد: رسالته اتمسحت في «Out of Office» مع إن القفل ممنوع ييجي عليه.
// القفل كان بيستثني صاحب البوت، لكن **العقوبة** (كلمة ممنوعة · لينك · تكرار) مكانتش
// بتستثني حد. الاختبارات دي بتقفل البابين.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 8368500979; // آيدي محمد الحقيقي — موجود في OWNER_USER_IDS كمان
let seq = 11000;

async function say(env, chat, text, from, extra = {}) {
  seq += 1;
  return handleUpdate(env, {
    update_id: seq,
    message: {
      message_id: seq, date: 1,
      chat: { id: chat, type: 'supergroup', title: 'جروب' },
      from: { id: from, first_name: 'عضو' + from },
      text,
      ...extra,
    },
  });
}

async function lockWords(env, chat) {
  const s = await getSettings(env, chat);
  s.locks = { ...(s.locks || {}), words: true };
  await saveSettings(env, chat, s);
}

test('كلمة ممنوعة من صاحب البوت: رسالته متتمسحش', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', OWNER);
  await lockWords(env, chat);
  await say(env, chat, 'كلام فيه كلمه زي حقير', OWNER);
  const deletes = sent(calls, 'deleteMessage');
  assert.equal(deletes.length, 0, `اتمسحت رسالة المالك: ${JSON.stringify(deletes.map((d) => d.body))}`);
});

test('نفس الرسالة من عضو عادي: بتتمسح زي الأول', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', OWNER);
  await lockWords(env, chat);
  await say(env, chat, 'كلام فيه كلمه زي حقير', 4242);
  const deletes = sent(calls, 'deleteMessage');
  assert.equal(deletes.length, 1, 'رسالة العضو العادي المفروض تتمسح');
});

test('مشرف في الجروب: رسالته متتمسحش برضه', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [777] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', OWNER);
  await lockWords(env, chat);
  await say(env, chat, 'كلام فيه كلمه زي حقير', 777);
  assert.equal(sent(calls, 'deleteMessage').length, 0, 'اتمسحت رسالة مشرف');
});

test('حماية التعديل مش بتمسح رسالة صاحب البوت', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', OWNER);
  const { saveSettings, getSettings, defaultExtras } = await import('../src/store.js');
  const s = await getSettings(env, chat);
  s.extras = { ...(s.extras || {}), edit_guard: { enabled: true, owner_notice: false } };
  await saveSettings(env, chat, s);
  const { onEdit } = await import('../src/winda.js');
  const edited = { message_id: 55, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: OWNER, first_name: 'محمد' }, text: 'شوف اللينك ده https://example.com', edit_date: 2 };
  const handled = await onEdit(env, edited, await getSettings(env, chat));
  assert.equal(handled, false, 'اتعاملت معاها كأنها مخالفة');
  assert.equal(sent(calls, 'deleteMessage').length, 0, 'اتمسحت رسالة المالك');
});
