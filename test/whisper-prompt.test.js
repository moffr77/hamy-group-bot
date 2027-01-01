// 2027-01-01 · برومبت الهمسة كان بيفضل في الجروب للأبد: الدالة اللي بتمسحه
// (sweepWhisperPrompts) كانت موجودة ومحدش بيناديها، والبرومبت نفسه مكانش بيتشال
// غير لما العضو يدوس الزرار. الاختبارات دي بتقفل الاتنين.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeEnv, sent } from './fake.js';
import { run, first } from '../src/store.js';
import { sweepWhisperPrompts } from '../src/features.js';

const CHAT = -100999;

test('رسالة مؤقتة عدّى معادها: بتتمسح والسطر بيتشال', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
    `wdel:${CHAT}:777`, String(Date.now() - 1000), new Date().toISOString(),
  ]);
  const res = await sweepWhisperPrompts(env, Date.now());
  assert.equal(res.removed, 1, `متشالتش: ${JSON.stringify(res)}`);
  const left = await first(env, 'SELECT value FROM state WHERE key = ?', [`wdel:${CHAT}:777`]);
  assert.ok(!left, 'السطر فضل في state');
  const del = sent(calls, 'deleteMessage').at(-1);
  assert.equal(String(del.body.message_id), '777');
});

test('رسالة مؤقتة لسه في مهلتها: متلمسهاش', async () => {
  const { env } = makeEnv({ owner: 1 });
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
    `wdel:${CHAT}:778`, String(Date.now() + 20000), new Date().toISOString(),
  ]);
  const res = await sweepWhisperPrompts(env, Date.now());
  assert.equal(res.removed, 0);
  const still = await first(env, 'SELECT value FROM state WHERE key = ?', [`wdel:${CHAT}:778`]);
  assert.ok(still, 'شال رسالة لسه في مهلتها');
});

test('برومبت همسة توكنه خلص: بيتشال من الجروب والسطر يتمسح', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const expired = JSON.stringify({ chat: CHAT, from: 11, to: 22, to_name: 'سارة', id: 'w1', mid: 555, exp: Date.now() - 60000 });
  const valid = JSON.stringify({ chat: CHAT, from: 11, to: 22, to_name: 'سارة', id: 'w2', mid: 556, exp: Date.now() + 600000 });
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [`wtok:old`, expired, new Date().toISOString()]);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [`wtok:new`, valid, new Date().toISOString()]);
  const res = await sweepWhisperPrompts(env, Date.now());
  assert.equal(res.prompts, 1, `ممسحش برومبت: ${JSON.stringify(res)}`);
  const del = sent(calls, 'deleteMessage').at(-1);
  assert.equal(String(del.body.message_id), '555', 'مسح البرومبت الغلط');
  assert.ok(!(await first(env, 'SELECT value FROM state WHERE key = ?', ['wtok:old'])), 'توكن خلص فضل في state');
  assert.ok(await first(env, 'SELECT value FROM state WHERE key = ?', ['wtok:new']), 'مسح توكن لسه شغال');
});

test('الكرون بينادي المسح كل دقيقة (المهمة مش معلّقة)', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../src/index.js', import.meta.url)), 'utf8');
  assert.match(src, /cronTask\(env, 'whisper_prompt', sweepWhisperPrompts\(env\)\)/, 'المهمة مش مجدولة');
});
