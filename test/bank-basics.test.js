// الأساس البنكي: تحويل · بقشيش · ممتلكاتي · توب الفلوس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { ensureAccount } from '../src/economy.js';

const OWNER = 1, A = 21, B = 22;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const st = await getSettings(env, chat);
  st.games = { ...(st.games || {}), enabled: true };
  await saveSettings(env, chat, st);
  return { env, calls, db, chat };
}
const say = (env, chat, text, uid = A, extra = {}) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' + uid }, text, ...extra } });
const replyTo = (uid) => ({ reply_to_message: { message_id: 900, from: { id: uid, first_name: 'عضو' + uid }, text: 'x', chat: { id: 0, type: 'supergroup' } } });
const cashOf = (db, chat, uid) => Number(db.prepare('SELECT cash FROM bank WHERE chat_id = ? AND user_id = ?').get(String(chat), uid)?.cash || 0);

test('تحويل: بيعمل خصم من المُرسِل وإضافة للمستقبل برسوم ٢٪', async () => {
  const { env, calls, db, chat } = await scene();
  await ensureAccount(env, chat, A);
  db.prepare('UPDATE bank SET cash = 1000 WHERE chat_id = ? AND user_id = ?').run(String(chat), A);
  await say(env, chat, 'تحويل 500', A, replyTo(B));
  assert.equal(cashOf(db, chat, A), 1000 - 500 - 10);
  assert.equal(cashOf(db, chat, B), 500);
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /حوّل/);
});

test('تحويل من غير رد بيقول لازم رد', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'تحويل 100', A);
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /رد على اللي هتحوّل له/);
});

test('تحويل أكتر من الرصيد بيترفض', async () => {
  const { env, calls, db, chat } = await scene();
  await ensureAccount(env, chat, A);
  db.prepare('UPDATE bank SET cash = 50 WHERE chat_id = ? AND user_id = ?').run(String(chat), A);
  await say(env, chat, 'تحويل 500', A, replyTo(B));
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /مش كفاية/);
  assert.equal(cashOf(db, chat, B), 0);
});

test('بقشيش: من غير رسوم', async () => {
  const { env, calls, db, chat } = await scene();
  await ensureAccount(env, chat, A);
  db.prepare('UPDATE bank SET cash = 300 WHERE chat_id = ? AND user_id = ?').run(String(chat), A);
  await say(env, chat, 'بقشيش 100', A, replyTo(B));
  assert.equal(cashOf(db, chat, A), 200);
  assert.equal(cashOf(db, chat, B), 100);
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /بقشيش/);
});

test('ممتلكاتي: فاضي في الأول وبيوري العقارات بعد الشراء', async () => {
  const { env, calls, db, chat } = await scene();
  await say(env, chat, 'ممتلكاتي');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /مفيش عقارات/);
  db.prepare('INSERT OR REPLACE INTO bank_props (chat_id, user_id, prop, last_rent, bought_at) VALUES (?, ?, ?, ?, ?)').run(String(chat), A, 'koshk', new Date().toISOString(), new Date().toISOString());
  await say(env, chat, 'ممتلكاتي');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /ممتلكاتك/);
});

test('توب الفلوس بيرتب بالأغنى', async () => {
  const { env, calls, db, chat } = await scene();
  await ensureAccount(env, chat, A);
  await ensureAccount(env, chat, B);
  db.prepare('UPDATE bank SET cash = 5000 WHERE chat_id = ? AND user_id = ?').run(String(chat), B);
  await say(env, chat, 'توب الفلوس', A);
  const text = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(text, /توب الفلوس/);
  assert.match(text, /5,000|5000/);
});
