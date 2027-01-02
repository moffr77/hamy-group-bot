// «كلمه اليوم» — ووردل عربي: كلمة سرية من ٥ حروف، ٦ محاولات، والكارت بيتحدّث في مكانه.
// القاموس: بنقبل الكلمة بس لو موجودة في القاموس ده — غير كده مابتتحسبش محاولة.
import { isGameAttempt } from './game-gate.js';
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { first, forgetRow, prefetchedRow, run, addPoints } from './store.js';
import { escapeHtml, messageText, normalise } from './text.js';
import { WORDS_5 } from './wordle-dict.js';

const LEN = 5;
const MAX_TRIES = 6;

// كلمات ٥ حروف (بعد التطبيع: ة→ه · ى→ي · أإآ→ا). اللي طوله مش ٥ بيتشال أوتوماتيك.
const RAW_WORDS = WORDS_5;

const norm = (w) => normalise(String(w || '')).replace(/[^\u0621-\u064A]/g, '');
const rawList = RAW_WORDS.split(/\s+/).map(norm).filter(Boolean);
export const DICTIONARY = new Set(rawList.filter((w) => w.length === LEN && !/[?؟]/.test(w)));

// كلمات الإجابة: كلمات شائعة ومفهومة.
export const ANSWERS = [
  'فرشاه', 'مدرسه', 'جزيره', 'سياره', 'طياره', 'مدينه', 'حكومه', 'عماره', 'حراره', 'اشاره', 'مشكله',
  'اجابه', 'نتيجه', 'طريقه', 'وسيله', 'رساله', 'زياره', 'مكالمه', 'كتابه', 'دراسه', 'حقيقه',
  'دقيقه', 'ساعه؟', 'فاكهه', 'دجاجه', 'صداقه', 'شجاعه', 'بحيره', 'حديقه', 'مكتبه', 'ملعبه',
].map(norm).filter((w) => w.length === LEN);

// كل كلمة إجابة لازم تكون في القاموس، وإلا اللعبة تبقى مستحيلة.
for (const w of ANSWERS) DICTIONARY.add(w);

const CAIRO_OFFSET = 2 * 3600 * 1000;
export const dayIndex = (now = Date.now()) => Math.floor((now + CAIRO_OFFSET) / 86400000);
const BASE_DAY = Math.floor((Date.parse('2026-12-29T00:00:00+02:00') + CAIRO_OFFSET) / 86400000);
const BASE_NO = 70;
export const puzzleNo = (now = Date.now()) => BASE_NO + (dayIndex(now) - BASE_DAY);
export const wordOfDay = (now = Date.now()) => {
  const i = puzzleNo(now);
  if (i === BASE_NO) return 'فرشاه';
  const pool = ANSWERS.filter((w) => w !== 'فرشاه');
  return pool[i % pool.length];
};

/** نتيجة محاولة: 🟩 في مكانها · 🟨 موجودة في مكان تاني · ⬛ مش موجودة. */
export function scoreGuess(guess, answer) {
  const g = [...guess];
  const a = [...answer];
  const out = new Array(LEN).fill('⬛');
  const used = new Array(LEN).fill(false);
  for (let i = 0; i < LEN; i += 1) {
    if (g[i] === a[i]) { out[i] = '🟩'; used[i] = true; }
  }
  for (let i = 0; i < LEN; i += 1) {
    if (out[i] === '🟩') continue;
    const j = a.findIndex((ch, k) => !used[k] && ch === g[i]);
    if (j !== -1) { out[i] = '🟨'; used[j] = true; }
  }
  return out;
}

// 2026-12-29 · طلب محمد: القواعد قايمة مرقّمة تحت رسالة اللعبة (مش سطر مدمج).
export const RULES = [
  '1. الكلمة ٥ حروف',
  '2. اكتب تخمينك في الشات أو دوس «العب بالكيبورد»',
  '3. 🟩 الحرف في مكانه · 🟨 الحرف موجود بس مش في مكانه · ⬛ الحرف مش موجود',
  '4. عندك ٦ محاولات',
].join('\n');

export function wordleCard(state) {
  const tries = state.guesses.length;
  const rows = [];
  for (let r = 0; r < MAX_TRIES; r += 1) {
    const guess = state.guesses[r];
    if (!guess) { rows.push('⬜⬜⬜⬜⬜'); continue; }
    rows.push(scoreGuess(guess, state.answer).join(''));
  }
  const inWord = [...new Set(state.guesses.flatMap((g) => scoreGuess(g, state.answer).map((c, i) => (c === '🟩' || c === '🟨' ? g[i] : null)).filter(Boolean)))];
  const notIn = [...new Set(state.guesses.flatMap((g) => scoreGuess(g, state.answer).map((c, i) => (c === '⬛' ? g[i] : null)).filter(Boolean)))];
  const left = MAX_TRIES - tries;
  const lines = [
    `🟩 كلمه اليوم · #${state.n}`,
    '',
    ...rows,
    '',
    RULES,
    '',
  ];
  if (inWord.length) lines.push(`↳ في الكلمه: ${inWord.join(' ')}`);
  if (notIn.length) lines.push(`↳ مش فيها: ${notIn.join(' ')}`);
  if (state.done === 'win') lines.push(`🎉 عرفت الكلمه في ${tries} محاوله!`);
  else if (state.done === 'lose') lines.push(`خلصت المحاولات — الكلمه كانت: ${state.answer}`);
  else lines.push(`↳ فاضلك ${left} محاولات — اكتب كلمه من 5 حروف`);
  return lines.join('\n');
}

const buttons = () => ({
  inline_keyboard: [[
    { text: '⌨️ العب بالكيبورد', callback_data: 'wd:kb', style: 'success' },
    { text: '📊 احصائياتي', callback_data: 'wd:stats', style: 'primary' },
    { text: '❓ ازاي العب؟', callback_data: 'wd:how', style: 'danger' },
  ]],
});

// رسالة نهاية المحاولات — بالنص اللي وصل من دارك.
const loseButtons = () => ({
  inline_keyboard: [
    [{ text: 'شارك نتيجتك', callback_data: 'wd:share', style: 'success' }],
    [{ text: '📊 احصائياتي', callback_data: 'wd:stats', style: 'primary' }, { text: '❓ ازاي العب؟', callback_data: 'wd:how', style: 'danger' }],
  ],
});

export function loseCard(state) {
  return [
    'المحاولات خلصت',
    `الكلمه كانت «${state.answer}»`,
    '↳ العب من زرار «كلمه اليوم» في جروبك عشان نتيجتك تتحسب هناك وتاخد نقاط',
    '⏳ كلمه جديده بعد 16 ساعات (12 بالليل)',
  ].join('\n');
}

const HOW = `كلمه اليوم — إزاي تلعب:\n${RULES}`;

const key = (env, userId) => String(userId);

async function loadState(env, userId, now = Date.now()) {
  const cached = prefetchedRow(env, 'wordle');
  const row = cached !== undefined
    ? cached
    : await first(env, 'SELECT day, guesses, done, at FROM wordle_games WHERE user_id = ?', [key(env, userId)]).catch(() => null);
  const day = dayIndex(now);
  const n = puzzleNo(now);
  if (row && Number(row.day) === day) {
    return { n, answer: wordOfDay(now), guesses: JSON.parse(row.guesses || '[]'), done: row.done || '', active: true, at: row.at || '' };
  }
  return { n, answer: wordOfDay(now), guesses: [], done: '', active: false, at: '' };
}

async function saveState(env, userId, state, now = Date.now()) {
  forgetRow(env, 'wordle');
  await run(
    env,
    'INSERT INTO wordle_games (user_id, day, guesses, done, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET day = excluded.day, guesses = excluded.guesses, done = excluded.done, at = excluded.at',
    [key(env, userId), dayIndex(now), JSON.stringify(state.guesses), state.done || '', new Date(now).toISOString()],
  ).catch(() => false);
}

// 2026-12-31 · اللعبة بقت مربوطة بالشات: مفيش لعبة مفتوحة في الشات = مفيش رد من معالجها.
const openKey = (chatId) => `wordle:open:${chatId}`;
const OPEN_TTL_MS = 10 * 60 * 1000;

async function wordleOpenHere(env, chatId) {
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [openKey(chatId)]).catch(() => null);
  const at = Date.parse(String(row?.value || ''));
  return Number.isFinite(at) && Date.now() - at < OPEN_TTL_MS;
}

async function touchWordleOpen(env, chatId) {
  const now = new Date().toISOString();
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [openKey(chatId), now, now]).catch(() => null);
}

export async function startWordle(env, chatId, user) {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  const state = await loadState(env, user.id);
  if (!state.active) await saveState(env, user.id, state);
  await touchWordleOpen(env, chatId);
  const sent = await sendMessage(env, chatId, wordleCard(state), { reply_markup: buttons() });
  return sent;
}

/** محاولة جديدة: بتتقبل بس لو ٥ حروف وموجودة في القاموس ومفيش «ال» في الأول. */
export async function handleWordle(env, message) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = String(messageText(message) || '').trim();
  if (!chatId || !user || user.is_bot || !text) return false;
  const state = await loadState(env, user.id);
  if (!state.active || state.done) return false;
  if (['كلمه اليوم', 'كلمة اليوم', 'ووردل', 'wordle'].includes(normalise(text))) return false;
  // 2026-12-31 · نداء البوت مش محاولة في اللعبة — بيتساب للذكاء.
  if (/^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\b/i.test(text)) return false;
  // 2026-12-31 · «شلونك» بقت محاولة في لعبة مش مفتوحة أصلًا. المعالج بقى بيتنفذ
  // بس لو فيه لعبة مفتوحة في الشات ده وخلال ١٠ دقايق.
  if (!(await wordleOpenHere(env, chatId))) return false;
  await touchWordleOpen(env, chatId);
  const word = norm(text);
  // 2027-01-02 · «الغاء» كانت بتتحسب تخمين في اللعبة، فالعضو اللي عايز يقفل لعبة
  // تانية (دين/فزورة) كان بياخد «الكلمه دي مش في القاموس» واللعبة ما بتتقفلش.
  // كلمة الإلغاء بتعدّي للي بعدنا ومبتتحسبش محاولة.
  const CANCEL = ['الغاء', 'الغاء اللعبه', 'الغي', 'الغيه', 'وقف'];
  if (CANCEL.includes(word)) return false;
  // 2026-12-29 · محمد: «هههههه 😂» مكانش لازم ياخد رد «مش في القاموس».
  // المحاولة بترد بس لو: رد على البوت · منشن · «يا بوت + كلام» · أو كلمة واحدة بطول اللعبة (٥ حروف أو «ال»+٥).
  const deliberate = isGameAttempt(message)
    || word.length === LEN
    || (word.startsWith('ال') && word.length === LEN + 2);
  if (!deliberate) return false;
  if (word.startsWith('ال') && word.length === LEN + 2) {
    await sendMessage(env, chatId, 'اكتب الكلمه من غير «ال» — مثال: مدرسه مش المدرسه.');
    return true;
  }
  if (word.length !== LEN) return false;
  if (!DICTIONARY.has(word)) {
    await sendMessage(env, chatId, 'الكلمه دي مش في القاموس  — جرّب كلمه تانيه (مااتحسبتش محاوله)');
    return true;
  }
  if (state.guesses.includes(word)) {
    await sendMessage(env, chatId, 'جربت الكلمه دي قبل كده 🙂');
    return true;
  }
  state.guesses.push(word);
  if (word === state.answer) state.done = 'win';
  else if (state.guesses.length >= MAX_TRIES) state.done = 'lose';
  await saveState(env, user.id, state);
  if (state.done === 'win') {
    await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
  }
  if (state.done === 'lose') {
    await sendMessage(env, chatId, loseCard(state), { reply_markup: loseButtons() });
    return true;
  }
  await sendMessage(env, chatId, wordleCard(state), { reply_markup: buttons() });
  return true;
}

export async function wordleCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('wd:')) return false;
  const what = data.slice(3);
  if (what === 'how') {
    await answerCallback(env, cq.id, HOW, { show_alert: true });
    return true;
  }
  if (what === 'kb') {
    await answerCallback(env, cq.id, 'اكتب الكلمه هنا في الشات — 5 حروف.');
    return true;
  }
  if (what === 'share') {
    const state = await loadState(env, cq.from.id);
    const grid = state.guesses.map((g) => scoreGuess(g, state.answer).join('')).join('\n');
    await sendMessage(env, cq.message?.chat?.id || cq.from.id, `نتيجتي في كلمه اليوم #${state.n}\n\n${grid || '—'}\n\n${state.done === 'win' ? `كسبتها في ${state.guesses.length} محاوله 🎉` : 'لسه بحاول 💪'}`);
    await answerCallback(env, cq.id, 'خد النتيجه وشاركها 📤');
    return true;
  }
  if (what === 'stats') {
    const state = await loadState(env, cq.from.id);
    await answerCallback(env, cq.id, `محاولات النهارده: ${state.guesses.length} من ${MAX_TRIES}${state.done === 'win' ? ' · كسبت 🎉' : ''}`, { show_alert: true });
    return true;
  }
  return true;
}

export async function handleWordleCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['كلمه اليوم', 'كلمة اليوم', 'ووردل', 'wordle'].includes(raw)) {
    await startWordle(env, chatId, message.from);
    return true;
  }
  return false;
}

export const __test = { normalise, escapeHtml };
