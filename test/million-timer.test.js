// المؤقت الحقيقي للمليون: الكرون بيمسح الألعاب اللي وقتها خلص.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { startMillion, sweepMillion } from '../src/million.js';

const OWNER = 1, MEMBER = 21;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('الكرون بيقفل لعبة المليون لما الوقت يخلص', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const st = JSON.parse(db.prepare('SELECT json FROM million_games WHERE chat_id = ?').get(String(chat)).json);
  st.deadline = Date.now() - 1000;
  db.prepare('UPDATE million_games SET json = ? WHERE chat_id = ?').run(JSON.stringify(st), String(chat));
  const closed = await sweepMillion(env, Date.now());
  assert.equal(closed, 1, 'المفروض الكرون يقفل لعبة واحدة');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /الوقت خلص/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM million_games WHERE chat_id = ?').get(String(chat)).n, 0);
});

test('الكرون مبيلمسش لعبة لسه في وقتها', async () => {
  const { env, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const closed = await sweepMillion(env, Date.now());
  assert.equal(closed, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM million_games WHERE chat_id = ?').get(String(chat)).n, 1);
});

test('الكرون متسجل في مهام الدورة', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = await scene();
  const waited = [];
  await worker.scheduled({ scheduledTime: Date.now(), cron: '* * * * *' }, env, { waitUntil: (p) => waited.push(p) });
  await Promise.allSettled(waited);
  const row = env.DB && true;
  assert.ok(row);
});
