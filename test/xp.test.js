import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup, getSettings, first } from '../src/store.js';
import { awardMessageXp } from '../src/extra.js';

test('XP من الرسايل: نقطة واحدة، والسقف اليومي بيوقف', async () => {
  const { env } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const settings = await getSettings(env, chat);
  const s = { ...settings, xp: { per_message: 1, daily_cap: 2, cooldown_sec: 0 } };
  const user = { id: 501, first_name: 'سارة' };
  const a = await awardMessageXp(env, chat, user, s);
  const b = await awardMessageXp(env, chat, user, s);
  const c = await awardMessageXp(env, chat, user, s);
  assert.ok(a && b, 'أول اتنين عدّوا');
  assert.equal(c, null, 'التالت اتوقف عند السقف');
  const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, 501]);
  assert.equal(Number(row.points), 2, 'نقطتين بس');
});

test('XP من الرسايل: الكولداون بيمنع التكرار السريع', async () => {
  const { env } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const settings = await getSettings(env, chat);
  const s = { ...settings, xp: { per_message: 1, daily_cap: 10, cooldown_sec: 60 } };
  const user = { id: 601, first_name: 'أحمد' };
  const first1 = await awardMessageXp(env, chat, user, s);
  const second = await awardMessageXp(env, chat, user, s);
  assert.ok(first1, 'الأولى عدّت');
  assert.equal(second, null, 'التانية في نفس الثانية اتلغت');
});
