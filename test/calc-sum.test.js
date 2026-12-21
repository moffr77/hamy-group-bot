// الحاسبة السريعة والتلخيص/الترجمة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { evaluate, calcReply, parseCalcCommand, formatNumber } from '../src/calc.js';
import { parseSummarizeCommand, sourceText, promptFor, summarizeReply, cleanSummary } from '../src/summarize.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, quoted) => msg(c, u, text, { reply_to_message: { message_id: 5, from: { id: ADMIN, first_name: 'u' + ADMIN }, text: quoted } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');

// ---------- الحاسبة ----------

test('الحاسبة: العمليات الأساسية والأقواس والأس', () => {
  assert.equal(evaluate('25*4+10').value, 110);
  assert.equal(evaluate('(12+8)/4').value, 5);
  assert.equal(evaluate('2^10').value, 1024);
  assert.equal(evaluate('2+3*4^2').value, 50);
  assert.equal(evaluate('-3+5').value, 2);
  assert.equal(evaluate('10/4').value, 2.5);
});

test('الحاسبة: أرقام عربي ورموز × ÷ والنسبة', () => {
  assert.equal(evaluate('١٢+٣').value, 15);
  assert.equal(evaluate('6×7').value, 42);
  assert.equal(evaluate('20÷4').value, 5);
  assert.equal(evaluate('15% من 200').value, 30);
  assert.equal(evaluate('25% من 80').value, 20);
});

test('الحاسبة: أخطاء مفهومة مش كراش', () => {
  assert.match(evaluate('10/0').error, /صفر/);
  assert.match(evaluate('').error, /اكتب العملية/);
  assert.match(evaluate('5+').error, /مش عارف|ناقصة/);
  assert.match(evaluate('abc').error, /أرقام|مفهومة/);
  assert.match(evaluate('5+*5').error, /مش عارف|ناقصة/);
});

test('الحاسبة: مش بتاخد كود ولا eval', () => {
  const out = evaluate('1+1; alert(1)');
  assert.ok(out.error, 'الرموز الغريبة بتترفض');
  assert.equal(evaluate('constructor').error !== undefined, true);
});

test('الحاسبة: شكل الأمر والرد', () => {
  assert.equal(parseCalcCommand('احسب 2+2'), '2+2');
  assert.equal(parseCalcCommand('احسبلي 7*8'), '7*8');
  assert.equal(parseCalcCommand('كلام عادي'), null);
  assert.match(calcReply('احسب 25*4+10'), /110/);
  assert.match(calcReply('احسب 10/4'), /2\.5/);
  assert.equal(formatNumber(2.5), '2.5');
  assert.equal(formatNumber(3), '3');
});

test('«احسب» في الجروب بيرد بالناتج', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'احسب 25*4+10'));
  assert.match(texts(calls, b), /110/);
});

test('«احسب» من غير عملية بيشرح', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'احسب'));
  assert.match(texts(calls, b), /اكتب العملية/);
});

// ---------- التلخيص والترجمة ----------

test('قراءة الأمر: لخص وترجم وترجم انجليزي', () => {
  assert.deepEqual(parseSummarizeCommand('لخص'), { kind: 'sum', rest: '' });
  assert.deepEqual(parseSummarizeCommand('لخص النص ده'), { kind: 'sum', rest: 'النص ده' });
  assert.equal(parseSummarizeCommand('ترجم').kind, 'tr-ar');
  assert.equal(parseSummarizeCommand('ترجم انجليزي').kind, 'tr-en');
  assert.equal(parseSummarizeCommand('كلام'), null);
});

test('مصدر النص: الرد الأول، وإلا اللي بعد الكلمة', () => {
  const withReply = { reply_to_message: { text: 'نص مردود عليه' } };
  assert.equal(sourceText(withReply, ''), 'نص مردود عليه');
  assert.equal(sourceText(withReply, 'نص مكتوب'), 'نص مكتوب');
  assert.equal(sourceText({}, 'نص'), 'نص');
});

test('البرومبت بيطلب عربي من غير مقدمة، والإنجليزي إنجليزي', () => {
  assert.match(promptFor('sum', 'نص'), /لخّص/);
  assert.match(promptFor('tr-ar', 'text'), /ترجم/);
  assert.match(promptFor('tr-en', 'نص'), /Translate/);
});

test('«لخص» من غير رد ولا نص: بيشرح إزاي', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'لخص'));
  assert.match(texts(calls, b), /ردّ على الرسالة/);
});

test('«لخص» على نص قصير: بيقول قصير بدل ما يبعت للـAI', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'لخص قصير'));
  assert.match(texts(calls, b), /قصير/);
});

test('«لخص» لما الـAI يفشل: بيقول فشل بصراحة', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  const long = 'النص ده طويل ومفيد وفيه كلام كتير عن الامتحانات والمراجعة النهائية للطلبة.';
  await handleUpdate(env, reply(chat, MEMBER, 'لخص', long));
  assert.match(texts(calls, b), /مش قادر ألخص/);
});

test('cleanSummary: بيشيل اعتذار الموديل والسطور اللاتينية من رد عربي', () => {
  const raw = '- المراجعة النهائية\n- حل امتحانات قديمة\nSorry, I\'m out of context.';
  assert.equal(cleanSummary(raw, 'sum'), '- المراجعة النهائية\n- حل امتحانات قديمة');
  assert.equal(cleanSummary('Hello there', 'sum'), '', 'رد لاتيني في ملخص عربي بيترفض');
  assert.equal(cleanSummary('Hello there', 'tr-en'), 'Hello there', 'الترجمة الإنجليزية بتفضل');
  // ده نص حقيقي رجع من الموديل في التجربة الحية: الاعتذار كان ملزوق في آخر سطر
  const live = '- حل امتحانات السنين اللي فاتت أولاً \n- راجع الملخصات بعد كده \n- افطر فطار صحي قبل ما تبدأSorry, I’m out of context.';
  const out = cleanSummary(live, 'sum');
  assert.doesNotMatch(out, /Sorry|context/i, 'مفيش أثر للاعتذار');
  assert.match(out, /افطر فطار صحي قبل ما تبدأ/, 'آخر سطر عربي سليم');
});

test('«لخص» لما الـAI يرد: بيبعت الملخص فعلًا', async () => {
  const { env, chat, calls } = await setup();
  env.GROQ_API_KEY = 'test-key';
  const fakeFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('groq.com')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          choices: [{ message: { content: '- المراجعة النهائية أهم من الحفظ\n- حلّ امتحانات سنين فاتت\nSorry, I\'m out of context.' } }],
        }),
      };
    }
    return fakeFetch(url, init);
  };
  try {
    const b = calls.length;
    const long = 'النص ده طويل ومفيد وفيه كلام كتير عن الامتحانات والمراجعة النهائية وحل الامتحانات القديمة للطلبة.';
    await handleUpdate(env, reply(chat, MEMBER, 'لخص', long));
    const out = texts(calls, b);
    assert.match(out, /الملخص/, 'عنوان الملخص');
    assert.match(out, /المراجعة النهائية/, 'نص الملخص');
    assert.doesNotMatch(out, /Sorry|out of context/, 'اعتذار الموديل مش بيوصل للمستخدم');
  } finally {
    globalThis.fetch = fakeFetch;
  }
});

test('«ترجم» بيطلب ترجمة مش تلخيص', async () => {
  const env0 = makeEnv({ owner: OWNER });
  env0.env.GROQ_API_KEY = 'test-key';
  const message = { chat: { id: 1 }, from: { id: MEMBER }, text: 'ترجم', reply_to_message: { text: 'This is a long enough English sentence to translate.' } };
  const fakeFetch = globalThis.fetch;
  let sentPrompt = '';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('groq.com')) {
      sentPrompt = JSON.parse(init.body).messages.slice(-1)[0].content;
      return { ok: true, json: async () => ({ ok: true, choices: [{ message: { content: 'دي جملة إنجليزي طويلة كفاية للترجمة.' } }] }) };
    }
    return fakeFetch(url, init);
  };
  try {
    const out = await summarizeReply(env0.env, message, message.from);
    assert.match(out, /الترجمة/);
    assert.match(sentPrompt, /ترجم/);
  } finally {
    globalThis.fetch = fakeFetch;
  }
});
