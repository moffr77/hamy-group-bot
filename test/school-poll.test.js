// استفتاء حقيقي في تيليجرام (تصويت وكويز).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { handlePrivate } from '../src/features.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { parsePoll } from '../src/poll.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
let n = 0;
const msg = (c, u, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');

// ---------- قراءة أمر الاستفتاء ----------

test('parsePoll: تصويت عادي بخيارين', () => {
  const p = parsePoll('تصويت مين أحسن؟ | أحمد | محمود');
  assert.equal(p.kind, 'poll');
  assert.equal(p.question, 'مين أحسن؟');
  assert.deepEqual(p.options, ['أحمد', 'محمود']);
  assert.equal(p.correct, -1);
});

test('parsePoll: كويز بالنجمة على الإجابة الصح', () => {
  const p = parsePoll('كويز ٢+٢ كام؟ | ٤* | ٥ | ٦');
  assert.equal(p.kind, 'quiz');
  assert.equal(p.correct, 0);
  assert.deepEqual(p.options, ['٤', '٥', '٦'], 'النجمة بتتشال من الخيار');
});

test('parsePoll: كويز من غير نجمة بيترفض بدل ما البوت يخمّن', () => {
  const p = parsePoll('كويز ٢+٢ كام؟ | ٤ | ٥');
  assert.ok(p.error, 'لازم رسالة توضيح');
  assert.match(p.error, /الإجابة الصح/);
});

test('parsePoll: خيار واحد أو خيارات مكررة بيترفضوا', () => {
  assert.ok(parsePoll('تصويت سؤال؟ | خيار').error);
  assert.ok(parsePoll('تصويت سؤال؟ | نفس | نفس').error);
  assert.equal(parsePoll('كلام عادي'), null, 'مش أمر استفتاء');
});

// ---------- الاستفتاء في الجروب ----------

test('«تصويت» في الجروب بيعمل poll حقيقي في تيليجرام', async () => {
  const { env, chat, calls } = await setup();
  await handleUpdate(env, msg(chat, MEMBER, 'تصويت مين أحسن؟ | أحمد | محمود'));
  const polls = sent(calls, 'sendPoll');
  assert.equal(polls.length, 1);
  assert.equal(polls[0].body.question, 'مين أحسن؟');
  assert.deepEqual(polls[0].body.options, ['أحمد', 'محمود']);
  assert.equal(polls[0].body.type, undefined, 'تصويت عادي مش كويز');
  assert.equal(polls[0].body.is_anonymous, true);
});

test('«كويز» بيعمل poll نوعه quiz بالإجابة الصح', async () => {
  const { env, chat, calls } = await setup();
  await handleUpdate(env, msg(chat, MEMBER, 'كويز عاصمة مصر؟ | الجيزة | القاهرة* | أسوان'));
  const [poll] = sent(calls, 'sendPoll');
  assert.equal(poll.body.type, 'quiz');
  assert.equal(poll.body.correct_option_id, 1);
  assert.deepEqual(poll.body.options, ['الجيزة', 'القاهرة', 'أسوان']);
});

test('صيغة غلط: البوت بيشرح ومش بيبعت استفتاء', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'كويز سؤال من غير نجمة؟ | أ | ب'));
  assert.equal(sent(calls, 'sendPoll').length, 0);
  assert.match(texts(calls, b), /الإجابة الصح/);
});

test('لو تيليجرام رفض الاستفتاء، البوت بيقول الحقيقة', async () => {
  const { env, chat, calls } = await setup();
  globalThis.__fail = { sendPoll: 'Bad Request: poll options must be different' };
  try {
    const b = calls.length;
    await handleUpdate(env, msg(chat, MEMBER, 'تصويت سؤال؟ | أ | ب'));
    assert.match(texts(calls, b), /مش عارف أعمل الاستفتاء/);
  } finally {
    globalThis.__fail = null;
  }
});
