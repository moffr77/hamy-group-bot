// الترحيب والبوابة: العضو الجديد لازم يشوف الاتنين، وكل دخول بيتسجل في عدّاد.
import test from 'node:test';
import assert from 'node:assert/strict';

import { handleUpdate } from '../src/index.js';
import { getSettings, registerGroup, saveSettings } from '../src/store.js';
import { makeEnv, uniqueChat, sent } from './fake.js';

async function scene({ gate = false } = {}) {
  const { env, calls, db } = makeEnv({ owner: 1, admins: [42] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب الاختبار', 1);
  const st = await getSettings(env, chat);
  st.welcome = { enabled: true };
  st.gate = { enabled: gate };
  await saveSettings(env, chat, st);
  return { env, calls, db, chat };
}

const join = (env, chat, user) =>
  handleUpdate(env, {
    update_id: Math.floor(Math.random() * 1e6),
    message: { message_id: 5, chat: { id: chat, type: 'supergroup', title: 'جروب الاختبار' }, from: { id: user }, new_chat_members: [{ id: user, first_name: 'عضو' + user }] },
  });

test('دخول عضو جديد: ترحيب واحد وسطر واحد في عدّاد الترحيب', async () => {
  const { env, calls, db, chat } = await scene();
  await join(env, chat, 900);
  const texts = sent(calls, 'sendPhoto').map((c) => c.body.caption || '').concat(sent(calls, 'sendMessage').map((c) => c.body.text || ''));
  assert.ok(texts.some((t) => /نوّرت/.test(t)), 'الترحيب اتبعت');
  const row = db.prepare('SELECT kind, restricted FROM welcome_log WHERE chat_id = ? AND user_id = 900').get(chat);
  assert.equal(row?.kind, 'welcome');
  assert.equal(row?.restricted, 0, 'عضو عادي مش مكتم');
});

test('جروب فيه بوابة: العضو بياخد البوابة والترحيب مع بعض', async () => {
  const { env, calls, db, chat } = await scene({ gate: true });
  await join(env, chat, 901);
  const texts = sent(calls, 'sendMessage').map((c) => c.body.text || '');
  const captions = sent(calls, 'sendPhoto').map((c) => c.body.caption || '');
  const all = texts.concat(captions).join(' | ');
  assert.match(all, /قبل ما تكتب/, 'رسالة البوابة موجودة');
  assert.match(all, /نوّرت/, 'والترحيب كمان');
  const row = db.prepare('SELECT kind, restricted FROM welcome_log WHERE chat_id = ? AND user_id = 901').get(chat);
  assert.equal(row?.kind, 'gate');
  assert.equal(row?.restricted, 1, 'البوابة كتمته لحد ما يتحقق');
});

test('العدّاد بيعدّ الداخلين مش الرسايل', async () => {
  const { env, db, chat } = await scene();
  await join(env, chat, 902);
  await join(env, chat, 903);
  const n = db.prepare('SELECT COUNT(*) AS n FROM welcome_log WHERE chat_id = ?').get(chat).n;
  assert.equal(n, 2);
});
