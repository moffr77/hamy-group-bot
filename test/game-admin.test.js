// لعبة شغالة ما تمنعش الأوامر الإدارية: الأدمن لازم يقفل/ينذر حتى وهو في نص لعبة.
import test from 'node:test';
import assert from 'node:assert/strict';

import { handleUpdate } from '../src/index.js';
import { getSettings, registerGroup, saveSettings } from '../src/store.js';
import { makeEnv, uniqueChat, sent } from './fake.js';

const ADMIN = 42;
const MEMBER = 100;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: 1, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب', 1);
  const st = await getSettings(env, chat);
  st.games = { enabled: true };
  await saveSettings(env, chat, st);
  const say = async (from, text, extra = {}) => {
    const before = sent(calls, 'sendMessage').length;
    await handleUpdate(env, {
      update_id: Math.floor(Math.random() * 1e6),
      message: { message_id: Math.floor(Math.random() * 1e6), chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: { id: from, first_name: 'عضو' + from }, text, ...extra },
    });
    return sent(calls, 'sendMessage').slice(before).map((c) => c.body.text || '');
  };
  return { env, calls, db, chat, say };
}

test('الأدمن يقفل الروابط وهو في نص لعبة شغالة', async () => {
  const { env, chat, say } = await scene();
  await say(MEMBER, 'المشنقه');
  const out = (await say(ADMIN, 'قفل الروابط')).join(' | ');
  assert.match(out, /قفلت الروابط/, 'رد القفل هو اللي بيظهر، مش رسالة اللعبة');
  assert.equal((await getSettings(env, chat)).locks.links, true, 'القفل اتطبق فعلًا');
});

test('العضو العادي بيفضل ممنوع من أوامر الأدمن واللعبة شغالة', async () => {
  const { say } = await scene();
  await say(MEMBER, 'المشنقه');
  const out = (await say(MEMBER, 'قفل الصور')).join(' | ');
  // ٢٠٢٦-١٢-٢٩ · الأوامر بقت تتفحص قبل ردود اللعبة، فالرفض بيبان بدل تلميح «دوس على الأزرار».
  assert.match(out, /للأدمن|مش هتجاوز/, 'العضو مش أدمن، فبياخد رفض');
});

test('الإنذار بالرد بيعدّي واللعبة شغالة', async () => {
  const { db, chat, say, calls } = await scene();
  await say(MEMBER, 'المشنقه');
  const before = calls.length;
  await say(ADMIN, 'انذار', { reply_to_message: { message_id: 3, from: { id: MEMBER, first_name: 'عضو' } } });
  const texts = calls.slice(before).map((c) => String(c.body.text || c.body.caption || '')).join(' | ');
  assert.doesNotMatch(texts, /مش فاهم/, 'مش تلميح اللعبة');
  const row = db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  assert.equal(Number(row?.warnings) || 0, 1, 'الإنذار اتسجل فعلًا');
});
