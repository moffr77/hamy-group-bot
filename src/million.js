// «المليون» — ١٥ سؤال · سلم بيتضاعف · ٣ لايف لاينز · بر أمان بعد ٥ و١٠ · مؤقت حقيقي.
// البنك من جولة دارك الحقيقية (١٥ سؤال + سؤال الحليب).
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { all, first, run, addPoints } from './store.js';
import { escapeHtml } from './text.js';
import { ar } from './voice.js';

// 2026-12-29 · محمد: مفيش أي جايزة مالية — اللاددر بقى نقطه مش جنيه.
export const LADDER = [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000];
const SAFE = [5, 10]; // بعد السؤال ٥ و١٠

export const BANK = [
  ['ما أكبر كوكب في المجموعة الشمسية؟', 'المشتري', ['زحل', 'نبتون', 'الأرض']],
  ['ما أكبر محيط في العالم؟', 'المحيط الهادئ', ['المحيط الأطلسي', 'المحيط الهندي', 'المحيط المتجمد']],
  ['في أي مدينة تقع الكعبة المشرفة؟', 'مكة المكرمة', ['المدينة المنورة', 'القدس', 'الطائف']],
  ['ما الطائر الذي يُعد رمزاً للسلام؟', 'الحمامة', ['النسر', 'الصقر', 'البومة']],
  ['ما أسرع حيوان بري في العالم؟', 'الفهد', ['الأسد', 'الحصان', 'الغزال']],
  ['ما أقرب نجم إلى كوكب الأرض؟', 'الشمس', ['الشعرى اليمانية', 'القمر', 'نجم الشمال']],
  ['من المطرب الملقب بالهضبة؟', 'عمرو دياب', ['تامر حسني', 'محمد حماقي', 'هاني شاكر']],
  ['ما عاصمة النرويج؟', 'أوسلو', ['ستوكهولم', 'كوبنهاجن', 'هلسنكي']],
  ['ما الدولة الملقبة ببلاد الشمس المشرقة؟', 'اليابان', ['الصين', 'كوريا الجنوبية', 'تايلاند']],
  ['كم يوماً في شهر فبراير في السنة الكبيسة؟', '29', ['28', '30', '31']],
  ['كم باباً للجنة كما ورد في الحديث الشريف؟', '8', ['7', '9', '10']],
  ['ماذا نسمي بيت الأسد؟', 'العرين', ['الوجار', 'الجحر', 'العش']],
  ['في أي محافظة تقع واحة سيوة؟', 'مطروح', ['الوادي الجديد', 'البحرية', 'أسوان']],
  ['ما الكوكب الذي يدور وهو مائل على جنبه تقريباً؟', 'أورانوس', ['زحل', 'عطارد', 'المريخ']],
  ['من العالم الذي اكتشف الدورة الدموية الصغرى؟', 'ابن النفيس', ['ابن سينا', 'الرازي', 'ابن الهيثم']],
  ['ما السكر الموجود في الحليب؟', 'اللاكتوز', ['الجلوكوز', 'الفركتوز', 'السكروز']],
];

const LETTERS = ['أ', 'ب', 'ج', 'د'];
const TURN_MS = (i) => (i < 5 ? 30000 : i < 10 ? 40000 : i < 13 ? 50000 : 60000);
const money = (n) => ar(n);

const key = (chatId) => String(chatId);
const load = (env, chatId) => first(env, 'SELECT json FROM million_games WHERE chat_id = ?', [key(chatId)]).catch(() => null);
const drop = (env, chatId) => run(env, 'DELETE FROM million_games WHERE chat_id = ?', [key(chatId)]).catch(() => false);
const save = (env, chatId, st) => run(
  env,
  'INSERT OR REPLACE INTO million_games (chat_id, json, at) VALUES (?, ?, ?)',
  [key(chatId), JSON.stringify(st), new Date().toISOString()],
).catch(() => false);

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** كارت السؤال — بنص دارك. */
export function millionCard(st, note = '') {
  const q = st.questions[st.i];
  const lines = [`السؤال ${ar(st.i + 1)} من ${ar(st.questions.length)} · على ${ar(LADDER[st.i])} نقطه`];
  if (note) lines.push(note);
  // 2026-12-29 · طلب محمد: القواعد قايمة مرقّمة في أول اللعبة.
  if (st.i === 0 && !note) {
    lines.push(
      '1. ١٥ سؤال ورا بعض، كل سؤال ٤ اختيارات',
      '2. دوس على الاختيار الصح قبل ما الوقت يخلص',
      '3. عندك ٣ وسايل مساعدة: حذف اتنين · الجمهور · غيّر السؤال',
      '4. غلطة واحدة = تخرج، وتقدر تنسحب بالنقط اللي كسبتها في أي وقت',
    );
  }
  lines.push('', escapeHtml(q[0]), '');
  if (st.audience) {
    lines.push('راي الجمهور');
    st.audience.forEach((pct, k) => {
      const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
      lines.push(`${LETTERS[k]} ${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)} ${ar(pct)}٪`);
    });
    lines.push('');
  }
  // 2026-12-29 · طلب محمد: بعد أي حركة نكتب الوقت المتبقي الحقيقي («فاضلك 12 ثانيه»)
  // بدل النص الثابت — من غير أي تعديل دوري للكارت.
  const total = Math.round(TURN_MS(st.i) / 1000);
  const left = Number(st.deadline) ? Math.max(0, Math.ceil((Number(st.deadline) - Date.now()) / 1000)) : total;
  if (left >= total - 1) lines.push(`عندك ${ar(total)} ثانيه`);
  else lines.push(`فاضلك ${ar(left)} ثانيه`);
  lines.push(`مضمون ${ar(st.safe)} نقطه · معاك ${ar(st.won)} نقطه`);
  return lines.join('\n');
}

function millionButtons(st) {
  const q = st.questions[st.i];
  const rows = [];
  const pairs = [];
  const opts = q[2].map((text, k) => ({ k, text })).filter((o) => !st.removed.includes(o.k));
  for (let i = 0; i < opts.length; i += 2) {
    pairs.push(opts.slice(i, i + 2).map((o) => ({ text: `${LETTERS[o.k]} — ${o.text}`, callback_data: `ml:a:${o.k}` })));
  }
  rows.push(...pairs);
  const lives = [];
  if (!st.used.includes('remove')) lives.push({ text: 'حذف اتنين', callback_data: 'ml:remove' });
  if (!st.used.includes('audience')) lives.push({ text: 'الجمهور', callback_data: 'ml:audience' });
  if (!st.used.includes('swap')) lives.push({ text: 'غيّر السؤال', callback_data: 'ml:swap' });
  if (lives.length) rows.push(lives);
  const quit = st.won > 0 ? `انسحب بـ ${ar(st.won)} نقطه` : 'انسحب';
  rows.push([{ text: quit, callback_data: 'ml:quit' }]);
  return { inline_keyboard: rows };
}

export async function startMillion(env, chatId, user, { rng = Math.random } = {}) {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  const open = await load(env, chatId);
  if (open) await drop(env, chatId);
  // كل سؤال: 4 اختيارات = الصح + 3 غلط، مبعوجين عشان مكان الصح ميتوقعش.
  const questions = shuffle(BANK, rng).slice(0, LADDER.length).map(([q, a, w]) => [q, a, shuffle([a, ...w], rng)]);
  const st = { i: 0, won: 0, safe: 0, questions, removed: [], used: [], audience: null, user: Number(user?.id || 0), deadline: Date.now() + TURN_MS(0) };
  await save(env, chatId, st);
  return sendMessage(env, chatId, millionCard(st), { reply_markup: millionButtons(st) });
}

function endGame(st, kind, extra = '') {
  const st2 = { ...st };
  const score = kind === 'win' ? 5 : 1;
  const lines = [];
  if (kind === 'win') {
    lines.push('مليووون! انت كسبت المليون', '', 'جاوبت الـ15 سؤال صح — انت بطل بجد', `خرجت بـ ${ar(1000000)} نقطه`);
  } else {
    lines.push('خلصت اللعبه', '');
    if (kind === 'timeout') lines.push(`الوقت خلص · الصح كان «${st.questions[st.i][1]}»`);
    if (kind === 'wrong') lines.push(`غلط · الصح كان «${st.questions[st.i][1]}»`);
    if (kind === 'quit') lines.push('انسحبت');
    lines.push(`خرجت بـ ${ar(st.won)} نقطه`, `وصلت للسؤال ${ar(st.i + 1)} من ${ar(st.questions.length)}`);
  }
  if (extra) lines.push('', extra);
  lines.push('', `+${ar(score)} نقطه في رصيدك`);
  lines.push('الفلوس هنا للعب بس — والجايزه نقاط في رصيدك ومكان في «توب المليون»');
  void st2;
  return { text: lines.join('\n'), score };
}

export async function millionCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('ml:')) return false;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  // الرد على الضغطة الأولى على طول — قبل أي قراءة من الداتابيز (عيب «الضغطة بتضيع»).
  await answerCallback(env, cq.id, '');
  const row = await load(env, chatId);
  if (!row) {
    await answerCallback(env, cq.id, 'اللعبه دي خلصت — اكتب «المليون» تبدأ من جديد.');
    return true;
  }
  let st;
  try { st = JSON.parse(row.json); } catch { return true; }
  const [_, action, arg] = data.split(':');

  if (action === 'new') {
    await startMillion(env, chatId, cq.from);
    return true;
  }
  if (action === 'top') {
    const rows = await first(env, 'SELECT COUNT(*) AS n FROM million_top', []).catch(() => null);
    void rows;
    await sendMessage(env, chatId, 'توب المليون العام\n\nلسه بيتجمع — العب وانت أول واحد 💰');
    return true;
  }
  if (action === 'quit') {
    await drop(env, chatId);
    const res = endGame(st, 'quit');
    await addPoints(env, chatId, st.user || cq.from.id, res.score, cq.from?.first_name || null).catch(() => null);
    await editMessage(env, chatId, messageId, res.text, { reply_markup: { inline_keyboard: [[{ text: 'العب تاني', callback_data: 'ml:new' }, { text: 'التوب', callback_data: 'ml:top' }]] } }).catch(() => null);
    return true;
  }

  if (action === 'remove') {
    if (st.used.includes('remove')) { await answerCallback(env, cq.id, 'استخدمتها خلاص'); return true; }
    const q = st.questions[st.i];
    const wrong = [0, 1, 2, 3].filter((k) => q[2][k] !== q[1] && !st.removed.includes(k));
    st.removed = wrong.slice(0, 2);
    st.used.push('remove');
    await save(env, chatId, st);
    await editMessage(env, chatId, messageId, millionCard(st, 'اتشالت اجابتين غلط'), { reply_markup: millionButtons(st) }).catch(() => null);
    return true;
  }

  if (action === 'audience') {
    if (st.used.includes('audience')) { await answerCallback(env, cq.id, 'استخدمتها خلاص'); return true; }
    const q = st.questions[st.i];
    const correctK = q[2].indexOf(q[1]);
    const base = 42 + Math.floor(Math.random() * 24);
    let rest = 100 - base;
    const pcts = [0, 1, 2, 3].map(() => 0);
    pcts[correctK] = base;
    const others = [0, 1, 2, 3].filter((k) => k !== correctK);
    others.forEach((k, idx) => {
      const share = idx === others.length - 1 ? rest : Math.floor(rest / 2);
      pcts[k] = share;
      rest -= share;
    });
    st.audience = pcts;
    st.used.push('audience');
    await save(env, chatId, st);
    await editMessage(env, chatId, messageId, millionCard(st, 'الجمهور قال رأيه تحت'), { reply_markup: millionButtons(st) }).catch(() => null);
    return true;
  }

  if (action === 'swap') {
    if (st.used.includes('swap')) { await answerCallback(env, cq.id, 'استخدمتها خلاص'); return true; }
    const used = new Set(st.questions.map((q) => q[0]));
    const fresh = BANK.filter((q) => !used.has(q[0]));
    if (fresh.length) {
      const pick = fresh[Math.floor(Math.random() * fresh.length)];
      st.questions[st.i] = [pick[0], pick[1], shuffle([pick[1], ...pick[2]], Math.random)];
    }
    st.used.push('swap');
    st.removed = [];
    st.audience = null;
    st.deadline = Date.now() + TURN_MS(st.i);
    await save(env, chatId, st);
    await editMessage(env, chatId, messageId, millionCard(st, 'سؤال جديد من نفس المستوى'), { reply_markup: millionButtons(st) }).catch(() => null);
    return true;
  }

  if (action !== 'a') return true;
  const q = st.questions[st.i];
  const pick = Number(arg);
  const right = q[2][pick] === q[1];
  if (!right) {
    const res = endGame(st, 'wrong');
    await drop(env, chatId);
    await addPoints(env, chatId, st.user || cq.from.id, res.score, cq.from?.first_name || null).catch(() => null);
    await editMessage(env, chatId, messageId, res.text, { reply_markup: { inline_keyboard: [[{ text: 'العب تاني', callback_data: 'ml:new' }, { text: 'التوب', callback_data: 'ml:top' }]] } }).catch(() => null);
    return true;
  }
  st.won = LADDER[st.i];
  const passed = st.i + 1;
  const safeLine = SAFE.includes(passed) ? `\nبر الامان! الـ${ar(st.won)} نقطه بقوا مضمونين` : '';
  if (SAFE.includes(passed)) st.safe = st.won;
  if (passed >= st.questions.length) {
    const res = endGame({ ...st, won: LADDER[LADDER.length - 1] }, 'win');
    await drop(env, chatId);
    await addPoints(env, chatId, st.user || cq.from.id, res.score, cq.from?.first_name || null).catch(() => null);
    await editMessage(env, chatId, messageId, res.text, { reply_markup: { inline_keyboard: [[{ text: 'العب تاني', callback_data: 'ml:new' }, { text: 'التوب', callback_data: 'ml:top' }]] } }).catch(() => null);
    return true;
  }
  st.i = passed;
  st.removed = [];
  st.audience = null;
  st.deadline = Date.now() + TURN_MS(st.i);
  await save(env, chatId, st);
  const note = `صح! «${q[1]}» · معاك ${ar(st.won)} نقطه${safeLine}`;
  await editMessage(env, chatId, messageId, millionCard(st, note), { reply_markup: millionButtons(st) }).catch(() => null);
  return true;
}

/** المؤقت: الوقت خلص — اللعبة بتقفل بالمبلغ المضمون. */
export async function millionTimeout(env, chatId, st) {
  const res = endGame(st, 'timeout');
  await drop(env, chatId);
  await addPoints(env, chatId, st.user || 0, res.score, null).catch(() => null);
  await sendMessage(env, chatId, res.text, { reply_markup: { inline_keyboard: [[{ text: 'العب تاني', callback_data: 'ml:new' }, { text: 'التوب', callback_data: 'ml:top' }]] } }).catch(() => null);
  return true;
}

/** مسح الكرون: أي لعبة مليون وقتها خلص بتتقفل بالمبلغ المضمون.
 *  الحالة في مليون_games مش في game_state، فمينفعش تعتمد على gameTimeout. */
export async function sweepMillion(env, now = Date.now()) {
  const rows = await all(env, 'SELECT chat_id, json FROM million_games', []).catch(() => []);
  let closed = 0;
  for (const row of rows || []) {
    let st = null;
    try { st = JSON.parse(row.json); } catch { continue; }
    if (!st || !Number(st.deadline) || now < Number(st.deadline)) continue;
    const played = await millionTimeout(env, row.chat_id, st).catch(() => false);
    if (played) closed += 1;
  }
  return closed;
}

export async function handleMillionCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['المليون', 'مليون', 'من سيربح المليون'].includes(raw)) {
    await startMillion(env, chatId, message.from);
    return true;
  }
  return false;
}
