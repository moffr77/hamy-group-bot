import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import * as A from '../src/arena.js';
import { getSettings, saveSettings, first, registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const ON = { games: { enabled: true } };
const P1 = { id: 11, first_name: 'محمد' };
const P2 = { id: 22, first_name: 'سارة' };
const msg = (chat, from, text) => ({ message_id: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from, text });
const cb = (chat, from, data) => ({ id: 'cb1', from, data, message: { message_id: 500, chat: { id: chat } } });
async function points(env, chat, user) {
  const row = await env.DB.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').bind(chat, user).first();
  return row?.points || 0;
}

test('المشنقة: دورة كاملة من الحروف للنقط', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startHangman(env, msg(chat, P1, 'المشنقة'), ON);
  const st = A.arena.get(chat);
  for (const ch of [...st.word]) await A.handleArenaCallback(env, cb(chat, P1, `hm:${ch}`));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P1.id), 3);
});

test('حجر ورقة مقص: مباراة كاملة', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startRps(env, msg(chat, P1, 'حجر ورقة مقص'), ON);
  for (let i = 0; i < 40 && A.arena.has(chat); i += 1) await A.handleArenaCallback(env, cb(chat, P1, ['rps:rock', 'rps:paper', 'rps:scissors'][i % 3]));
  assert.equal(A.arena.has(chat), false);
});

test('خمن الرقم: التخمين الصح بيقفل ويدّي نقط', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startNumGuess(env, msg(chat, P1, 'خمن الرقم'), ON);
  await A.handleArenaMessage(env, msg(chat, P1, String(A.arena.get(chat).answer)));
  assert.equal(A.arena.has(chat), false);
  assert.ok((await points(env, chat, P1.id)) >= 1);
});

test('تحدي سريع: أول واحد يكتب ياخد 5', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startFast(env, msg(chat, P1, 'تحدي سريع'), ON);
  await A.handleArenaMessage(env, msg(chat, P2, A.arena.get(chat).answer));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 5);
});

test('أسئلة: الإجابة الصح 5 نقط + ستريك', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startQuiz(env, msg(chat, P1, 'سؤال'), ON);
  const st = A.arena.get(chat);
  await A.handleArenaCallback(env, cb(chat, P2, `qa:${st.id}:${st.q.answer}`));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 5, 'الإجابة الصح 5 نقط');
  // تاني إجابة صح على التوالي: ستريك 2 لسه من غير بونص
  await A.startQuiz(env, msg(chat, P1, 'سؤال'), ON);
  const st2 = A.arena.get(chat);
  await A.handleArenaCallback(env, cb(chat, P2, `qa:${st2.id}:${st2.q.answer}`));
  assert.equal(await points(env, chat, P2.id), 10, '5 + 5');
  // تالت إجابة صح: ستريك 3 = بونص 5
  await A.startQuiz(env, msg(chat, P1, 'سؤال'), ON);
  const st3 = A.arena.get(chat);
  await A.handleArenaCallback(env, cb(chat, P2, `qa:${st3.id}:${st3.q.answer}`));
  assert.equal(await points(env, chat, P2.id), 20, '10 + 5 + 5 بونص');
});

test('لودو: تسجيل وبداية ولعب لحد الفوز', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startLudo(env, msg(chat, P1, 'لودو'), ON);
  await A.handleArenaCallback(env, cb(chat, P1, 'ld:join'));
  await A.handleArenaCallback(env, cb(chat, P2, 'ld:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'ld:go'));
  for (let i = 0; i < 300 && A.arena.has(chat); i += 1) {
    const st = A.arena.get(chat);
    await A.handleArenaCallback(env, cb(chat, st.players[st.turn], 'ld:roll'));
  }
  assert.equal(A.arena.has(chat), false);
});

test('دومينو: تسجيل وبداية ولعب لحد ما حد يخلص', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startDomino(env, msg(chat, P1, 'دومينو'), ON);
  await A.handleArenaCallback(env, cb(chat, P1, 'dm:join'));
  await A.handleArenaCallback(env, cb(chat, P2, 'dm:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'dm:go'));
  for (let i = 0; i < 120 && A.arena.has(chat); i += 1) {
    const st = A.arena.get(chat);
    const who = st.players[st.turn];
    const idx = who.hand.findIndex((t) => t[0] === st.left || t[1] === st.left || t[0] === st.right || t[1] === st.right);
    if (idx < 0) break;
    await A.handleArenaCallback(env, cb(chat, who, `dm:p:${idx}`));
  }
  assert.equal(A.arena.has(chat), false);
});

test('مافيا: 4 لاعبين، أدوار، ليل ونهار', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const players = [P1, P2, { id: 33, first_name: 'علي' }, { id: 44, first_name: 'نور' }];
  await A.startMafia(env, msg(chat, P1, 'مافيا'), ON);
  for (const p of players) await A.handleArenaCallback(env, cb(chat, p, 'mf:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'mf:go'));
  const st = A.arena.get(chat);
  assert.equal(st.players.length, 4);
  assert.ok(st.players.every((p) => p.role));
  assert.ok(sent(calls, 'sendMessage').filter((c) => c.body.chat_id !== chat).length >= 4);
  const mafia = st.players.find((p) => p.role === 'مافيا');
  const target = st.players.find((p) => p.role !== 'مافيا');
  await A.handleArenaCallback(env, cb(chat, mafia, `mf:kill:${target.id}`));
  await A.mafiaResolveNight(env, chat);
  assert.equal(A.arena.get(chat).phase, 'day');
});

test('كلمة السر: الواصف ما يقفلش، واللي يعرفها ياخد 3', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startPassword(env, msg(chat, P1, 'كلمة السر'), ON);
  const word = A.arena.get(chat).answer;
  await A.handleArenaMessage(env, msg(chat, P1, word));
  assert.equal(A.arena.has(chat), true);
  await A.handleArenaMessage(env, msg(chat, P2, word));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 3);
});

test('اوصف وخمن: اللي يعرفها ياخد 3', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startDescribe(env, msg(chat, P1, 'اوصف وخمن'), ON);
  await A.handleArenaMessage(env, msg(chat, P2, A.arena.get(chat).answer));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 3);
});

test('دومينو: البداية ما بتسيبش الدور على واحد مش عنده قطعة تمشي (200 توزيعة)', async () => {
  const { env } = makeEnv();
  for (let round = 0; round < 200; round += 1) {
    const chat = uniqueChat();
    await A.startDomino(env, msg(chat, P1, 'دومينو'), ON);
    await A.handleArenaCallback(env, cb(chat, P1, 'dm:join'));
    await A.handleArenaCallback(env, cb(chat, P2, 'dm:join'));
    await A.handleArenaCallback(env, cb(chat, P1, 'dm:go'));
    const st = A.arena.get(chat);
    const who = st.players[st.turn];
    const playable = who.hand.some((t) => t[0] === st.left || t[1] === st.left || t[0] === st.right || t[1] === st.right);
    assert.ok(playable, `round ${round}: الدور على لاعب مش عنده قطعة`);
    A.arena.delete(chat);
  }
});

test('اوصف وخمن: دورة كاملة من رسايل الجروب — تلميح، تلميح تاني، وبعدين الفوز بنقط', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.games.enabled = true;
  await saveSettings(env, chat, settings);

  let mid = 1000;
  const say = (user, text) => handleUpdate(env, {
    update_id: mid += 1,
    message: { message_id: mid, chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: user, text },
  });

  await say(P1, 'اوصف وخمن');
  const started = A.arena.get(chat);
  assert.equal(started.type, 'describe');
  const firstHint = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(firstHint, /اوصف وخمن/);
  assert.match(firstHint, /تلميح/);

  for (let i = 0; i < 4; i += 1) await say(P2, 'غلط' + i);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /تلميح/);
  assert.equal(A.arena.get(chat).shown, 2);

  const answer = A.arena.get(chat).answer;
  await say(P2, answer);
  const win = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(win, /عرفها/);
  assert.match(win, /2 تلميح/);
  assert.equal(A.arena.has(chat), false, 'اللعبة بتقفل بعد الفوز');
  const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, P2.id]);
  // ٢ نقط اللعبة + ١ XP للرسالة العادية اللي عرّفت الكلمة (سقف ١٠ في اليوم).
  assert.ok(Number(row.points) >= 2, 'اللعبة أدت نقطها');
  assert.ok(Number(row.points) <= 3, 'ومفيش نقط زيادة غريبة');
});

test('اوصف وخمن: الكلمة البديلة بتتحسب إجابة صح', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  A.arena.set(chat, { type: 'describe', answer: 'قهوه', answers: ['قهوه', 'بن'], hints: ['مشروب الصبح', 'لونها غامق', 'من حبوب'], shown: 1, tries: 0 });
  await A.handleArenaMessage(env, msg(chat, P2, 'بن'));
  assert.equal(A.arena.has(chat), false);
});

test('بنك «اوصف وخمن» كبير ومفيهوش تكرار وكل كلمة ليها 3 تلميحات', async () => {
  const { DESCRIBE_ITEMS } = await import('../src/describe-data.js');
  assert.ok(DESCRIBE_ITEMS.length >= 120, 'البنك صغير: ' + DESCRIBE_ITEMS.length);
  // المقارنة على الشكل اللي اللعبة بتطابق بيه (همزات · تاء مربوطة · ي) عشان
  // «قهوة» و«قهوه» ما يعدوش كلمتين مختلفتين.
  const norm = (t) => String(t || '').trim().replace(/[أإآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const seen = new Set();
  for (const item of DESCRIBE_ITEMS) {
    assert.ok(item.a && item.h && item.h.length === 3, 'ناقص تلميحات: ' + JSON.stringify(item));
    const key = norm(item.a);
    assert.ok(!seen.has(key), 'تكرار: ' + item.a);
    seen.add(key);
    // التلميح ما يقولش الإجابة نفسها — ده بيحرق اللعبة بدل ما يوصفها.
    for (const hint of item.h) {
      assert.ok(!norm(hint).includes(key), 'التلميح بيقول الإجابة: ' + item.a + ' :: ' + hint);
    }
  }
});

test('اللعبة اللي محدش لعبها بتقفل لوحدها بعد وقتها', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  await A.startDescribe(env, msg(chat, P1, 'اوصف وخمن'), ON);
  assert.ok(A.arena.get(chat).expiresAt > Date.now());
  const row = db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat);
  const stored = JSON.parse(row.json);
  stored.expiresAt = Date.now() - 1;
  db.prepare('UPDATE game_state SET json = ? WHERE chat_id = ?').run(JSON.stringify(stored), chat);
  A.clearGameCache();
  const handled = await A.handleArenaMessage(env, msg(chat, P2, 'كلام عادي'));
  assert.equal(handled, false, 'الرسالة العادية تكمل مسارها الطبيعي');
  assert.equal(A.arena.has(chat), false, 'اللعبة اتقفلت');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /خلص وقت اللعبة/);
});

test('الغاء في isolate تاني ما بترجّعش اللعبة للحياة (مفيش حلقة «فيه لعبة شغالة»)', async () => {
  const { env, db } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', 1);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  await handleUpdate(env, { update_id: 9, message: { date: 1, ...msg(chat, { id: 1, first_name: 'محمد' }, 'المشنقة') } });
  assert.ok(db.prepare('SELECT 1 FROM game_state WHERE chat_id = ?').get(chat), 'اللعبة اتحفظت');
  // هاندلر متأخر شغال على نسخة قديمة، وفي نفس اللحظة حد لغى اللعبة في isolate تاني
  await A.withChat(env, chat, async () => {
    db.prepare('DELETE FROM game_state WHERE chat_id = ?').run(chat);
    A.arena.get(chat).tries = 3; // تعديل محلي على النسخة القديمة
  });
  assert.equal(db.prepare('SELECT 1 FROM game_state WHERE chat_id = ?').get(chat), undefined, 'اللعبة ما رجعتش بعد الإلغاء');
});

test('مفيش علامة + أو − جنب رقم في نص عربي (بتتقلب في العرض)', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await A.startQuiz(env, msg(chat, P1, 'سؤال'), ON);
  const st = A.arena.get(chat);
  await A.handleArenaCallback(env, cb(chat, P2, `qa:${st.id}:${st.q.answer}`));
  const texts = calls.filter((c) => c.method === 'sendMessage' || c.method === 'editMessageText').map((c) => c.body.text || '');
  const bad = texts.filter((t) => /[+−]\s*[0-90-9]|[0-90-9]\s*[+−]/.test(t));
  assert.deepEqual(bad, [], 'علامة رياضية جنب رقم: ' + bad.join(' | '));
});

// ---------- علامات الحساب: اتكتبت بالكلمة، ولو رجع رمز يوم بيتعزل في العرض ----------

test('بنك الأسئلة مفيهوش رمز رياضي بين رقمين (العملية مكتوبة بالكلمة)', async () => {
  const { BANK } = await import('../src/bank.js');
  const bad = BANK.filter((q) => /[0-9\u0660-\u0669]\s*[+\u00d7\u00f7\u2212]\s*[0-9\u0660-\u0669]/.test(q.q)).map((q) => q.q);
  assert.deepEqual(bad.slice(0, 5), [], 'أسئلة فيها رمز بين رقمين: ' + bad.length);
});

test('rtlSafe بيعزل التعبير الرياضي بـLRI…PDI عشان ما يتقلبش', async () => {
  const { rtlSafe } = await import('../src/arena.js');
  assert.equal(rtlSafe('كلام عادي'), 'كلام عادي');
  assert.equal(rtlSafe('ما ناتج 23 + 56؟'), 'ما ناتج \u206623 + 56\u2069؟');
  assert.equal(rtlSafe('كام 12 × 4؟'), 'كام \u206612 × 4\u2069؟');
  assert.equal(rtlSafe('ما ناتج 23 زائد 56؟'), 'ما ناتج 23 زائد 56؟', 'الكلمة مش محتاجة عزل');
});

// ---------- ترتيب عادل: الكلمة المبعترة مش بتطلع زي ما هي ----------

test('الكلمة المبعترة مختلفة دايمًا عن الأصل، وبتحتوي نفس الحروف', async () => {
  const { scrambleWord } = await import('../src/arena.js');
  const words = ['مدرسة', 'كتاب', 'شمس', 'القاهرة', 'بحر'];
  for (const w of words) {
    const seen = new Set();
    for (let i = 0; i < 200; i += 1) {
      const out = scrambleWord(w);
      assert.notEqual(out, w, `«${w}» طلعت زي ما هي`);
      assert.deepEqual([...out].sort(), [...w].sort(), 'الحروف اتغيّرت');
      seen.add(out);
    }
    assert.ok(seen.size > 3, `«${w}» بتطلع بنفس الترتيب: ${seen.size}`);
  }
});

test('كلمة كل حروفها زي بعض: مفيش ترتيب تاني، بترجع زي ما هي', async () => {
  const { scrambleWord } = await import('../src/arena.js');
  assert.equal(scrambleWord('وو'), 'وو');
  assert.equal(scrambleWord('وووو'), 'وووو');
});
