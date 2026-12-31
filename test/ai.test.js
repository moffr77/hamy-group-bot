import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { aiProvider, aiReady, askAi, cleanAiText, groupQuestion, aiRateOk, handleAiGroup } from '../src/ai.js';
import { setAiGroups } from '../src/ai-switch.js';

const OWNER = 1;
const MEMBER = 77;
let n = 0;
const msg = (chat, from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text, ...extra },
});
const m = (chat, from, text, extra = {}) => msg(chat, from, text, extra).message;
const dm = (from, text, extra = {}) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: from, type: 'private' }, from: { id: from, first_name: 'محمد' }, text, ...extra },
});

const stubAi = (env, reply) => {
  env.AI = { run: async () => ({ response: reply }) };
  return env;
};

async function scene(reply = 'أهلاً بيك يا غالي، تمام الحمد لله.') {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  stubAi(env, reply);
  // 2026-12-29 · محمد: الذكاء في الجروبات مقفول افتراضيًا — التستات دي بتقيس
  // المحرّك نفسه لما يتفتح، فبنفتحه هنا صريح.
  await setAiGroups(env, true);
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('المزوّد: الترتيب صح، وفيه مزوّد مجاني من غير مفتاح', () => {
  assert.equal(aiProvider({ AI: { run() {} }, POLLINATIONS_OFF: '1' }), 'workers');
  assert.equal(aiProvider({ GROQ_API_KEY: 'x', AI: { run() {} } }), 'groq');
  assert.equal(aiProvider({ GEMINI_API_KEY: 'x' }), 'gemini');
  // Pollinations مجاني من غير مفتاح — فهو متاح دايمًا إلا لو اتقفل
  // pollinations اتشال من السلسلة: حده المجاني بقى رد واحد كل 45 ثانية لكل شبكة
  assert.equal(aiProvider({}), null);
  assert.equal(aiReady({}), false);
});

test('التنضيف: مفيش Markdown ولا رموز غريبة ولا أكتر من إيموجي', () => {
  const raw = '**أهلاً** • ده *رد* فيه `كود` و [لينك](https://x.com) ورموز × ∆ € £ وتاني 🎉🎉🎉';
  const out = cleanAiText(raw);
  // الأقواس والشرطة و< > بقوا مسموحين (الكود محتاجهم)، والباقي لأ
  for (const bad of ['*', '•', '×', '∆', '€', '£', '`', 'https://']) {
    assert.equal(out.includes(bad), false, `الرمز ${bad} لسه موجود`);
  }
  const emoji = out.match(/\p{Extended_Pictographic}/gu) || [];
  assert.equal(emoji.length, 1);
  assert.match(out, /أهلاً/);
});

test('التنضيف: الكود بيفضل سليم (أقواس وشرطات و_ مكانها)', () => {
  const code = 'def max_in_list(lst):\n    if not lst:\n        return None\n    m = lst[0]\n    for x in lst[1:]:\n        if x > m:\n            m = x';
  const out = cleanAiText(code);
  assert.match(out, /lst\[0\]/);
  assert.match(out, /lst\[1:\]/);
  assert.match(out, /max_in_list/);
  assert.match(out, /x > m/);
});

test('التنضيف: اسم أي موديل أو مزوّد بيتشال من الرد', () => {
  const out = cleanAiText('أنا موديل llama 3. أنا مساعد البوت. اسألني أي حاجة.');
  assert.equal(/llama/i.test(out), false);
  assert.match(out, /مساعد البوت/);
});

test('التنضيف: الرد الطويل بيتقص عند جملة', () => {
  const long = 'دي جملة كاملة. '.repeat(200);
  const out = cleanAiText(long);
  assert.ok(out.length <= 900);
  assert.ok(out.endsWith('.'));
});

test('askAi بيرجع نص منظّف من Workers AI', async () => {
  const { env } = await scene('**تمام** يا صاحبي 🎉🎉');
  const res = await askAi(env, { text: 'ازيك' });
  assert.equal(res.ok, true);
  assert.equal(res.text.includes('*'), false);
  assert.equal((res.text.match(/\p{Extended_Pictographic}/gu) || []).length, 1);
});

test('askAi لو المزوّد وقع بيرجع فشل من غير ما يرمي', async () => {
  const { env } = await scene('');
  env.POLLINATIONS_OFF = '1';
  env.AI = { run: async () => { throw new Error('down'); } };
  const res = await askAi(env, { text: 'سؤال فريد مش متكرر رقم 987654' });
  assert.equal(res.ok, false);
});

test('المدخل في الجروب: «اسأل …» و @المنشن والرد على البوت', async () => {
  const { env } = await scene();
  assert.equal(groupQuestion(env, m(1, MEMBER, 'اسأل يعني ايه API')).question, 'يعني ايه API');
  assert.equal(groupQuestion(env, m(1, MEMBER, 'يا بوت اسأل مين كسب')).question, 'مين كسب');
  assert.equal(groupQuestion(env, m(1, MEMBER, '@HamyGroupBot يعني ايه API')).question, 'يعني ايه API');
  const rep = m(1, MEMBER, 'طب وليه؟', {
    reply_to_message: { message_id: 5, from: { id: 999, is_bot: true, username: 'HamyGroupBot' }, text: 'الـAPI زي الجرسون' },
  });
  assert.equal(groupQuestion(env, rep).question, 'طب وليه؟');
  // رسالة عادية مش سؤال
  assert.equal(groupQuestion(env, m(1, MEMBER, 'صباح الخير يا جماعة')), null);
  // رد على إنسان مش على البوت
  const human = m(1, MEMBER, 'تمام', { reply_to_message: { message_id: 6, from: { id: 5, first_name: 'سارة' }, text: 'اه' } });
  assert.equal(groupQuestion(env, human), null);
});

test('«اسأل» لوحدها بتطلب السؤال', async () => {
  const { env, calls, chat } = await scene();
  const handled = await handleAiGroup(env, m(chat, MEMBER, 'اسأل'), {});
  assert.equal(handled, true);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /اكتب سؤالك/);
});

test('السؤال في الجروب بيتبعت للـAI والرد بيرجع من غير رموز', async () => {
  const { env, calls, chat } = await scene('**الجاوب** هو 4 🎉');
  await handleUpdate(env, msg(chat, MEMBER, 'اسأل 2 زايد 2 كام'));
  // 2026-12-31 · الرد بقى بيعدّل رسالة الانتظار («ثانية…») بدل ما يبعت رسالة تانية.
  const out = [...sent(calls, 'sendMessage'), ...sent(calls, 'editMessageText')].map(textOf).at(-1);
  assert.match(out, /الجاوب/);
  assert.equal(out.includes('*'), false);
  assert.ok(sent(calls, 'sendChatAction').length >= 1);
});

test('الخاص: أي رسالة حرة بتروح للـAI', async () => {
  const { env, calls } = await scene('أهلاً يا محمد، تحت أمرك.');
  await handleUpdate(env, dm(MEMBER, 'عايز أعرف أحسن طريقة أتعلم بيها برمجة'));
  const out = [...sent(calls, 'sendMessage'), ...sent(calls, 'editMessageText')].map(textOf).at(-1);
  assert.match(out, /تحت أمرك/);
});

test('الخاص: أزرار القايمة لسه بتشتغل ومش بتروح للـAI', async () => {
  const { env, calls } = await scene('رد الـAI');
  await handleUpdate(env, dm(MEMBER, 'الالعاب'));
  const texts = sent(calls, 'sendMessage').map(textOf).join('\n');
  assert.equal(texts.includes('رد الـAI'), false);
});

test('حد المعدّل: 20 رسالة في الدقيقة وبعدها رسالة استنى', async () => {
  const { env, calls, chat } = await scene('تمام');
  for (let i = 0; i < 20; i += 1) assert.equal(await aiRateOk(env, MEMBER), true);
  assert.equal(await aiRateOk(env, MEMBER), false);
  await handleUpdate(env, msg(chat, MEMBER, 'اسأل حاجة كمان'));
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /استنى شوية/);
});

// ---------- الذاكرة الطويلة ----------

test('الذاكرة: 40 رسالة → ملخص متجدد + آخر 30 في السياق، والرسايل بتتحفظ', async () => {
  const { env, db } = await scene('تمام');
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);

  const newArr = (txt) => (txt.match(/المستخدم: ([^\n]+)/g) || []).map((l) => l.replace('المستخدم: ', '').slice(0, 40));

  // موديل مزيّف: بيحفظ كل حاجة في الملخص
  env.AI = { run: async (model, opts) => {
    const messages = opts.messages;
    const last = messages[messages.length - 1].content;
    if (last.startsWith('لخّص المحادثة')) {
      const newPart = last.split('الرسايل الجديدة:')[1] || '';
      const facts = newArr(newPart);
      return { response: `ملخص: ${facts.join(' / ')}` };
    }
    return { response: 'تمام' };
  } };

  const { run: dbRun } = await import('../src/store.js');
  for (let i = 0; i < 40; i += 1) {
    await dbRun(env, 'INSERT INTO ai_chat (chat_id, user_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
      chat, MEMBER, 'user', `رسالة رقم ${i} وفيها معلومة ${i}`, new Date().toISOString(),
    ]);
  }

  const { summarizeIfNeeded, trimChat, recentTurns, memoryOf } = await import('../src/ai.js');
  const res = await summarizeIfNeeded(env, chat, MEMBER);
  assert.equal(res.summarized, true);
  const mem = await memoryOf(env, chat, MEMBER);
  assert.match(mem.summary, /رسالة رقم 0/);
  assert.ok(mem.summarizedUpto > 0);

  await trimChat(env, chat, MEMBER);
  const rows = await db.prepare('SELECT COUNT(*) AS n FROM ai_chat WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  assert.ok(rows.n >= 30, `العدد ${rows.n}`); // بنحتفظ بكل الرسايل

  const window = await recentTurns(env, chat, MEMBER, 30);
  assert.equal(window.length, 30);
  assert.match(window[0].text, /رسالة رقم 10/);

  // ملف العضو طويل المدى اتكتب
  const { profileOf } = await import('../src/ai.js');
  const facts = await profileOf(env, MEMBER);
  assert.ok(facts.length > 0, 'الملف اتفضل فاضي');

  // الملخص مبيتكررش: تشغيل تاني من غير رسايل جديدة مش بيلخص تاني
  const again = await summarizeIfNeeded(env, chat, MEMBER);
  assert.equal(again.summarized, false);
});

// ---------------- خيط المحادثة وحل الضمائر ----------------

test('حل الضمائر: isPointer بيميّز الرسالة القصيرة بالإشارة', async () => {
  const { isPointer } = await import('../src/ai.js');
  for (const t of ['مين دا', 'مين ده؟', 'هو مسلم؟', 'هو فين؟', 'ومين اللي كسب؟', 'ليه؟', 'طب', 'فيه ايه؟', 'وكمان', 'يعني ايه']) {
    assert.equal(isPointer(t), true, t);
  }
  for (const t of ['رئيس مصر مين؟', 'كلمني عن تانية ثانوي', 'وبطولة كاس العالم ٢٠٢٢ مين؟', 'اشرح لي الفيزياء بالتفصيل']) {
    assert.equal(isPointer(t), false, t);
  }
});

test('parseRefs: بيشيل سطر المراجع ويرجّع الكيانات', async () => {
  const { parseRefs } = await import('../src/ai.js');
  const raw = 'السيسي هو رئيس مصر.\n[[REF: person | السيسي | رئيس مصر]]';
  const out = parseRefs(raw);
  assert.equal(out.text, 'السيسي هو رئيس مصر.');
  assert.equal(out.refs.length, 1);
  assert.equal(out.refs[0].kind, 'person');
  assert.equal(out.refs[0].value, 'السيسي');
  assert.equal(out.refs[0].note, 'رئيس مصر');
  assert.equal(parseRefs('تمام\n[[REF: none]]').refs.length, 0);
});

test('deriveRef: احتياطي لما الموديل مايكتبش سطر المراجع', async () => {
  const { deriveRef } = await import('../src/ai.js');
  const refs = deriveRef('رئيس مصر مين؟', 'السيسي هو رئيس مصر الحالي.');
  assert.ok(refs.some((r) => r.kind === 'person' && r.value === 'السيسي'), JSON.stringify(refs));
  const topic = deriveRef('كلمني عن تانية ثانوي', 'تانية ثانوي سنة مهمة.');
  assert.ok(topic.some((r) => r.kind === 'topic' && /تانية ثانوي/.test(r.value)), JSON.stringify(topic));
});

test('refBlock: بيحقن المرجع في السؤال القصير ويسيب السؤال الطويل لوحده', async () => {
  const { refBlock } = await import('../src/ai.js');
  const now = Date.now();
  const rows = [
    { kind: 'person', value: 'السيسي', note: 'رئيس مصر', at: now - 1000 },
    { kind: 'place', value: 'الأرجنتين', note: 'بطل كاس العالم 2022', at: now - 2000 },
  ];
  const hit = refBlock(rows, 'مين دا؟', now);
  assert.equal(hit.resolved, 'السيسي');
  assert.match(hit.text, /السيسي/);
  assert.match(hit.text, /الأرجنتين/);
  assert.equal(refBlock(rows, 'اشرح لي الفيزياء', now).resolved, null);
  // كيان قديم بقاله ساعة: مش بنحل بيه
  const old = [{ kind: 'person', value: 'السيسي', note: '', at: now - 60 * 60 * 1000 }];
  assert.equal(refBlock(old, 'مين دا؟', now).resolved, null);
});

test('saveRefs + refRows: آخر كيان لكل نوع بيتحفظ ويتحدّث', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  const { saveRefs, refRows } = await import('../src/ai.js');
  await saveRefs(env, chat, MEMBER, [{ kind: 'person', value: 'السيسي', note: 'رئيس مصر' }], 'رئيس مصر مين؟');
  let rows = await refRows(env, chat, MEMBER);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 'السيسي');
  await saveRefs(env, chat, MEMBER, [{ kind: 'person', value: 'السيسي', note: 'رئيس مصر' }, { kind: 'place', value: 'الأرجنتين', note: 'بطل كاس العالم 2022' }], 'وبطولة كاس العالم ٢٠٢٢ مين؟');
  rows = await refRows(env, chat, MEMBER);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].value, 'الأرجنتين'); // الأحدث الأول
});

test('أوامر القائمة مبتوصلش للـAI خالص', async () => {
  const { isMenuCommand, sensitiveRefusal } = await import('../src/ai.js');
  for (const t of ['الالعاب', 'الاعدادات', 'جروباتي', 'كل المميزات', 'القرآن', 'النقاط', 'الهمسة', 'تم', '/الالعاب']) {
    assert.equal(isMenuCommand(t), true, t);
  }
  for (const t of ['رئيس مصر مين؟', 'ايه رأيك في كرة القدم', 'ازيك عامل ايه']) {
    assert.equal(isMenuCommand(t), false, t);
  }
  // موضوع حساس: رد محايد من غير موديل
  assert.match(sensitiveRefusal('ايه رأيك في السياسة'), /مش بحب/);
  // سؤال حقيقة قصير: بنجاوب عادي
  assert.equal(sensitiveRefusal('رئيس مصر مين؟'), '');
});

test('ردود محلية مضمونة: حساب ووقت وتاريخ من غير أي نداء', async () => {
  const { localAnswer } = await import('../src/ai.js');
  assert.match(localAnswer('احسبلي 17 في 23'), /391/);
  assert.match(localAnswer('12 + 5'), /17/);
  assert.match(localAnswer('١٠٠ على ٤'), /25/);
  const now = new Date('2026-12-21T10:00:00Z');
  assert.match(localAnswer('الساعة كام', now), /الساعة/);
  assert.match(localAnswer('النهاردة كام', now), /21\/12\/2026/);
  assert.equal(localAnswer('ايه فوائد المشي'), '');
});

test('بنك الهزار: نكت وألغاز وردود مواقف و«قول X» ومناسبات', async () => {
  const bank = await import('../src/humor-bank.js');
  const { localBrain } = await import('../src/ai.js');
  assert.ok(bank.JOKES.length >= 95, `نكت ${bank.JOKES.length}`);
  assert.ok(bank.RIDDLES.length >= 50, `ألغاز ${bank.RIDDLES.length}`);
  assert.ok(bank.STREET.length >= 11 && bank.BAIT.length >= 30 && bank.OCCASION.length >= 7); // ٣ تحيات اتشالت: بتروح للموديل
  // كل نكتة/لغز ميتكررش
  assert.equal(new Set(bank.JOKES).size, bank.JOKES.length, 'فيه نكتة مكررة');
  assert.equal(new Set(bank.RIDDLES.map((r) => r[0])).size, bank.RIDDLES.length, 'فيه لغز مكرر');
  // كل مدخل له بديلين على الأقل
  for (const s of bank.STREET) assert.ok(s.replies.length >= 2, s.kind);
  for (const b of bank.BAIT) assert.ok(b.replies.length >= 2, b.words[0]);
  // الردود المحلية بتشتغل
  assert.ok(localBrain('قولي نكته'));
  // الرد لازم يكون لغز من البنك فعلًا (البنك فيه ألغاز بتسأل «إيه» وغيرها «مين»)
  const got = localBrain('فزورة');
  assert.ok(bank.RIDDLES.some(([q]) => got.includes(q)), `«${got}» مش لغز من البنك`);
  assert.ok(localBrain('جمعة مباركة'));
  assert.ok(localBrain('عيد سعيد'));
  assert.equal(localBrain('صباح الخير'), null, 'التحية بتروح للموديل');
});
