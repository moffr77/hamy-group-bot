// استفتاء حقيقي في تيليجرام + حسابات الطلبة وعدّاد الامتحانات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { handlePrivate } from '../src/features.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { parsePoll } from '../src/poll.js';
import { gradeMath, parseExamCommand, parseExamDate, daysUntil, examsText, cairoToday } from '../src/school.js';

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

// ---------- النسبة والمجموع ----------

test('نسبة: 45 من 60 = 75٪', () => {
  assert.match(gradeMath('نسبه 45 من 60'), /75٪/);
  assert.match(gradeMath('نسبة ٤٥ من ٦٠'), /75٪/, 'الأرقام العربي بتتقرا');
  assert.match(gradeMath('نسبة 30 من 60'), /50٪/);
});

test('نسبة من صفر: رسالة واضحة مش كراش', () => {
  assert.match(gradeMath('نسبة 10 من 0'), /صفر/);
});

test('مجموع: بيجمع ويطلع المتوسط والعدد', () => {
  const out = gradeMath('مجموع 40 50 30');
  assert.match(out, /120/, 'المجموع');
  assert.match(out, /40/, 'المتوسط');
  assert.match(out, /3/, 'العدد');
  assert.match(gradeMath('درجاتي ١٠ ٢٠'), /30/);
});

test('كلام عادي مش حساب', () => {
  assert.equal(gradeMath('نسبة النجاح في الثانوية'), null);
  assert.equal(gradeMath('مجموع'), null);
});

test('النسبة في الخاص كمان', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  await handlePrivate(env, { chat: { id: OWNER, type: 'private' }, from: { id: OWNER, first_name: 'محمد' }, text: 'نسبة 30 من 60' });
  assert.match(texts(calls, 0), /50٪/);
});

// ---------- الامتحانات ----------

test('parseExamDate: صيغ التاريخ المختلفة', () => {
  const today = '2026-12-22';
  assert.equal(parseExamDate('15/1', today), '2027-01-15', 'عدّى يناير السنه دي فالسنة الجاية');
  assert.equal(parseExamDate('25/12', today), '2026-12-25');
  assert.equal(parseExamDate('15-1-2027', today), '2027-01-15');
  assert.equal(parseExamDate('2027/1/15', today), '2027-01-15');
  assert.equal(parseExamDate('١٥/١', today), '2027-01-15', 'أرقام عربي');
  assert.equal(parseExamDate('كلام'), null);
});

test('daysUntil: بيحسب الأيام صح', () => {
  assert.equal(daysUntil('2026-12-25', '2026-12-22'), 3);
  assert.equal(daysUntil('2026-12-22', '2026-12-22'), 0);
  assert.equal(daysUntil('2026-12-20', '2026-12-22'), -2);
});

test('parseExamCommand: اسم المادة والتاريخ', () => {
  const ex = parseExamCommand('امتحان رياضة 15/1', '2026-12-22');
  assert.deepEqual(ex, { name: 'رياضة', date: '2027-01-15' });
  assert.ok(parseExamCommand('امتحان رياضة', '2026-12-22').error, 'من غير تاريخ');
  assert.equal(parseExamCommand('امتحانات', '2026-12-22'), null);
});

test('«امتحان …» بيتسجل في الجروب و«الامتحانات» بتعرضه بالأيام', async () => {
  const { env, chat, calls } = await setup();
  const today = cairoToday();
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 5 * 86400000).toISOString().slice(0, 10);
  const [, mm, dd] = soon.split('-');
  let b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, `امتحان فيزياء ${Number(dd)}/${Number(mm)}`));
  assert.match(texts(calls, b), /سجّلت/);
  const stored = (await getSettings(env, chat)).exams;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].name, 'فيزياء');
  assert.equal(stored[0].date, soon);

  b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'الامتحانات'));
  assert.match(texts(calls, b), /فيزياء/);
  assert.match(texts(calls, b), /5/, 'باقي ٥ أيام');
});

test('نفس المادة بتتحدّث بدل ما تتكرر', async () => {
  const { env, chat } = await setup();
  await handleUpdate(env, msg(chat, ADMIN, 'امتحان كيمياء 10/3'));
  await handleUpdate(env, msg(chat, ADMIN, 'امتحان كيمياء 12/3'));
  const stored = (await getSettings(env, chat)).exams;
  assert.equal(stored.length, 1);
  assert.match(stored[0].date, /-03-12$/);
});

test('مفيش امتحانات: رسالة بتقول إزاي يضيف', async () => {
  assert.match(examsText([]), /امتحان رياضة 15\/1/);
});

test('ليستة الجروب اسمها «امتحانات الجروب» والرد بيسجّلها كامتحان جروب', async () => {
  const { env, chat, calls } = await setup();
  let b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'امتحان رياضة 15/1'));
  assert.match(texts(calls, b), /امتحان الجروب/, 'الرد بيوضّح إنه امتحان الجروب');

  b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'الامتحانات'));
  assert.match(texts(calls, b), /امتحانات الجروب/, 'عنوان الليستة باسم الجروب');
  assert.doesNotMatch(texts(calls, b), /امتحاناتنا/, 'مش بيتقال إنها امتحاناتي');

  // الخاص بيفضل زي ما هو: مش امتحانات جروب
  assert.match(examsText([{ name: 'رياضة', date: '2027-01-15' }], '2026-12-22'), /امتحاناتنا/);
  assert.doesNotMatch(examsText([{ name: 'رياضة', date: '2027-01-15' }], '2026-12-22'), /الجروب/);
});
