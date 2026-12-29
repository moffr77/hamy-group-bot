// «تحدي المعلومات» — ١٠ أسئلة بالترتيب وصعوبة متزايدة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { QUIZ, difficulty, questionCard, startInfoQuiz, infoQuizCallback } from '../src/infoquiz.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('البنك: ١٠ أسئلة وكل سؤال ليه ٤ اختيارات والإجابة بينهم', () => {
  assert.equal(QUIZ.length, 10);
  for (const [q, answer, options] of QUIZ) {
    assert.equal(options.length, 4, q);
    assert.ok(options.includes(answer), `الإجابة الصح مش في الاختيارات: ${q}`);
  }
});

test('سلم الصعوبة: ١-٣ سهل · ٤-٦ متوسط · ٧-٨ صعب · ٩-١٠ صعب جدا', () => {
  assert.equal(difficulty(0), '🟢 سهل');
  assert.equal(difficulty(2), '🟢 سهل');
  assert.equal(difficulty(3), '🟡 متوسط');
  assert.equal(difficulty(5), '🟡 متوسط');
  assert.equal(difficulty(6), '🟠 صعب');
  assert.equal(difficulty(7), '🟠 صعب');
  assert.equal(difficulty(8), '🔴 صعب جدا');
  assert.equal(difficulty(9), '🔴 صعب جدا');
});

test('كارت السؤال فيه العنوان والصعوبة والاختيارات المرقمة', () => {
  const card = questionCard(0, 0);
  assert.match(card, /تحدي المعلومات · 1 من 10 · 🟢 سهل/);
  assert.match(card, /ما الشهر الهجري/);
  assert.match(card, /١ — /);
  assert.match(card, /٤ — /);
});

test('اللعب: صح بيزود النتيجة والكارت بيتقدم، والنهاية فيها النتيجة', async () => {
  const { env, calls, db, chat } = await scene();
  await startInfoQuiz(env, chat, { id: MEMBER, first_name: 'محمد' });
  const row = db.prepare('SELECT idx FROM info_games WHERE chat_id = ?').get(String(chat));
  assert.equal(row.idx, 0);
  // نجاوب كل الأسئلة صح
  for (let i = 0; i < QUIZ.length; i += 1) {
    const correct = QUIZ[i][2].indexOf(QUIZ[i][1]);
    await infoQuizCallback(env, {
      id: 'cb' + i,
      data: `iq:${i}:${correct}`,
      from: { id: MEMBER, first_name: 'محمد' },
      message: { message_id: 500, chat: { id: chat } },
    });
  }
  const edits = sent(calls, 'editMessageText');
  const last = String(edits.at(-1).body.text);
  assert.match(last, /خلص التحدي/);
  assert.match(last, /10 من 10/);
  assert.match(last, /عبقري رسمي/);
  const kb = edits.at(-1).body.reply_markup.inline_keyboard.flat();
  assert.deepEqual(kb.map((b) => b.text), ['تاني', 'ضيفني لجروبك واكسب لحد 2 مليون']);
});

test('الغلط مبيزودش النتيجة والصح بيظهر في الكارت اللي بعده', async () => {
  const { env, calls, db, chat } = await scene();
  await startInfoQuiz(env, chat, { id: MEMBER, first_name: 'محمد' });
  const wrong = QUIZ[0][2].indexOf(QUIZ[0][1]) === 0 ? 1 : 0;
  await infoQuizCallback(env, {
    id: 'cb', data: `iq:0:${wrong}`, from: { id: MEMBER, first_name: 'محمد' },
    message: { message_id: 501, chat: { id: chat } },
  });
  const row = db.prepare('SELECT idx, score FROM info_games WHERE chat_id = ?').get(String(chat));
  assert.equal(row.idx, 1);
  assert.equal(row.score, 0);
  assert.match(String(sent(calls, 'editMessageText').at(-1).body.text), /غلط — الصح: شوال/);
});

test('أمر «تحدي المعلومات» بيبدأ التحدي في الجروب', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'u' }, text: 'تحدي المعلومات' },
  });
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /تحدي المعلومات · 1 من 10/);
});
