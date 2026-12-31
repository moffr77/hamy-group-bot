// 2026-12-31 · قرار main: الذاكرة الطويلة تتبني من الأرشيف الدائم مش من آخر ٣٠ رسالة،
// والحقائق تتحفظ في جدول member_facts. الاختبار ده ٥٠ رسالة كاملة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { run, all, first } from '../src/store.js';
import { summarizeArchive, factsOf, profileOf } from '../src/ai.js';

const USER = 4242;
const CHAT = -100777;

async function scene() {
  const { env } = makeEnv({ owner: 1 });
  env.AI = {
    run: async () => ({
      response: '- بيشتغل مبرمج في الإسكندرية\n- بيدرس بايثون بالليل\n- بيحب القهوة',
    }),
  };
  return env;
}

test('٥٠ رسالة في الأرشيف: ملخص وحقائق في الجدول', async () => {
  const env = await scene();
  for (let i = 1; i <= 50; i += 1) {
    await run(env, 'INSERT INTO member_archive (user_id, chat_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
      USER, CHAT, i % 2 ? 'user' : 'assistant', `رسالة رقم ${i} عن شغلي ودراستي`, new Date().toISOString(),
    ]);
  }
  const res = await summarizeArchive(env, CHAT, USER);
  assert.equal(res.summarized, true, 'الملخص ما اتبناش من الأرشيف');
  const mem = await first(env, 'SELECT summary FROM ai_memory WHERE chat_id = ? AND user_id = ?', [CHAT, USER]);
  assert.ok(String(mem?.summary || '').trim().length > 0, 'مفيش ملخص محفوظ');
  const facts = await factsOf(env, USER);
  assert.match(facts, /مبرمج/, `مفيش حقائق في الجدول: ${facts}`);
  assert.match(facts, /بايثون/);
  const prof = await profileOf(env, USER);
  assert.match(prof, /الإسكندرية/, 'الحقائق مش ظاهرة في بروفايل العضو');
});

test('مفيش رسايل جديدة: مفيش إعادة تلخيص ولا تكرار حقائق', async () => {
  const env = await scene();
  for (let i = 1; i <= 25; i += 1) {
    await run(env, 'INSERT INTO member_archive (user_id, chat_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
      USER, CHAT, i % 2 ? 'user' : 'assistant', `كلام ${i}`, new Date().toISOString(),
    ]);
  }
  const firstRun = await summarizeArchive(env, CHAT, USER);
  assert.equal(firstRun.summarized, true);
  const count1 = (await first(env, 'SELECT COUNT(*) AS n FROM member_facts WHERE user_id = ?', [USER]))?.n;
  const second = await summarizeArchive(env, CHAT, USER);
  assert.equal(second.summarized, false, 'لخّص تاني من غير رسايل جديدة');
  const count2 = (await first(env, 'SELECT COUNT(*) AS n FROM member_facts WHERE user_id = ?', [USER]))?.n;
  assert.equal(count1, count2, 'الحقائق اتكررت');
});
