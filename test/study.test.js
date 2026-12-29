// «ذاكر» — جلسة مذاكرة مع الجروب + مذاكرتي + توب المذاكرة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { parseMinutes, startStudy, joinStudy, studyTick, studyTop } from '../src/study.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const say = (env, chat, text, uid = MEMBER) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' + uid }, text } });

test('تحليل المدة: ذاكر = ٥٠ · ذاكر 25 · ذاكر ساعه = ٦٠ · نص ساعه = ٣٠', () => {
  assert.equal(parseMinutes('ذاكر'), 50);
  assert.equal(parseMinutes('ذاكر 25'), 25);
  assert.equal(parseMinutes('ذاكر ٢٥'), 25);
  assert.equal(parseMinutes('ذاكر ساعه'), 60);
  assert.equal(parseMinutes('ذاكر نص ساعه'), 30);
  assert.equal(parseMinutes('ذاكر 500'), 180);
  assert.equal(parseMinutes('ازيك'), null);
});

test('جلسة مذاكرة: رسالة البداية فيها المدة والزرارين', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'ذاكر 50');
  const text = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(text, /جلسة مذاكرة — 50 دقيقه/);
  assert.match(text, /معايا/);
});

test('معايا بتسجل العضو، والكرون بينادي لما الوقت يخلص ويحسب نقاط', async () => {
  const { env, calls, db, chat } = await scene();
  await say(env, chat, 'ذاكر 50');
  await say(env, chat, 'معايا');
  const people = db.prepare('SELECT COUNT(*) AS n FROM study_people WHERE chat_id = ?').get(String(chat));
  assert.equal(people.n, 1);
  // نقدّم الوقت
  db.prepare('UPDATE study_sessions SET ends_at = ? WHERE chat_id = ?').run(new Date(Date.now() - 1000).toISOString(), String(chat));
  const closed = await studyTick(env, Date.now());
  assert.equal(closed, 1);
  const text = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(text, /خلصت الـ50 دقيقه/);
  const log = db.prepare('SELECT COUNT(*) AS n FROM study_log WHERE chat_id = ?').get(String(chat));
  assert.equal(log.n, 1);
  const pts = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(String(chat), MEMBER);
  assert.ok(Number(pts?.points) >= 2, 'النقط اتزودت');
});

test('مذاكرتي بتوري السجل، وتوب المذاكرة بيرتب', async () => {
  const { env, calls, db, chat } = await scene();
  await startStudy(env, chat, { id: MEMBER, first_name: 'محمد' }, 'ذاكر 30');
  await joinStudy(env, chat, { id: MEMBER, first_name: 'محمد' });
  db.prepare('UPDATE study_sessions SET ends_at = ? WHERE chat_id = ?').run(new Date(Date.now() - 1000).toISOString(), String(chat));
  await studyTick(env, Date.now());
  await say(env, chat, 'مذاكرتي');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /مجموع الوقت/);
  await studyTop(env, { chat: { id: chat }, from: { id: MEMBER } });
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /توب المذاكرة/);
});

test('جلسة شغالة: طلب جديد بيقول فاضل كام', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'ذاكر 50');
  await say(env, chat, 'ذاكر 20');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /فيه جلسة مذاكرة شغالة/);
});
