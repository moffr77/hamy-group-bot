// ملعب Cyborg: 10 ألعاب كاملة (بداية، أدوار، نقط، نهاية، إعادة).
// الحالة في الذاكرة (اللعبة دقايق مش أيام)، والنقط في D1، وتقدّم الأسئلة في KV.
import { DESCRIBE_ITEMS } from './describe-data.js';
import { TRUE_FALSE, PROVERBS } from './extra-games-data.js';
import { COUNTRIES, ALIASES, flagEmoji } from './world-data.js';
import { isGameAttempt } from './game-gate.js';
import { sendMessage, editMessage, answerCallback, deleteMessage } from './tg.js';
import { escapeHtml, displayName, normalise, messageText, mention } from './text.js';
import { addPoints, getSettings, saveSettings, logGame, bumpStreak, resetStreak, first, run } from './store.js';
import { loadGame, saveGame, dropGame, appendPlayer, findGameWithPlayer } from './gamestate.js';
import { isChatAdmin } from './admins.js';
import { ar, pick } from './voice.js';
import { BANK, pickQuestion, rememberQuestion, pickUnseen } from './bank.js';
import { askAi } from './ai.js';
import { RULE } from './theme.js';
import { closeOldCard, rememberCard } from './autoquiz.js';

export const arena = new Map(); // chatId -> game
// التعبير الرياضي بين رقمين في نص عربي بيتقلب في العرض (RTL) — ٢٣ + ٥٦ بتتعرض ٥٦ + ٢٣.
// بنعزل التعبير بـLRI…PDI عشان يفضل بترتيبه مهما كان اتجاه السطر، حتى لو رجع رمز في البنك.
const LRI = '\u2066';
const PDI = '\u2069';
// ترتيب عادل (Fisher–Yates). `sort(() => Math.random() - 0.5)` مش ترتيب عشوائي حقيقي:
// بيسيب عناصر في مكانها أكتر من اللازم، فالكلمة المبعترة كانت بتطلع زي ما هي أحيانًا.
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** بيعبتر حروف الكلمة، وبيمنع إن الناتج يطلع هو نفس الكلمة (الحروف كلها مختلفة بس). */
export const scrambleWord = (word) => {
  const letters = [...String(word)];
  if (new Set(letters).size < 2) return letters.join('');
  for (let tries = 0; tries < 12; tries += 1) {
    const out = shuffle(letters).join('');
    if (out !== letters.join('')) return out;
  }
  // آخر حل: بدّل أول حرفين مختلفين — مضمون إن الناتج مختلف
  const a = [...letters];
  const i = a.findIndex((ch) => ch !== a[0]);
  if (i > 0) [a[0], a[i]] = [a[i], a[0]];
  return a.join('');
};

export const rtlSafe = (s) =>
  String(s ?? '').replace(/([0-9\u0660-\u0669]+(?:\s*[+×÷−\-%=]\s*[0-9\u0660-\u0669]+)+)/g, `${LRI}$1${PDI}`);

const GAME_TTL_MS = 5 * 60 * 1000; // 5 دقايق من غير تفاعل واللعبة بتقفل برسالة واضحة

const WORDS = [
  ['مدرسه', 'بنتعلم فيها'], ['قهوه', 'بنشربها الصبح'], ['نيل', 'أطول نهر في مصر'],
  ['هرم', 'من عجايب الدنيا'], ['شمس', 'بتنور النهار'], ['قمر', 'بيبان بالليل'],
  ['بحر', 'مياه وملح'], ['عصفور', 'طاير صغير'], ['موبايل', 'في إيدك دلوقتي'],
  ['امتحان', 'بنسهرله'], ['اجازه', 'بنرتاح فيها'], ['مستشفي', 'بنروحها لما نتعبن'],
  ['مطبخ', 'بنطبخ فيه'], ['سياره', 'بتمشي على أربع عجلات'], ['طيارة', 'بتطير'],
  ['مفتاح', 'بيفتح الباب'], ['ساعه', 'بتقيس الوقت'], ['قلم', 'بنكتب بيه'],
  ['شباك', 'بندخل منه الهوا'], ['سكر', 'بيحلّي الشاي'],
];

const ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

/** الألعاب مقفولة؟ الأدمن بيفتحها بضغطة واحدة، والعضو بياخد رسالة واضحة. */
async function gamesAllowed(env, message, settings) {
  // الخاص مفتوح دايمًا — القفل للجروبات بس.
  if (message.chat?.type === 'private') return true;
  if (!settings || settings.games?.enabled) return true;
  const chatId = message.chat.id;
  if (await isChatAdmin(env, chatId, message.from?.id)) {
    settings.games = { ...(settings.games || {}), enabled: true };
    await saveSettings(env, chatId, settings);
    await send(env, chatId, 'الألعاب كانت مقفولة، فتحتها لك. يلا بينا 🎮');
    return true;
  }
  await send(env, chatId, LIVE.off());
  return false;
}


const LIVE = {
  busy: () => 'فيه لعبة شغالة يا صاحبي. خلّصوها الأول أو اكتب «الغاء».',
  off: () => 'الألعاب مقفولة هنا. الأدمن يفتحها من «الاعدادات» وأنا أجهّز الملعب.',
  notPlaying: (name) => `${name}، اللعبة دي مش ليك.`,
  win: (name, points, what) => `🏆 ${name} كسب ${what} وخد <b>${ar(points)}</b> نقطة. جامد والله.`,
  cancelled: () => 'قفلت اللعبة. نبدأ تاني وقت ما تحبوا.',
  unknown: () => 'اللعبة دي مش عارفها. اكتب «الالعاب» وشوف القايمة.',
};

/** أي كيبورد جوه لعبة شغالة بياخد «ابدأ من جديد» و«إلغاء» تلقائيًا. */
function withGameButtons(chatId, extra = {}) {
  const st = arena.get(chatId);
  if (!st) return extra;
  const kb = extra && extra.reply_markup;
  if (!kb || !Array.isArray(kb.inline_keyboard)) {
    return {
      ...(extra || {}),
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🔄 ابدأ من جديد', callback_data: `rs:${st.type}` },
            { text: '✖️ إلغاء', callback_data: 'cn:game' },
          ],
        ],
      },
    };
  }
  const has = kb.inline_keyboard.some((row) => row.some((b) => String(b.callback_data || '').startsWith('rs:')));
  if (has) return extra;
  const rows = [
    ...kb.inline_keyboard,
    [
      { text: '🔄 ابدأ من جديد', callback_data: `rs:${st.type}` },
      { text: '✖️ إلغاء', callback_data: 'cn:game' },
    ],
  ];
  return { ...extra, reply_markup: { ...kb, inline_keyboard: rows } };
}

/**
 * نتيجة اللعبة: رسالة جديدة في الشات (مش تعديل) — التعديل على كارت اللعبة
 * في جروبات حقيقية كان بيضيع، فالنتيجة مكانت بتوصلش. وبعدها بنشيل أزرار
 * الكارت القديم على قد ما نقدر.
 */
async function postVerdict(env, chatId, cardId, verdictText, cardText, game) {
  const sent = await send(env, chatId, verdictText, { reply_markup: againKeyboard(game) });
  if (cardId) {
    await editMessage(env, chatId, cardId, cardText, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
  }
  return sent;
}

/** الاسم الأول بس في رسايل النتيجة — «محمد» أنضف من «Mohamed farag» في شات جروب. */
const firstName = (from) => String(from?.first_name || displayName(from) || 'يا صاحبي').split(' ')[0];

const send = (env, chatId, text, extra = {}) => sendMessage(env, chatId, text, withGameButtons(chatId, extra));
const edit = (env, chatId, messageId, text, extra = {}) => editMessage(env, chatId, messageId, text, withGameButtons(chatId, extra));

function setGame(chatId, game, env = null) {
  // كل لعبة ليها مهلة: 5 دقايق من غير تفاعل وتقفل لوحدها
  arena.set(chatId, { ...game, at: Date.now(), expiresAt: game.expiresAt || Date.now() + GAME_TTL_MS });
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان الرسايل العادية متفحصش كل لعبة.
  if (env) import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  return arena.get(chatId);
}

/**
 * 2027-01-02 · «النص ده قريب من إجابة متوقعة؟» — نفس تطبيع المطابقة (همزات · تاء
 * مربوطة · ي · مسافات). البوابة كانت بتسيب إجابة ٣ كلمات أو أقل بس، فأي إجابة صح
 * أطول (مثل من ٤ كلمات) كانت بتتجاهل والبوت بيسكت واللعبة واقفة.
 */
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function resemblesAnswer(state, text) {
  const said = normalise(text);
  if (!said) return false;
  const accepted = state?.answers || (state?.answer ? [state.answer] : []);
  for (const target of accepted) {
    const answer = normalise(target);
    if (!answer) continue;
    if (said === answer) return true;
    const ratio = said.length / answer.length;
    if (ratio < 0.6 || ratio > 1.6) continue;
    const limit = Math.max(1, Math.floor(answer.length * 0.25));
    if (editDistance(said, answer) <= limit) return true;
  }
  return false;
}

/** اللعبة المفتوحة بتقبل النص ده كإجابة (صح أو قريبة منها)؟ */
export function openGameAnswerMatch(chatId, text) {
  const state = arena.get(chatId);
  if (!state) return false;
  return resemblesAnswer(state, text);
}

function end(chatId) {
  arena.delete(chatId);
}

async function award(env, chatId, userId, points) {
  await addPoints(env, chatId, userId, points);
  // تحدي اليوم: أي نقطة في لعبة النهاردة بتتحسب في الترتيب.
  const type = arena.get(chatId)?.type;
  if (type) {
    const { recordPlay } = await import('./challenge.js');
    await recordPlay(env, chatId, userId, type, points).catch(() => {});
  }
}

// ---------------- خصم البوت (الخاص) ----------------

const BOT_ID = 0;
const BOT_NAME = 'البوت';
/** الخاص في تيليجرام: آيدي المحادثة موجب ومساوي آيدي الشخص. */
export const isPrivateChat = (chatId) => Number(chatId) > 0;

const BOT_TAUNTS = {
  start: ['وريني شطارتك 😎', 'أنا جاهز، إنت؟ 🔥', 'هتكسفني النهاردة؟ 😂'],
  botMove: ['كده؟ 😏', 'خد دي 😎', 'شفت؟ سهل 🎯'],
  botWin: ['خسارة يا معلم 😂', 'المرة الجاية يمكن 🤷', 'أنا آسف… مش أوي 😎'],
  userWin: ['جامد والله 👏', 'كسبتني، معترف 😄', 'إيدك حلوة 🎉'],
  draw: ['تعادل، مفيش فايز 🤝', 'قفلناها 😄'],
};

/** مستوى البوت بيتدرّج حسب نتايج الشخص معاه. */
export async function botLevel(env, userId, game) {
  const row = await first(env, 'SELECT wins, losses FROM bot_games WHERE user_id = ? AND game = ?', [userId, game]).catch(() => null);
  const wins = Number(row?.wins) || 0;
  const losses = Number(row?.losses) || 0;
  if (wins >= 3 && wins > losses) return 'hard';
  if (losses >= 3 && losses > wins) return 'easy';
  return 'mid';
}

/** بنسجّل نتيجة الجولة عشان المستوى يتظبط. */
export async function botResult(env, userId, game, outcome) {
  // بنحسب في الكود ونكتب القيم المطلقة: قراية بعد كتابة في D1 ممكن ترجع نسخة قديمة
  const row = await first(env, 'SELECT wins, losses, draws FROM bot_games WHERE user_id = ? AND game = ?', [userId, game]).catch(() => null);
  const wins = (Number(row?.wins) || 0) + (outcome === 'win' ? 1 : 0);
  const losses = (Number(row?.losses) || 0) + (outcome === 'loss' ? 1 : 0);
  const draws = (Number(row?.draws) || 0) + (outcome === 'draw' ? 1 : 0);
  await run(
    env,
    'INSERT INTO bot_games (user_id, game, wins, losses, draws, updated_at) VALUES (?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(user_id, game) DO UPDATE SET wins = excluded.wins, losses = excluded.losses, draws = excluded.draws, updated_at = excluded.updated_at',
    [userId, game, wins, losses, draws, new Date().toISOString()],
  ).catch(() => {});
  return { wins, losses, draws };
}

function xoWinner(board) {
  for (const [a, b, c] of XO_LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  return null;
}

/** أفضل حركة في إكس أو: مينيمكس كامل — البوت بيلعب صح مش بيغش. */
export function xoBestMove(board, me, other) {
  const score = (b) => {
    const w = xoWinner(b);
    return w === me ? 1 : w === other ? -1 : 0;
  };
  const moves = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  let bestScore = -2;
  let best = [];
  for (const i of moves) {
    const b = [...board];
    b[i] = me;
    const v = minimax(b, other, me, other, 0);
    if (v > bestScore) {
      bestScore = v;
      best = [i];
    } else if (v === bestScore) best.push(i);
  }
  return best.length ? pick(best) : moves[0];
}

function minimax(board, turn, me, other, depth) {
  const w = xoWinner(board);
  if (w) return w === me ? 1 : -1;
  if (board.every(Boolean)) return 0;
  const moves = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  let best = turn === me ? -2 : 2;
  for (const i of moves) {
    const b = [...board];
    b[i] = turn;
    const v = minimax(b, turn === me ? other : me, me, other, depth + 1);
    best = turn === me ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

/** حركة البوت حسب مستواه: سهل = عشوائي، متوسط = أغلب الأوقات صح، صعب = مينيمكس. */
export function xoBotMove(board, me, other, level = 'mid') {
  const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return -1;
  if (level === 'easy') return pick(empty);
  if (level === 'mid' && Math.random() < 0.3) return pick(empty);
  return xoBestMove(board, me, other);
}

// ---------------- 1) المشنقة ----------------

async function startHangmanImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const [word, hint] = pick(WORDS);
  const state = setGame(chatId, { type: 'hangman', word: normalise(word), shown: new Set(), wrong: new Set(), tries: 6 });
  return send(env, chatId, hangmanText(state, hint), { reply_markup: hangmanKeyboard(state) });
}

function hangmanText(state, hint = '') {
  const mask = [...state.word].map((ch) => (state.shown.has(ch) ? ch : 'ـ')).join(' ');
  const hearts = '❤️'.repeat(Math.max(0, state.tries));
  const wrong = [...state.wrong].join(' ') || '—';
  return (
    `🪢 <b>المشنقة</b>\n${hint}\n\n${mask}\n\n` +
    `المحاولات: ${hearts || 'خلصوا'}\nالحروف الغلط: ${wrong}\n` +
    'اضغط حرف، وأنا هقولك في مكانه ولا لأ.'
  );
}

function hangmanKeyboard(state) {
  const rows = [];
  for (let i = 0; i < ARABIC.length; i += 7) {
    rows.push(
      ARABIC.slice(i, i + 7).map((ch) => ({
        text: state.shown.has(ch) ? `✅${ch}` : state.wrong.has(ch) ? `❌${ch}` : ch,
        callback_data: `hm:${ch}`,
      })),
    );
  }
  return { inline_keyboard: rows };
}

async function hangmanGuess(env, cb, ch) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'hangman') return answerCallback(env, cb.id, 'مفيش لعبة مشنقة شغالة.');
  if (state.shown.has(ch) || state.wrong.has(ch)) return answerCallback(env, cb.id, 'الحرف ده اتقال خلاص.');
  if (state.word.includes(ch)) {
    state.shown.add(ch);
    const done = [...state.word].every((c) => state.shown.has(c));
    if (done) {
      await answerCallback(env, cb.id, 'حرف صح 🎉');
      await award(env, chatId, cb.from.id, 3);
      end(chatId);
      return edit(env, chatId, cb.message.message_id, `🏆 ${escapeHtml(displayName(cb.from))} فكّها: <b>${state.word}</b>\nخد <b>3</b> نقط.`);
    }
    await answerCallback(env, cb.id, 'حرف صح ✅');
    return edit(env, chatId, cb.message.message_id, hangmanText(state), { reply_markup: hangmanKeyboard(state) });
  }
  state.wrong.add(ch);
  state.tries -= 1;
  if (state.tries <= 0) {
    await answerCallback(env, cb.id, 'خلصت المحاولات 💀');
    end(chatId);
    return edit(env, chatId, cb.message.message_id, `💀 خلصت المحاولات. الكلمة كانت: <b>${state.word}</b>\nاكتب «المشنقة» لو عايزين جولة تانية.`);
  }
  await answerCallback(env, cb.id, 'حرف غلط ❌');
  return edit(env, chatId, cb.message.message_id, hangmanText(state), { reply_markup: hangmanKeyboard(state) });
}

// ---------------- 2) حجر ورقة مقص ----------------

const RPS = { rock: '✊ حجر', paper: '✋ ورقة', scissors: '✌️ مقص' };
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

async function startRpsImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  setGame(chatId, { type: 'rps', player: message.from.id, name: displayName(message.from), score: 0, bot: 0, round: 1 });
  return send(env, chatId, `✊✋✌️ <b>حجر ورقة مقص</b>\n${escapeHtml(displayName(message.from))} قصاديّ أنا. أفضل من 3 جولات.\nاختار:`, {
    reply_markup: {
      inline_keyboard: [[
        { text: RPS.rock, callback_data: 'rps:rock' },
        { text: RPS.paper, callback_data: 'rps:paper' },
        { text: RPS.scissors, callback_data: 'rps:scissors' },
      ]],
    },
  });
}

async function rpsPlay(env, cb, choice) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'rps') return answerCallback(env, cb.id, 'مفيش مباراة شغالة.');
  if (cb.from.id !== state.player) return answerCallback(env, cb.id, LIVE.notPlaying(escapeHtml(displayName(cb.from))));
  const bot = pick(Object.keys(RPS));
  let line;
  if (choice === bot) line = 'تعادل 🤝';
  else if (BEATS[choice] === bot) { state.score += 1; line = 'كسبت الجولة 🎉'; }
  else { state.bot += 1; line = 'أنا كسبت الجولة 😎'; }

  const done = state.score === 2 || state.bot === 2;
  const body =
    `أنا: ${RPS[bot]} — إنت: ${RPS[choice]}\n${line}\n` +
    `النتيجة: إنت ${ar(state.score)} · أنا ${ar(state.bot)}`;
  if (done) {
    end(chatId);
    if (state.score > state.bot) {
      await award(env, chatId, state.player, 5);
      await answerCallback(env, cb.id, 'كسبت 🏆');
      return edit(env, chatId, cb.message.message_id, `${body}\n\n🏆 ${escapeHtml(state.name)} كسب المباراة وخد <b>2</b> نقطة.`);
    }
    await answerCallback(env, cb.id, 'أنا كسبت 😎');
    return edit(env, chatId, cb.message.message_id, `${body}\n\nأنا كسبت المباراة 😎 جرّب تاني.`);
  }
  await answerCallback(env, cb.id, line);
  return edit(env, chatId, cb.message.message_id, body, {
    reply_markup: {
      inline_keyboard: [[
        { text: RPS.rock, callback_data: 'rps:rock' },
        { text: RPS.paper, callback_data: 'rps:paper' },
        { text: RPS.scissors, callback_data: 'rps:scissors' },
      ]],
    },
  });
}

// ---------------- 3) تخمين الرقم ----------------

async function startNumGuessImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  setGame(chatId, { type: 'num', answer: 1 + Math.floor(Math.random() * 100), tries: 0 });
  return send(env, chatId, '🔢 <b>خمّن الرقم</b>\nفكرت في رقم من 1 لـ100. اكتبوا أرقامكم، وأنا هقول أكبر ولا أصغر.');
}

// ---------------- 4) تحدي سريع ----------------

const FAST = ['مذاكره', 'امتحانات', 'هندسه', 'كيمياء', 'تاريخ', 'جغرافيا', 'فيزياء', 'احياء', 'مدرسه', 'اجازه'];

async function startFastImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const word = pick(FAST);
  setGame(chatId, { type: 'fast', answer: normalise(word), started: Date.now() });
  const letters = scrambleWord(word);
  return send(env, chatId, `⚡ <b>تحدي سريع</b>\nرتّب الحروف: <b>${letters}</b>\nأول واحد يكتب الكلمة الصح.`);
}

// ---------------- 5) أسئلة ثقافية ----------------

const QUIZ_BASE = 5;

/** بونص الستريك: 3 صح ورا بعض = 5 نقط زيادة، 5 = 10، 10 = 20. */
function quizBonus(streak) {
  if (streak >= 10) return 20;
  if (streak >= 5) return 10;
  if (streak >= 3) return 5;
  return 0;
}

/** جلسة كويز: الجولة الحالية ومجموع النقط — عشان اللعبة تبقى ١٠ أسئلة بنتيجة. */
async function loadQuizSession(env, chatId) {
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`quizsess:${chatId}`]).catch(() => null);
  if (!row?.value) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

async function saveQuizSession(env, chatId, session) {
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    `quizsess:${chatId}`, JSON.stringify(session), new Date().toISOString(),
  ]).catch(() => {});
}

async function clearQuizSession(env, chatId) {
  await run(env, 'DELETE FROM state WHERE key = ?', [`quizsess:${chatId}`]).catch(() => {});
}

async function startQuizImpl(env, message, settings, category = null) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const q = await pickQuestion(env, chatId, category);
  const id = Date.now().toString(36);
  const totalRounds = Math.max(1, Number(settings?.game_rounds ?? 10));
  let session = await loadQuizSession(env, chatId);
  if (!session || session.round > session.total) {
    session = { round: 1, total: totalRounds, score: 0, at: Date.now() };
    await saveQuizSession(env, chatId, session);
  }
  const roundLine = `\n<i>جولة ${ar(session.round)} من ${ar(session.total)} · مجموعك ${ar(session.score)}</i>`;
  const timer = Number(settings?.game_timers?.quiz ?? 30);
  setGame(chatId, { type: 'quiz', id, q, asked: Date.now(), deadline: timer > 0 ? Date.now() + timer * 1000 : 0 });
  await rememberQuestion(env, chatId, q);
  return send(
    env,
    chatId,
    `❓ <b>${q.cat}</b>\n<b>${rtlSafe(q.q)}</b>${roundLine}`,
    // اختيارين في السطر: أزرار أوسع وأسهل في الضغط من أربعة مضغوطين
    {
      reply_markup: {
        inline_keyboard: [
          q.options.slice(0, 2).map((opt, i) => ({ text: opt, callback_data: `qa:${id}:${i}` })),
          q.options.slice(2).map((opt, i) => ({ text: opt, callback_data: `qa:${id}:${i + 2}` })),
        ],
      },
    },
  );
}

async function quizAnswer(env, cb, id, index) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'quiz' || state.id !== id) return answerCallback(env, cb.id, 'السؤال ده خلص.');
  if (Number(index) !== state.q.answer) {
    await resetStreak(env, chatId, cb.from.id);
    return answerCallback(env, cb.id, 'غلط يا صاحبي، جرّب تاني.');
  }
  end(chatId);
  const streak = await bumpStreak(env, chatId, cb.from.id);
  const bonus = quizBonus(streak);
  const total = QUIZ_BASE + bonus;
  await award(env, chatId, cb.from.id, total);
  await answerCallback(env, cb.id, `صح 🎉 ${ar(total)} نقط`);
  // نتيجة الجلسة: بعد آخر جولة بنقفل ونطلع النتيجة النهائية بدل سؤال جديد.
  const sess = await loadQuizSession(env, chatId);
  let finalLine = '';
  if (sess) {
    sess.score = Number(sess.score || 0) + total;
    if (Number(sess.round) >= Number(sess.total)) {
      await clearQuizSession(env, chatId);
      finalLine = `\n\n🏁 <b>خلصت ${ar(sess.total)} أسئلة</b> · مجموعك <b>${ar(sess.score)}</b> نقط\n<i>اكتب «كويز» تبدأ جولة جديدة</i>`;
    } else {
      sess.round = Number(sess.round) + 1;
      await saveQuizSession(env, chatId, sess);
    }
  }
  const streakLine = bonus
    ? `\n🔥 ستريك ${ar(streak)} · بونص ${ar(bonus)} نقط زيادة`
    : streak > 1
      ? `\n🔥 ستريك ${ar(streak)}`
      : '';
  // من غير خطوط فاصلة ولا كلام زيادة — وزرارين يكمّل بيهم على طول
  return postVerdict(
    env,
    chatId,
    cb.message.message_id,
    `✅ <b>إجابتك صح</b> · ${escapeHtml(displayName(cb.from))}\n<b>${rtlSafe(state.q.q)}</b>\nالإجابة الصح: <b>${state.q.options[state.q.answer]}</b>\n🪙 ${ar(total)} نقط${streakLine}${finalLine}`,
    `🧠 <b>سؤال</b>\n${rtlSafe(state.q.q)}`,
    'g:quiz',
  );
}

// ---------------- 6) لودو ----------------

async function startLudoImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const solo = isPrivateChat(chatId);
  setGame(chatId, {
    type: 'ludo',
    players: solo
      ? [
          { id: message.from.id, name: displayName(message.from), pos: 0 },
          { id: BOT_ID, name: BOT_NAME, pos: 0, bot: true },
        ]
      : [],
    turn: 0,
    started: solo,
    host: message.from.id,
  });
  const st = arena.get(chatId);
  if (solo) {
    return send(env, chatId, `${ludoText(st)}\n${pick(BOT_TAUNTS.start)}`, {
      reply_markup: { inline_keyboard: [[{ text: '🎲 ارمي', callback_data: 'ld:roll' }]] },
    });
  }
  return send(env, chatId, ludoText(st), {
    reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'ld:join' }], [{ text: '🚀 ابدأ', callback_data: 'ld:go' }]] },
  });
}

function ludoText(state) {
  if (!state.started) {
    const names = state.players.map((p) => escapeHtml(p.name)).join(' · ') || 'لسه محدش سجّل';
    return `🎲 <b>لودو</b>\nاللاعبين: ${names}\nمن 2 لـ4 لاعبين. كل واحد يضغط «سجّلني»، وبعدين «ابدأ».\nأول واحد يوصل 30 بياخد اللعبة. لو وقفت على لاعب، بيرجع 3 خطوات.`;
  }
  const lines = state.players.map((p, i) => `${i === state.turn ? '👉' : '▫️'} ${escapeHtml(p.name)}: ${ar(p.pos)}/30`);
  return `🎲 <b>لودو</b>\n${lines.join('\n')}\n\nدور ${escapeHtml(state.players[state.turn].name)} — ارمي الزهر.`;
}

/** رمية واحدة للاعب الحالي. */
function ludoRollOnce(state) {
  const current = state.players[state.turn];
  const die = 1 + Math.floor(Math.random() * 6);
  current.pos = Math.min(30, current.pos + die);
  let note = `${escapeHtml(current.name)} رمى ${ar(die)}.`;
  const other = state.players.find((p, i) => i !== state.turn && p.pos === current.pos && p.pos !== 0);
  if (other) {
    other.pos = Math.max(0, other.pos - 3);
    note += ` وقف على ${escapeHtml(other.name)}، رجّعه 3 خطوات.`;
  }
  return { note, won: current.pos >= 30, player: current };
}

async function ludoEnd(env, chatId, cb, state, player, note) {
  end(chatId);
  const human = state.players.find((p) => !p.bot);
  if (player.bot && human) {
    const rec = await botResult(env, human.id, 'ludo', 'loss');
    await answerCallback(env, cb.id, 'خسرت');
    return edit(
      env,
      chatId,
      cb.message.message_id,
      `💀 <b>${BOT_NAME}</b> وصل 30 وكسب اللودو.\n${note}\n${pick(BOT_TAUNTS.botWin)}\n<i>نتيجتك معايا: ${ar(rec.wins)} كسبت · ${ar(rec.losses)} خسرت.</i>`,
    );
  }
  await award(env, chatId, player.id, 5);
  if (human) await botResult(env, human.id, 'ludo', 'win');
  await answerCallback(env, cb.id, 'وصلت 🏆');
  return edit(env, chatId, cb.message.message_id, `🏆 ${escapeHtml(player.name)} وصل 30 وكسب اللودو!\n${note}\nخد <b>5</b> نقط.`);
}

async function ludoCallback(env, cb, action) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'ludo') return answerCallback(env, cb.id, 'مفيش لودو شغالة.');
  if (action === 'join') {
    if (state.started) return answerCallback(env, cb.id, 'اللعبة بدأت خلاص.');
    if (state.players.some((p) => p.id === cb.from.id)) return answerCallback(env, cb.id, 'إنت مسجّل خلاص.');
    if (state.players.length >= 4) return answerCallback(env, cb.id, 'الملعب كامل (4 لاعبين).');
    state.players.push({ id: cb.from.id, name: displayName(cb.from), pos: 0 });
    await answerCallback(env, cb.id, 'سجّلتك 🎯');
    return edit(env, chatId, cb.message.message_id, ludoText(state), {
      reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'ld:join' }], [{ text: '🚀 ابدأ', callback_data: 'ld:go' }]] },
    });
  }
  if (action === 'go') {
    if (state.started) return answerCallback(env, cb.id, 'شغالة خلاص.');
    if (state.players.length < 2) state.players.push({ id: BOT_ID, name: BOT_NAME, pos: 0, bot: true });
    state.started = true;
    state.turn = 0;
    await answerCallback(env, cb.id, 'يلا بينا 🚀');
    return edit(env, chatId, cb.message.message_id, ludoText(state), {
      reply_markup: { inline_keyboard: [[{ text: '🎲 ارمي', callback_data: 'ld:roll' }]] },
    });
  }
  if (action === 'roll') {
    if (!state.started) return answerCallback(env, cb.id, 'اللعبة لسه ما بدأتش.');
    const current = state.players[state.turn];
    if (cb.from.id !== current.id) return answerCallback(env, cb.id, `دور ${escapeHtml(current.name)} مش إنت.`);
    const first = ludoRollOnce(state);
    let note = first.note;
    if (first.won) return ludoEnd(env, chatId, cb, state, first.player, note);
    state.turn = (state.turn + 1) % state.players.length;
    // دور البوت؟ بيرمي على طول
    if (state.players[state.turn]?.bot) {
      const botRoll = ludoRollOnce(state);
      note += `\n${botRoll.note}`;
      if (botRoll.won) return ludoEnd(env, chatId, cb, state, botRoll.player, note);
      state.turn = (state.turn + 1) % state.players.length;
    }
    await answerCallback(env, cb.id, note);
    return edit(env, chatId, cb.message.message_id, `${ludoText(state)}\n\n${note}`, {
      reply_markup: { inline_keyboard: [[{ text: '🎲 ارمي', callback_data: 'ld:roll' }]] },
    });
  }
  return answerCallback(env, cb.id, '');
}

// ---------------- 7) دومينو ----------------

async function startDominoImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const solo = isPrivateChat(chatId);
  setGame(chatId, {
    type: 'domino',
    players: solo
      ? [
          { id: message.from.id, name: displayName(message.from), hand: [] },
          { id: BOT_ID, name: BOT_NAME, hand: [], bot: true },
        ]
      : [],
    turn: 0,
    left: null,
    right: null,
    started: false,
  });
  const st = arena.get(chatId);
  if (solo) {
    dealDomino(st);
    st.started = true;
    return send(env, chatId, `${dominoText(st)}\n${pick(BOT_TAUNTS.start)}`, {
      reply_markup: { inline_keyboard: [dominoHand(st.players[st.turn].hand)] },
    });
  }
  return send(env, chatId, '🧱 <b>دومينو</b>\nسجّلوا نفسكم (2 لاعبين)، وبعدين ابدأ. كل واحد 5 قطع، واللي يخلص قبل التاني يكسب.', {
    reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'dm:join' }], [{ text: '🚀 ابدأ', callback_data: 'dm:go' }]] },
  });
}

/** توزيع القطع مع ضمان إن فيه حركة من الأول. */
function dealDomino(state) {
  let tiles = [];
  for (let a = 0; a <= 6; a += 1) for (let b = a; b <= 6; b += 1) tiles.push([a, b]);
  for (let deal = 0; deal < 40; deal += 1) {
    tiles = shuffle(tiles);
    state.players[0].hand = tiles.slice(0, 5);
    state.players[1].hand = tiles.slice(5, 10);
    const start = tiles[10] || [3, 3];
    state.left = start[0];
    state.right = start[1];
    state.turn = 0;
    if (advanceToPlayable(state)) break;
  }
}

/** بيلعب قطعة ويرجع ok / win / invalid. */
function playDominoTile(state, player, index) {
  const tile = player.hand[index];
  if (!tile) return 'invalid';
  const fits = tile[0] === state.left || tile[1] === state.left || tile[0] === state.right || tile[1] === state.right;
  if (!fits) return 'invalid';
  if (tile[1] === state.left || tile[0] === state.left) state.left = tile[0] === state.left ? tile[1] : tile[0];
  else state.right = tile[0] === state.right ? tile[1] : tile[0];
  player.hand.splice(index, 1);
  return player.hand.length ? 'ok' : 'win';
}

/** دور البوت: بيلعب أول قطعة تمشي. */
function dominoBotTurn(state) {
  const bot = state.players[state.turn];
  if (!bot?.bot) return null;
  const idx = bot.hand.findIndex((t) => t[0] === state.left || t[1] === state.left || t[0] === state.right || t[1] === state.right);
  if (idx < 0) return { played: false };
  const res = playDominoTile(state, bot, idx);
  return { played: true, res, tile: bot.hand[idx] || null };
}

function dominoHand(tiles) {
  return tiles.map((t, i) => ({ text: `${t[0]}|${t[1]}`, callback_data: `dm:p:${i}` }));
}

function canPlayTile(player, state) {
  return player.hand.some((t) => t[0] === state.left || t[1] === state.left || t[0] === state.right || t[1] === state.right);
}

/** يخلي الدور على واحد عنده قطعة تمشي. بيرجع false لو الاتنين واقفين. */
function advanceToPlayable(state) {
  const [a, b] = state.players;
  if (!canPlayTile(a, state) && !canPlayTile(b, state)) return false;
  if (!canPlayTile(state.players[state.turn], state)) state.turn = (state.turn + 1) % 2;
  return true;
}

async function dominoCallback(env, cb, action, arg) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'domino') return answerCallback(env, cb.id, 'مفيش دومينو شغالة.');
  if (action === 'join') {
    if (state.started) return answerCallback(env, cb.id, 'بدأت خلاص.');
    if (state.players.length >= 2) return answerCallback(env, cb.id, 'لاعبين بس.');
    if (state.players.some((p) => p.id === cb.from.id)) return answerCallback(env, cb.id, 'إنت مسجّل.');
    state.players.push({ id: cb.from.id, name: displayName(cb.from), hand: [] });
    await answerCallback(env, cb.id, 'سجّلتك 🎯');
    return edit(env, chatId, cb.message.message_id, '🧱 <b>دومينو</b>\nاللاعبين: ' + state.players.map((p) => escapeHtml(p.name)).join(' · '), {
      reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'dm:join' }], [{ text: '🚀 ابدأ', callback_data: 'dm:go' }]] },
    });
  }
  if (action === 'go') {
    if (state.players.length < 2) state.players.push({ id: BOT_ID, name: BOT_NAME, hand: [], bot: true });
    dealDomino(state);
    state.started = true;
    await answerCallback(env, cb.id, 'يلا 🚀');
    return send(env, chatId, dominoText(state), { reply_markup: { inline_keyboard: [dominoHand(state.players[state.turn].hand)] } });
  }
  if (action === 'p') {
    const current = state.players[state.turn];
    if (cb.from.id !== current.id) return answerCallback(env, cb.id, `دور ${escapeHtml(current.name)}.`);
    const played = playDominoTile(state, current, Number(arg));
    if (played === 'invalid') return answerCallback(env, cb.id, 'القطعة دي مش بتمشي على الأطراف.');
    if (played === 'win') {
      end(chatId);
      if (current.bot) {
        const human = state.players.find((p) => !p.bot);
        if (human) await botResult(env, human.id, 'domino', 'loss');
        await answerCallback(env, cb.id, 'خسرت');
        return edit(env, chatId, cb.message.message_id, `💀 <b>${BOT_NAME}</b> خلّص قطعه وكسب الدومينو.\n${pick(BOT_TAUNTS.botWin)}`);
      }
      await award(env, chatId, current.id, 4);
      const human = state.players.find((p) => !p.bot);
      if (human) await botResult(env, human.id, 'domino', 'win');
      await answerCallback(env, cb.id, 'خلصت 🏆');
      return edit(env, chatId, cb.message.message_id, `🏆 ${escapeHtml(current.name)} خلّص قطعه وكسب الدومينو.\nخد <b>4</b> نقط.`);
    }
    // لو اللي بعده مش عنده قطعة تمشي، بنعدّيه. ولو الاتنين واقفين، اللي قطعه أقل يكسب.
    state.turn = (state.turn + 1) % 2;
    if (!canPlayTile(state.players[state.turn], state)) {
      if (!canPlayTile(current, state)) {
        const [a, b] = state.players;
        const winner = a.hand.length <= b.hand.length ? a : b;
        end(chatId);
        await award(env, chatId, winner.id, 4);
        return edit(env, chatId, cb.message.message_id, `🧱 الاتنين وقفوا. ${escapeHtml(winner.name)} كان أقرب للفوز وكسب الدومينو.\nخد <b>4</b> نقط.`);
      }
      state.turn = (state.turn + 1) % 2;
    }
    // دور البوت: بيلعب على طول
    let botNote = '';
    for (let guard = 0; guard < 12 && state.players[state.turn]?.bot; guard += 1) {
      const turn = dominoBotTurn(state);
      if (!turn?.played) break;
      if (turn.res === 'win') {
        end(chatId);
        const human = state.players.find((p) => !p.bot);
        if (human) await botResult(env, human.id, 'domino', 'loss');
        await answerCallback(env, cb.id, 'خسرت');
        return edit(env, chatId, cb.message.message_id, `💀 <b>${BOT_NAME}</b> خلّص قطعه وكسب الدومينو.\n${pick(BOT_TAUNTS.botWin)}`);
      }
      botNote = '\nالبوت لعب قطعة.';
      state.turn = (state.turn + 1) % 2;
      if (canPlayTile(state.players[state.turn], state)) break; // البشر يلعب
      if (!canPlayTile(state.players[(state.turn + 1) % 2], state)) {
        // الاتنين واقفين: اللي قطعه أقل يكسب
        const [a, b] = state.players;
        const winner = a.hand.length <= b.hand.length ? a : b;
        end(chatId);
        const human = state.players.find((p) => !p.bot);
        if (human && winner.bot) await botResult(env, human.id, 'domino', 'loss');
        if (human && !winner.bot) await botResult(env, human.id, 'domino', 'win');
        if (!winner.bot) await award(env, chatId, winner.id, 4);
        return edit(
          env,
          chatId,
          cb.message.message_id,
          `🧱 الاتنين وقفوا. ${escapeHtml(winner.name)} كان أقرب للفوز وكسب الدومينو.`,
        );
      }
      state.turn = (state.turn + 1) % 2; // البوت يكمّل
    }
    await answerCallback(env, cb.id, 'اتلعب ✅');
    const next = state.players[state.turn];
    return send(env, chatId, `${dominoText(state)}\n\nدور ${escapeHtml(next.name)}${botNote}`, {
      reply_markup: { inline_keyboard: [dominoHand(next.hand)] },
    });
  }
  return answerCallback(env, cb.id, '');
}

function dominoText(state) {
  return `🧱 <b>دومينو</b>\nالأطراف: ${ar(state.left)} ←→ ${ar(state.right)}\n` +
    state.players.map((p, i) => `${i === state.turn ? '👉' : '▫️'} ${escapeHtml(p.name)}: ${ar(p.hand.length)} قطع`).join('\n');
}

// ---------------- 8) مافيا ----------------

// ---------------- مافيا ضد البوت (الخاص) ----------------

const MAFIA_NAMES = ['علي', 'سلمى', 'كريم', 'نور', 'حسن', 'مريم'];
const MAFIA_LINES = {
  night: ['🌙 نزل الليل… والمافيا بتتحرك.', '🌙 الكل نايم، إلا واحد.', '🌙 الليل جه، وواحد مش هيكمّل معانا.'],
  caught: ['كده خلصتوا المافيا؟ مش هينفع 😂', 'برافو… بس متفرحوش أوي.'],
  wrong: ['معلش، ده كان بريء 😅', 'غلط يا معلم، دمه في رقبتك.'],
  win: ['خلاص، البلد بقت ليا 😈', 'قلتلك بلاش تثق في حد 😎'],
};

function mafiaBotText(state) {
  const alive = state.players.filter((p) => p.alive && !p.me);
  return (
    `🕵️ <b>مافيا</b> · جولة ${ar(state.round)}\n` +
    `إنت: <b>${escapeHtml(state.me.name)}</b> (بريء)\n` +
    `فاضلين: ${alive.map((p) => escapeHtml(p.name)).join(' · ') || 'مفيش'}\n\n` +
    (state.lastEvent ? `${state.lastEvent}\n\n` : '') +
    'صوّت على اللي شاكك فيه 👇'
  );
}

function mafiaBotKeyboard(state) {
  const alive = state.players.filter((p) => p.alive && !p.me);
  return {
    inline_keyboard: [...alive.map((p) => [{ text: `🗳️ ${p.name}`, callback_data: `mfb:vote:${p.id}` }])],
  };
}

export async function startMafiaBot(env, message) {
  const chatId = message.chat.id;
  const me = { id: message.from.id, name: displayName(message.from), alive: true, me: true };
  const names = shuffle(MAFIA_NAMES).slice(0, 4);
  const mafiaIndex = Math.floor(Math.random() * names.length);
  const players = [me, ...names.map((n, i) => ({ id: 900 + i, name: n, alive: true, mafia: i === mafiaIndex }))];
  setGame(chatId, { type: 'mafia_bot', players, me, round: 1, phase: 'vote', lastEvent: pick(MAFIA_LINES.night) });
  const state = arena.get(chatId);
  return send(env, chatId, mafiaBotText(state), { reply_markup: mafiaBotKeyboard(state) });
}

export async function mafiaBotCallback(env, cb, action, arg) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'mafia_bot') return answerCallback(env, cb.id, 'مفيش مافيا شغالة.');
  if (action !== 'vote') return answerCallback(env, cb.id, '');
  const target = state.players.find((p) => p.id === Number(arg) && p.alive);
  if (!target) return answerCallback(env, cb.id, 'ده مش موجود.');
  const human = state.players.find((p) => p.me);
  if (target.mafia) {
    end(chatId);
    const rec = await botResult(env, human.id, 'mafia', 'win');
    await award(env, chatId, human.id, 5);
    await answerCallback(env, cb.id, 'كسبت 🎉');
    return editMessage(
      env,
      chatId,
      cb.message.message_id,
      `🏆 <b>${escapeHtml(target.name)}</b> كان المافيا! خلّصتها في ${ar(state.round)} جولة.\n${pick(MAFIA_LINES.caught)}\n<i>نتيجتك معايا: ${ar(rec.wins)} كسبت · ${ar(rec.losses)} خسرت.</i>`,
    );
  }
  // بريء اتشال: الليل والمافيا بتاخد واحد
  target.alive = false;
  const aliveBots = state.players.filter((p) => p.alive && !p.me);
  const victim = aliveBots.length ? pick(aliveBots) : null;
  if (victim) victim.alive = false;
  const left = state.players.filter((p) => p.alive && !p.me);
  state.round += 1;
  state.lastEvent = `${pick(MAFIA_LINES.wrong)}${victim ? `\nوفي الليل، <b>${escapeHtml(victim.name)}</b> اتشال.` : ''}`;
  if (!left.length || left.every((p) => !p.mafia) === false && left.length <= 1) {
    end(chatId);
    const human2 = state.players.find((p) => p.me);
    const rec = await botResult(env, human2.id, 'mafia', 'loss');
    await answerCallback(env, cb.id, 'خسرت');
    return editMessage(
      env,
      chatId,
      cb.message.message_id,
      `😈 المافيا كسبت الجولة دي.\n${pick(MAFIA_LINES.win)}\n<i>نتيجتك معايا: ${ar(rec.wins)} كسبت · ${ar(rec.losses)} خسرت.</i>`,
    );
  }
  await answerCallback(env, cb.id, 'تمام');
  return editMessage(env, chatId, cb.message.message_id, mafiaBotText(state), { reply_markup: mafiaBotKeyboard(state) });
}

async function startMafiaImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  if (isPrivateChat(chatId)) return startMafiaBot(env, message);
  setGame(chatId, { type: 'mafia', phase: 'join', players: [], host: message.from.id, round: 0 });
  return send(env, chatId, '🕵️ <b>مافيا</b>\nسجّلوا نفسكم (4 على الأقل). كل واحد هياخد دوره في الخاص.\nمفيش كلام في الخاص مع حد — اللي يخالف بيخرج.', {
    reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'mf:join' }], [{ text: '🚀 ابدأ', callback_data: 'mf:go' }]] },
  });
}

function mafiaAlive(state) {
  return state.players.filter((p) => p.alive);
}

async function mafiaCallback(env, cb, action, arg) {
  let chatId = cb.message.chat.id;
  let state = arena.get(chatId);
  // أوامر الليل بتيجي من الخاص، واللعبة متخزنة على آيدي الجروب — فبندور على اللعبة اللي فيها اللاعب ده.
  if ((!state || state.type !== 'mafia') && cb.message?.chat?.type === 'private') {
    for (const [id, game] of arena) {
      if (game.type === 'mafia' && game.players?.some((p) => p.id === cb.from.id)) { chatId = id; state = game; }
    }
  }
  if (!state || state.type !== 'mafia') return answerCallback(env, cb.id, 'مفيش مافيا شغالة.');
  if (action === 'join') {
    if (state.phase !== 'join') return answerCallback(env, cb.id, 'اللعبة بدأت.');
    if (state.players.some((p) => p.id === cb.from.id)) return answerCallback(env, cb.id, 'إنت مسجّل.');
    if (state.players.length >= 10) return answerCallback(env, cb.id, 'العدد كامل (10).');
    state.players.push({ id: cb.from.id, name: displayName(cb.from), alive: true, role: null });
    await logGame(env, chatId, 'mafia', 'join', { actor: cb.from.id, detail: 'اللاعب رقم ' + state.players.length });
    await answerCallback(env, cb.id, 'سجّلتك 🎯');
    return edit(env, chatId, cb.message.message_id, `🕵️ <b>مافيا</b>\nاللاعبين (${ar(state.players.length)}): ${state.players.map((p) => escapeHtml(p.name)).join(' · ')}`, {
      reply_markup: { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'mf:join' }], [{ text: '🚀 ابدأ', callback_data: 'mf:go' }]] },
    });
  }
  if (action === 'go') {
    if (cb.from.id !== state.host) return answerCallback(env, cb.id, 'صاحب اللعبة بس اللي يبدأ.');
    if (state.players.length < 4) return answerCallback(env, cb.id, 'محتاج 4 لاعبين على الأقل.');
    const shuffled = shuffle(state.players);
    const mafiaCount = Math.max(1, Math.floor(shuffled.length / 4));
    shuffled.forEach((p, i) => {
      p.role = i < mafiaCount ? 'مافيا' : i === mafiaCount ? 'دكتور' : i === mafiaCount + 1 ? 'شريف' : 'مواطن';
    });
    state.phase = 'night';
    state.round = 1;
    await logGame(env, chatId, 'mafia', 'start', { actor: cb.from.id, detail: state.players.map((p) => p.id + ':' + p.role).join(' · ') });
    state.kill = null;
    state.save = null;
    state.check = null;
    await answerCallback(env, cb.id, 'الأدوار اتوزّعت، شوف الخاص.');
    for (const p of state.players) {
      const sent = await sendMessage(env, p.id, `🕵️ دورك في مافيا: <b>${p.role}</b>\n${p.role === 'مافيا' ? 'اختار ضحية كل ليلة.' : p.role === 'دكتور' ? 'اختار واحد تحميه كل ليلة.' : p.role === 'شريف' ? 'اختار واحد تعرف حقيقته.' : 'صوّت في النهار على اللي تشك فيه.'}`);
      if (!sent?.ok) await logGame(env, chatId, 'mafia', 'dm_failed', { actor: p.id, detail: sent?.description || 'send failed' });
    }
    const mafia = state.players.filter((p) => p.role === 'مافيا');
    for (const m of mafia) {
      await sendMessage(env, m.id, '🌙 <b>الليل</b> — اختار الضحية:', {
        reply_markup: { inline_keyboard: mafiaAlive(state).filter((p) => p.role !== 'مافيا').map((p) => [{ text: p.name, callback_data: `mf:kill:${p.id}` }]) },
      });
    }
    for (const d of state.players.filter((p) => p.role === 'دكتور')) {
      await sendMessage(env, d.id, '🌙 <b>الليل</b> — اختار واحد تحميه:', {
        reply_markup: { inline_keyboard: mafiaAlive(state).map((p) => [{ text: p.name, callback_data: `mf:save:${p.id}` }]) },
      });
    }
    for (const s of state.players.filter((p) => p.role === 'شريف')) {
      await sendMessage(env, s.id, '🌙 <b>الليل</b> — اختار واحد تعرف حقيقته:', {
        reply_markup: { inline_keyboard: mafiaAlive(state).filter((p) => p.id !== s.id).map((p) => [{ text: p.name, callback_data: `mf:check:${p.id}` }]) },
      });
    }
    return send(env, chatId, `🌙 <b>الليل الأول</b>\nالمافيا والدكتور والشريف بيختاروا في الخاص. استنوا شوية.`);
  }
  if (['kill', 'save', 'check'].includes(action)) {
    const actor = state.players.find((p) => p.id === cb.from.id);
    if (!actor) return answerCallback(env, cb.id, 'إنت مش في اللعبة.');
    const target = state.players.find((p) => p.id === Number(arg));
    if (!target) return answerCallback(env, cb.id, 'اللاعب ده مش موجود.');
    if (action === 'check') {
      state.check = target.id;
      await answerCallback(env, cb.id, `حقيقة ${target.name}: ${target.role}`);
      return true;
    }
    state[action] = target.id;
    await logGame(env, chatId, 'mafia', action, { actor: cb.from.id, target: target.id });
    await answerCallback(env, cb.id, action === 'kill' ? 'الضحية اتحددت 🤫' : 'الحماية اتحددت 🛡');
    return true;
  }
  if (action === 'vote') {
    if (state.phase !== 'day') return answerCallback(env, cb.id, 'مفيش تصويت دلوقتي.');
    const voter = state.players.find((p) => p.id === cb.from.id);
    if (!voter || !voter.alive) return answerCallback(env, cb.id, 'إنت مش من الأحياء.');
    state.votes = state.votes || {};
    state.votes[cb.from.id] = Number(arg);
    await logGame(env, chatId, 'mafia', 'vote', { actor: cb.from.id, target: Number(arg) });
    await answerCallback(env, cb.id, 'صوتك اتسجل 🗳');
    return true;
  }
  return answerCallback(env, cb.id, '');
}

/** بينفّذ نهاية الليل وبداية النهار — بيتنادى من رسالة في الجروب أو من الأمر «ليل خلص». */
async function mafiaResolveNightImpl(env, chatId) {
  const state = arena.get(chatId);
  if (!state || state.type !== 'mafia' || state.phase !== 'night') return false;
  const victim = state.players.find((p) => p.id === state.kill);
  const saved = state.save && state.save === state.kill;
  let line = '🌞 <b>النهار</b>\n';
  if (victim && !saved) {
    victim.alive = false;
    line += `${escapeHtml(victim.name)} اتقتل في الليل.`;
  } else if (victim && saved) {
    line += 'الدكتور لحّق واحد قبل ما يموت. مفيش ضحايا.';
  } else {
    line += 'المافيا ما اختارتش حد.';
  }
  state.phase = 'day';
  await logGame(env, chatId, 'mafia', 'night_result', { target: victim ? victim.id : null, detail: victim ? (saved ? 'الدكتور لحّق' : 'مات') : 'مفيش اختيار' });
  state.votes = {};
  state.kill = null;
  state.save = null;
  const alive = mafiaAlive(state);
  const mafiaLeft = alive.filter((p) => p.role === 'مافيا').length;
  if (mafiaLeft === 0) {
    await logGame(env, chatId, 'mafia', 'end', { detail: 'المواطنين كسبوا' });
    end(chatId);
    return send(env, chatId, `${line}\n\n🏆 المواطنين كسبوا! المافيا خلصت.`);
  }
  if (mafiaLeft >= alive.length - mafiaLeft) {
    await logGame(env, chatId, 'mafia', 'end', { detail: 'المافيا كسبت' });
    end(chatId);
    return send(env, chatId, `${line}\n\n🕵️ المافيا كسبت! عددهم بقى أكبر من الباقي.`);
  }
  await send(env, chatId, `${line}\n\n🗳 صوّتوا على اللي تشكوا فيه:`, {
    reply_markup: { inline_keyboard: alive.map((p) => [{ text: p.name, callback_data: `mf:vote:${p.id}` }]) },
  });
  return true;
}

/** يحسب نتيجة تصويت النهار. */
async function mafiaResolveVoteImpl(env, chatId) {
  const state = arena.get(chatId);
  if (!state || state.type !== 'mafia' || state.phase !== 'day') return false;
  const tally = {};
  for (const id of Object.values(state.votes || {})) tally[id] = (tally[id] || 0) + 1;
  const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  if (!top) {
    await send(env, chatId, 'محدش صوّت. الليل جاي تاني.');
  } else {
    const out = state.players.find((p) => p.id === Number(top[0]));
    out.alive = false;
    await logGame(env, chatId, 'mafia', 'vote_result', { target: out.id, detail: 'خرج وكان ' + out.role });
    await send(env, chatId, `🗳 أكتر الأصوات على ${escapeHtml(out.name)} — خرج من اللعبة. وكان <b>${out.role}</b>.`);
    const alive = mafiaAlive(state);
    const mafiaLeft = alive.filter((p) => p.role === 'مافيا').length;
    if (mafiaLeft === 0 || mafiaLeft >= alive.length - mafiaLeft) {
      end(chatId);
      return send(env, chatId, mafiaLeft === 0 ? '🏆 المواطنين كسبوا!' : '🕵️ المافيا كسبت!');
    }
  }
  state.phase = 'night';
  state.round += 1;
  state.kill = null;
  state.save = null;
  const mafia = state.players.filter((p) => p.role === 'مافيا' && p.alive);
  for (const m of mafia) {
    await sendMessage(env, m.id, `🌙 <b>الليل ${ar(state.round)}</b> — اختار الضحية:`, {
      reply_markup: { inline_keyboard: mafiaAlive(state).filter((p) => p.role !== 'مافيا').map((p) => [{ text: p.name, callback_data: `mf:kill:${p.id}` }]) },
    });
  }
  return send(env, chatId, `🌙 <b>الليل ${ar(state.round)}</b> بدأ.`);
}

// ---------------- 9) كلمة السر ----------------

async function startPasswordImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  if (isPrivateChat(chatId)) {
    setGame(chatId, { type: 'pwd_bot', phase: 'describe', tries: 0, hints: [], expiresAt: Date.now() + GAME_TTL_MS });
    return send(
      env,
      chatId,
      '🔑 <b>كلمة السر</b>\nفكّر في أي كلمة، ووصفها لي في رسالة واحدة (من غير ما تكتبها) وأنا أحاول أخمّنها.\nعندك 3 تخمينات.',
    );
  }
  const [word] = pick(WORDS);
  const note = await send(env, chatId, `🔑 <b>كلمة السر لـ${escapeHtml(displayName(message.from))}:</b> ${word}\n<i>هتتمسح أول ما حد يكتب.</i>`);
  setGame(chatId, {
    type: 'password',
    answer: normalise(word),
    describer: message.from.id,
    tries: 0,
    noteId: note?.result?.message_id || null,
    expiresAt: Date.now() + GAME_TTL_MS,
  });
  return true;
}

// ---------------- 10) اوصف وخمن ----------------


async function startDescribeImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const item = pick(DESCRIBE_ITEMS);
  setGame(chatId, {
    type: 'describe',
    answer: normalise(item.a),
    answers: [normalise(item.a), ...(item.also || []).map((x) => normalise(x))],
    hints: item.h,
    shown: 1,
    tries: 0,
    expiresAt: Date.now() + GAME_TTL_MS,
  });
  return send(
    env,
    chatId,
    `🎯 <b>اوصف وخمن</b>\nهوصف حاجة، واللي يعرفها يكتبها هنا.\n——————————\nتلميح <b>${ar(1)}</b>: ${item.h[0]}\n<i>كل 4 محاولات غلط هينزل تلميح جديد.</i>`,
  );
}

/** زرارين بعد نهاية أي لعبة: نفس اللعبة تاني، أو لعبة غيرها. */
function againKeyboard(data) {
  return {
    inline_keyboard: [
      [{ text: '🎯 العب تاني', callback_data: data }],
      [{ text: '🎲 غيّر اللعبة', callback_data: 'c:games' }],
    ],
  };
}

// ---------------- 13) صح ولا غلط ----------------

async function startTrueFalseImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const [text, isTrue] = pick(TRUE_FALSE);
  const id = Date.now().toString(36);
  await closeOldCard(env, chatId);
  const tfTimer = Number(settings?.game_timers?.tf ?? 20);
  setGame(chatId, { type: 'tf', id, text, isTrue, asked: Date.now(), deadline: tfTimer > 0 ? Date.now() + tfTimer * 1000 : 0 });
  const cardText = `✅❌ <b>صح ولا غلط</b>\n<b>${escapeHtml(text)}</b>`;
  const res = await send(env, chatId, cardText, {
    reply_markup: { inline_keyboard: [[
      { text: '✅ صح', callback_data: `tf:${id}:1` },
      { text: '❌ غلط', callback_data: `tf:${id}:0` },
    ]] },
  });
  await rememberCard(env, chatId, res?.result?.message_id, cardText, { kind: 'tf' });
  return res;
}

async function trueFalseAnswer(env, cb, id, value) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'tf' || state.id !== id) return answerCallback(env, cb.id, 'السؤال ده خلص.');
  const picked = String(value) === '1';
  const truth = state.isTrue ? 'صح' : 'غلط';
  if (picked !== state.isTrue) {
    end(chatId);
    await answerCallback(env, cb.id, 'إجابتك غلط ❌');
    return postVerdict(
      env,
      chatId,
      cb.message.message_id,
      `❌ <b>إجابتك غلط</b> · ${escapeHtml(firstName(cb.from))}\n`
        + `<b>${escapeHtml(state.text)}</b>\n`
        + `الجملة دي <b>${truth}</b> — والإجابة الصح <b>${truth}</b>، مش ${picked ? 'صح' : 'غلط'}.\n`
        + '🪙 مفيش نقط المرة دي',
      `✅❌ <b>صح ولا غلط</b>\n<b>${escapeHtml(state.text)}</b>`,
      'g:tf',
    );
  }
  end(chatId);
  await award(env, chatId, cb.from.id, 5);
  await answerCallback(env, cb.id, 'إجابتك صح ✅ 5 نقط');
  return postVerdict(
    env,
    chatId,
    cb.message.message_id,
    `✅ <b>إجابتك صح</b> · ${escapeHtml(firstName(cb.from))}\n`
      + `<b>${escapeHtml(state.text)}</b>\n`
      + `الجملة دي <b>${truth}</b> — وإنت قلت صح.\n`
      + '🪙 <b>5 نقط</b>',
    `✅❌ <b>صح ولا غلط</b>\n<b>${escapeHtml(state.text)}</b>`,
    'g:tf',
  );
}

// ---------------- 14) أكمل المثل ----------------

async function startProverbImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const [first, missing, hint] = pick(PROVERBS);
  setGame(chatId, { type: 'proverb', answer: normalise(missing), first, missing, hint, tries: 0 });
  return send(env, chatId, `📜 <b>أكمل المثل</b>\n<b>${escapeHtml(first)} …</b>\nتلميح: ${hint}`);
}

async function proverbAnswer(env, message, state) {
  const chatId = message.chat.id;
  const said = normalise(messageText(message));
  if (!said) return false;
  if (said === state.answer) {
    end(chatId);
    await award(env, chatId, message.from.id, 5);
    await send(env, chatId, `✅ <b>${escapeHtml(displayName(message.from))}</b> كمّلها: <b>${escapeHtml(state.first)} ${escapeHtml(state.missing)}</b>\n🪙 5 نقط`, { reply_markup: againKeyboard('g:proverb') });
    return true;
  }
  state.tries = (state.tries || 0) + 1;
  if (state.tries === 3) {
    end(chatId);
    await send(env, chatId, `❌ خلصت المحاولات. المثل: <b>${escapeHtml(state.first)} ${escapeHtml(state.missing)}</b>`, { reply_markup: againKeyboard('g:proverb') });
    return true;
  }
  return false;
}


// ---------------- 15) أعلام ----------------

/**
 * 2026-12-29 · محمد (باج «قبرص»): المطابقة كانت حرفية، فـ«سعودية» مش «السعودية»
 * و«جمهورية مصر العربية» مش «مصر». بقت: الاسم · بدون «ال» · أي اسم بديل مسجّل.
 */
export function nameMatches(said, name) {
  const target = normalise(name);
  if (!target || !said) return false;
  const bare = (t) => t.replace(/^ال/, '');
  if (said === target || bare(said) === bare(target)) return true;
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    if (normalise(canonical) !== target) continue;
    const a = normalise(alias);
    if (said === a || bare(said) === bare(a)) return true;
  }
  return false;
}

async function startFlagImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const [name, capital, code] = await pickUnseen(env, chatId, COUNTRIES, `flagseen:${chatId}`, (x) => x[0]);
  setGame(chatId, { type: 'flag', answer: normalise(name), name, capital, code, tries: 0 });
  return send(env, chatId, `🚩 <b>أعلام</b>\n${flagEmoji(code)}\nاكتب اسم الدولة. تلميح: عاصمتها ${escapeHtml(capital)}`);
}

/** 2026-12-29 · تشخيص (جروب الاختبار بس): نبدأ علم دولة محددة عشان نختبر الإجابة بالظبط. */
export async function startFlagNamed(env, message, name) {
  const row = COUNTRIES.find((c) => normalise(c[0]) === normalise(name));
  if (!row) return { ok: false, error: 'unknown_country' };
  const chatId = message.chat.id;
  const [n2, capital, code] = row;
  setGame(chatId, { type: 'flag', answer: normalise(n2), name: n2, capital, code, tries: 0 });
  await send(env, chatId, `🚩 <b>أعلام</b>\n${flagEmoji(code)}\nاكتب اسم الدولة. تلميح: عاصمتها ${escapeHtml(capital)}`);
  return { ok: true, country: n2, capital };
}

async function flagAnswer(env, message, state) {
  const chatId = message.chat.id;
  const said = normalise(messageText(message));
  if (!said) return false;
  if (nameMatches(said, state.name)) {
    end(chatId);
    await award(env, chatId, message.from.id, 5);
    await send(env, chatId, `✅ <b>${escapeHtml(displayName(message.from))}</b> عرفها: <b>${escapeHtml(state.name)}</b> ${flagEmoji(state.code)}\n🪙 5 نقط`, { reply_markup: againKeyboard('g:flag') });
    return true;
  }
  state.tries = (state.tries || 0) + 1;
  if (state.tries === 3) {
    end(chatId);
    await send(env, chatId, `❌ خلصت المحاولات. العلم كان <b>${escapeHtml(state.name)}</b> ${flagEmoji(state.code)}`, { reply_markup: againKeyboard('g:flag') });
    return true;
  }
  return false;
}

// ---------------- 16) عواصم ----------------

async function startCapitalImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const [name, capital, code] = await pickUnseen(env, chatId, COUNTRIES, `capseen:${chatId}`, (x) => x[0]);
  setGame(chatId, { type: 'capital', answer: normalise(capital), name, capital, code, tries: 0 });
  return send(env, chatId, `🌍 <b>عواصم</b>\nإيه عاصمة <b>${escapeHtml(name)}</b>؟ ${flagEmoji(code)}`);
}

async function capitalAnswer(env, message, state) {
  const chatId = message.chat.id;
  const said = normalise(messageText(message));
  if (!said) return false;
  if (said === normalise(state.capital)) {
    end(chatId);
    await award(env, chatId, message.from.id, 5);
    await send(env, chatId, `✅ <b>${escapeHtml(displayName(message.from))}</b> صح: عاصمة ${escapeHtml(state.name)} هي <b>${escapeHtml(state.capital)}</b>\n🪙 5 نقط`, { reply_markup: againKeyboard('g:capital') });
    return true;
  }
  state.tries = (state.tries || 0) + 1;
  if (state.tries === 3) {
    end(chatId);
    await send(env, chatId, `❌ خلصت المحاولات. عاصمة ${escapeHtml(state.name)} هي <b>${escapeHtml(state.capital)}</b>`, { reply_markup: againKeyboard('g:capital') });
    return true;
  }
  return false;
}

// ---------------- الموجّه ----------------

async function handleArenaMessageImpl(env, message) {
  const chatId = message.chat.id;
  const state = arena.get(chatId);
  if (!state || message.from?.is_bot) return false;
  // اللعبة اللي محدش لعبها بتقفل لوحدها، مش تفضل ماسكة الجروب للأبد.
  if (state.expiresAt && Date.now() > state.expiresAt) {
    end(chatId);
    await send(env, chatId, 'خلص وقت اللعبة دي، مفيش حد عرفها. نبدأ واحدة تانية لما تحبوا.');
    return false;
  }
  const text = normalise(messageText(message));
  if (!text) return false;
  const userId = message.from.id;

  // 2026-12-30 · محمد: «محدش يقدر يقفل اللعبه الا اللي بدأها بس».
  if (text === 'الغاء' && state) {
    if (state.host && Number(userId) !== Number(state.host)) {
      await send(env, chatId, `القفل للي بدأ اللعبة بس (${mention(state.host, state.hostName || 'صاحبها')}).`);
      return true;
    }
    end(chatId);
    await send(env, chatId, LIVE.cancelled());
    return true;
  }

  if (state.type === 'ahkam') return ahkamMessage(env, message, state, text);

  if (state.type === 'chain' && state.started) return chainWord(env, message, state);

  if (state.type === 'num') {
    const n = Number(text.replace(/[0-9]/g, (d) => String('0123456789'.indexOf(d))));
    if (!Number.isFinite(n) || n < 1 || n > 100) return false;
    state.tries += 1;
    if (n === state.answer) {
      const points = state.tries <= 3 ? 5 : state.tries <= 6 ? 4 : 2;
      end(chatId);
      await award(env, chatId, userId, points);
      await send(env, chatId, `🎯 ${escapeHtml(displayName(message.from))} عرفها! الرقم كان <b>${ar(state.answer)}</b> في ${ar(state.tries)} محاولة.\nخد <b>${ar(points)}</b> نقط.`);
      return true;
    }
    await send(env, chatId, n < state.answer ? '⬆️ أكبر من كده.' : '⬇️ أصغر من كده.');
    return true;
  }

  if (state.type === 'fast') {
    if (text === state.answer) {
      end(chatId);
      await award(env, chatId, userId, 5);
      await send(env, chatId, `⚡ ${escapeHtml(displayName(message.from))} سبق الكل: <b>${state.answer}</b>\nخد <b>5</b> نقط.`);
      return true;
    }
    await send(env, chatId, NUDGE.wrongAnswer());
    return true;
  }

  if (state.type === 'pwd_bot') {
    if (text === 'صح' || text === 'ايوه' || text === 'أيوه') {
      if (state.phase !== 'confirm') return false;
      end(chatId);
      await award(env, chatId, userId, 3);
      await send(env, chatId, `🏆 عرفتها! خد <b>3</b> نقط.\n${pick(BOT_TAUNTS.userWin)}`);
      return true;
    }
    if (text === 'غلط' || text === 'لأ' || text === 'لا') {
      if (state.phase !== 'confirm') return false;
      state.tries += 1;
      if (state.tries >= 3) {
        end(chatId);
        await send(env, chatId, `خلاص، غلبتني 😅 خد <b>2</b> نقط على الوصف.`);
        await award(env, chatId, userId, 2);
        return true;
      }
      state.phase = 'describe';
      state.hints.push(state.lastGuess || '');
      await send(env, chatId, `طب وصّفها تاني بطريقة تانية، وأنا أحاول (${ar(3 - state.tries)} تخمين فاضل).`);
      return true;
    }
    if (state.phase !== 'describe') return false;
    if (text.length < 6) {
      await send(env, chatId, 'وصفك قصير أوي 😅 قولي جملة تفهمني الحاجة.');
      return true;
    }
    const asked = await askAi(env, {
      text: `الشخص بيوصف حاجة من غير ما يقول اسمها: «${text}»${state.hints.length ? `\nتخميناتك اللي طلعت غلط: ${state.hints.join('، ')}` : ''}\nاكتب تخمينك في كلمة أو كلمتين بس، من غير أي كلام تاني.`,
      meta: 'رد بكلمة واحدة أو كلمتين بس — تخمين الحاجة اللي بيوصفها. ممنوع أي شرح.',
    }).catch(() => ({ ok: false }));
    let guess = String(asked?.text || '').split(/[\n.،]/)[0].trim().slice(0, 40);
    guess = guess.replace(/[^\u0600-\u06FF\s]/g, '').trim(); // نشيل الأقواس والرموز
    if (!asked?.ok || !guess || /مش عارف|ماعرفش|معرفش/.test(guess)) guess = localGuess(text);
    state.lastGuess = guess;
    state.phase = 'confirm';
    await send(env, chatId, `تخميني: <b>${escapeHtml(guess || 'مش عارف')}</b>\nصح؟ اكتب «صح» أو «غلط».`);
    return true;
  }

  if (state.type === 'password' || state.type === 'describe') {
    if (state.noteId) {
      await deleteMessage(env, chatId, state.noteId).catch(() => {});
      state.noteId = null;
    }
    if (state.type === 'password' && userId === state.describer) return false;
    const accepted = state.answers || [state.answer];
    if (accepted.includes(text)) {
      const points = state.type === 'describe' ? (state.shown <= 1 ? 3 : state.shown === 2 ? 2 : 1) : 3;
      end(chatId);
      await award(env, chatId, userId, points);
      const after = state.type === 'describe' ? ` بعد ${ar(state.shown)} تلميح` : '';
      await send(env, chatId, `🏆 ${escapeHtml(displayName(message.from))} عرفها${after}: <b>${state.answer}</b>\nخد <b>${ar(points)}</b> نقط.`);
      return true;
    }
    if (state.type === 'describe' && state.hints[state.shown]) {
      state.tries = (state.tries || 0) + 1;
      if (state.tries % 4 === 0) {
        const last = state.shown === state.hints.length - 1;
        await send(env, chatId, `تلميح <b>${ar(state.shown + 1)}</b>: ${state.hints[state.shown]}${last ? '\n<i>ده آخر تلميح.</i>' : ''}`);
        state.shown += 1;
      }
    }
    return false;
  }

  if (state.type === 'proverb') {
    if (await proverbAnswer(env, message, state)) return true;
  }
  if (state.type === 'flag') {
    if (await flagAnswer(env, message, state)) return true;
  }
  if (state.type === 'capital') {
    if (await capitalAnswer(env, message, state)) return true;
  }
  if (state.type === 'mafia' && (text === 'ليل خلص' || text === 'خلص الليل')) {
    return mafiaResolveNight(env, chatId);
  }
  if (state.type === 'mafia' && (text === 'خلص التصويت' || text === 'التصويت خلص')) {
    return mafiaResolveVote(env, chatId);
  }
  // أي كلام تاني واللعبة شغالة: اللعبة بترد، مش الـAI. الكلام الغلط ميسيبش اللعبة تسكت.
  if (MENU_WORDS.has(text)) return false; // أوامر القايمة تعدي عادي وتقفل اللعبة
  const byText = ['flag', 'capital', 'tf', 'proverb', 'describe', 'fast', 'num', 'chain', 'password', 'pwd_bot'];
  if (byText.includes(state.type)) {
    // 2026-12-29 · محمد: نفس الرد مرتين ورا بعض بيبان باج — التاني بيقول إن دي آخر محاولة.
    if (state.type === 'flag') {
      await send(env, chatId, Number(state.tries || 0) >= 2 ? 'لسه مش دي — دي آخر محاولة 🤔' : NUDGE.wrongAnswer());
      return true;
    }
    await send(env, chatId, NUDGE.wrongAnswer());
    return true;
  }
  // 2026-12-29 · أمر معروف بيعدي عادي — اللعبة مش بتاكله.
  {
    const { isKnownCommand } = await import('./features.js');
    if (isKnownCommand(String(message?.text || message?.caption || ''))) return false;
  }
  // 2026-12-29 · محمد: الكلام العادي في الجروب ميردش عليه — حتى لو لعبة مفتوحة.
  // الرد بس لو الرسالة موجهة للبوت (منشن · رد على رسالته · «يا بوت + كلام»).
  const said = String(message?.text || message?.caption || '');
  const addressed = /@[A-Za-z0-9_]*bot\b/i.test(said)
    || Boolean(message?.reply_to_message?.from?.is_bot)
    || /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+\S/i.test(said);
  // 2026-12-29 · رسالة موجهة للبوت (منشن/رد) بتعدي للذكاء مش للعبة.
  if (addressed) return false;
  // 2026-12-29 · محمد: الكلام العادي في جروب فيه لعبة ميتنكّدش عليه. التنكيت بس لو
  // الرسالة شكلها محاولة إجابة (قصيرة) وبحد أقصى مرة كل ٩٠ ثانية للجروب.
  // 2026-12-31 · قرار main: معالج اللعبة ميردش على كلام مش إجابة. التنكيت ده كان بيرد
  // «مش فاهم 🙈…» على أي رسالة قصيرة في جروب فيه لعبة («شلونك») — بقى سكوت.
  return false;
}

/** أوامر بتعدي من اللعبة للقايمة. */
const MENU_WORDS = new Set([
  'الالعاب', 'العاب', 'الاعدادات', 'جروباتي', 'كل المميزات', 'المميزات', 'ابدا', 'ابدأ', 'help', 'مساعده',
  'القائمه', 'القايمه', 'قائمه', 'قائمة', 'الرئيسيه', 'الرئيسية', 'start', 'منيو', 'menu', 'home', 'هوم',
  'رجوع', 'توب', 'نقاطي', 'الغاء', 'المربعات', 'مربعات', 'همسه', 'همسة', 'صارحني', 'فزوره', 'فزورة',
]);

/** وقت آخر تنكيت في كل جروب — الكلام العادي مش هياخد رد. */
const NUDGE_GAP = new Map();

const NUDGE = {
  wrongAnswer: () => 'مش دي 😅 جرّب تاني — ولو عايز تخرج اكتب «الغاء».',
  useButtons: () => 'مش فاهم 🙈 لو عايز تلعب دوس على الأزرار اللي فوق، ولو عايز تخرج اكتب «الغاء».',
};

/** إعادة تشغيل اللعبة من نفس الشاشة. */
const RESTART = {
  hangman: (e, m, st) => startHangmanImpl(e, m, st),
  rps: (e, m, st) => startRpsImpl(e, m, st),
  num: (e, m, st) => startNumGuessImpl(e, m, st),
  fast: (e, m, st) => startFastImpl(e, m, st),
  quiz: (e, m, st) => startQuizImpl(e, m, st),
  ludo: (e, m, st) => startLudoImpl(e, m, st),
  domino: (e, m, st) => startDominoImpl(e, m, st),
  xo: (e, m, st) => startXoImpl(e, m, st),
  chain: (e, m, st) => startChainImpl(e, m, st),
  password: (e, m, st) => startPasswordImpl(e, m, st),
  pwd_bot: (e, m, st) => startPasswordImpl(e, m, st),
  describe: (e, m, st) => startDescribeImpl(e, m, st),
  mafia: (e, m, st) => startMafiaImpl(e, m, st),
  tf: (e, m, st) => startTrueFalseImpl(e, m, st),
  proverb: (e, m, st) => startProverbImpl(e, m, st),
  flag: (e, m, st) => startFlagImpl(e, m, st),
  capital: (e, m, st) => startCapitalImpl(e, m, st),
};

async function handleArenaCallbackImpl(env, cb) {
  const data = cb.data || '';
  if (data.startsWith('rs:') || data === 'cn:game') {
    const chatId = cb.message.chat.id;
    const state = arena.get(chatId);
    end(chatId);
    if (data === 'cn:game') {
      await answerCallback(env, cb.id, 'قفلتها');
      return editMessage(env, chatId, cb.message.message_id, '✖️ قفلت اللعبة. من «الالعاب» تبدأ واحدة تانية وقت ما تحب.');
    }
    const type = data.slice(3);
    const start = RESTART[type] || (state && RESTART[state.type]);
    if (!start) {
      await answerCallback(env, cb.id, 'تمام');
      return sendMessage(env, chatId, 'من «الالعاب» اختار لعبة وأنا أبدأ.');
    }
    await answerCallback(env, cb.id, 'من جديد 🔄');
    const settings = await getSettings(env, chatId);
    const fake = { chat: cb.message.chat, from: cb.from, message_id: cb.message.message_id, date: Math.floor(Date.now() / 1000), text: '' };
    return start(env, fake, settings);
  }
  if (data.startsWith('tf:')) {
    const parts = data.split(':');
    return trueFalseAnswer(env, cb, parts[1], parts[2]);
  }
  if (data.startsWith('hm:')) return hangmanGuess(env, cb, data.slice(3));
  if (data.startsWith('rps:')) return rpsPlay(env, cb, data.slice(4));
  if (data.startsWith('xo:')) {
    const parts = data.split(':');
    return xoCallback(env, cb, parts[1], parts[2]);
  }
  if (data.startsWith('ch:')) return chainCallback(env, cb, data.slice(3));
  if (data.startsWith('qa:')) {
    const [, id, index] = data.split(':');
    return quizAnswer(env, cb, id, index);
  }
  if (data.startsWith('ld:')) return ludoCallback(env, cb, data.slice(3));
  if (data.startsWith('dm:')) {
    const parts = data.split(':');
    return dominoCallback(env, cb, parts[1], parts[2]);
  }
  if (data.startsWith('mfb:')) {
    const parts = data.split(':');
    return mafiaBotCallback(env, cb, parts[1], parts[2]);
  }
  if (data.startsWith('mf:')) {
    const parts = data.split(':');
    return mafiaCallback(env, cb, parts[1], parts[2]);
  }
  return false;
}

// ——— التخزين: الحالة في D1، والـMap مجرد نسخة للطلب الواحد ———

const FRESH_MS = 3000; // قراءة واحدة من الداتابيز كل 3 ثواني لكل جروب بالكتير
const fresh = new Map(); // chatId -> { env, at, version, json }

export function clearGameCache() { fresh.clear(); arena.clear(); }

async function hydrate(env, chatId, { force = false } = {}) {
  const hit = fresh.get(chatId);
  if (!force && hit && hit.env === env && Date.now() - hit.at < FRESH_MS && arena.has(chatId)) {
    return { version: hit.version, json: hit.json };
  }
  const row = await loadGame(env, chatId);
  if (row) arena.set(chatId, row.state);
  else arena.delete(chatId);
  const json = row ? JSON.stringify(row.state, (k, v) => (v instanceof Set ? { __set: [...v] } : v)) : '';
  fresh.set(chatId, { env, at: Date.now(), version: row ? row.version : 0, json });
  if (!row) fresh.delete(chatId);
  return { version: row ? row.version : 0, json };
}

async function persist(env, chatId, loaded) {
  const state = arena.get(chatId);
  if (!state) { fresh.delete(chatId); return dropGame(env, chatId); }
  // لو الحالة ما اتغيرتش، مش بنكتب — عشان الطوابع الزمنية متتحركش من غير داعي.
  const now = JSON.stringify(state, (k, v) => (v instanceof Set ? { __set: [...v] } : v));
  if (loaded && loaded.json && loaded.json === now) return 'same';
  const res = await saveGame(env, chatId, state, loaded?.version || 0);
  fresh.delete(chatId);
  if (res !== false) return true;

  // حد تاني كتب في نفس اللحظة: بنقرا نسخته، وبنضيف عليه اللي إحنا عملناه بدل ما نضيّعه.
  const latest = await loadGame(env, chatId);
  // الصف اتشال في isolate تاني (اللعبة اتلغت أو خلصت): مش بنرجّعها للحياة.
  // من غير الشرط ده كان «الغاء» بيتغلب عليه من هاندلر متأخر، واللعبة ترجع وتقفل الجروب.
  if (!latest) return loaded?.version > 0 ? false : saveGame(env, chatId, state, 0);
  const merged = { ...latest.state };
  const seen = new Set((merged.players || []).map((p) => p.id));
  const added = (state.players || []).filter((p) => !seen.has(p.id));
  if (added.length) merged.players = [...(merged.players || []), ...added];
  const rest = { ...state };
  delete rest.players;
  Object.assign(merged, rest);
  const out = await saveGame(env, chatId, merged, latest.version);
  arena.set(chatId, merged);
  fresh.delete(chatId);
  return out;
}

/** يشتغل على نسخة طازة من الداتابيز ويكتبها بعدين. */
export async function withChat(env, chatId, fn) {
  if (!chatId) return fn();
  const loaded = await hydrate(env, chatId);
  const out = await fn();
  // 2026-12-30 · محمد: الألعاب بطيئة — كتابة الحالة وكتابة مفتاح «لعبة مفتوحة» كانوا
  // رحلتين ورا بعض؛ بقوا في نفس الوقت (رحلتين متوازيتين مش متتاليتين).
  const writes = [persist(env, chatId, loaded)];
  if (arena.has(chatId)) {
    writes.push(import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null));
  }
  await Promise.all(writes);
  return out;
}

export const startHangman = (env, message, settings) => withChat(env, message.chat.id, () => startHangmanImpl(env, message, settings));
export const startRps = (env, message, settings) => withChat(env, message.chat.id, () => startRpsImpl(env, message, settings));
export const startNumGuess = (env, message, settings) => withChat(env, message.chat.id, () => startNumGuessImpl(env, message, settings));
export const startFast = (env, message, settings) => withChat(env, message.chat.id, () => startFastImpl(env, message, settings));
export const startQuiz = (env, message, settings, category = null) => withChat(env, message.chat.id, () => startQuizImpl(env, message, settings, category));
export const startLudo = (env, message, settings) => withChat(env, message.chat.id, () => startLudoImpl(env, message, settings));
export const startDomino = (env, message, settings) => withChat(env, message.chat.id, () => startDominoImpl(env, message, settings));
export const startMafia = (env, message, settings) => withChat(env, message.chat.id, () => startMafiaImpl(env, message, settings));
export const startXo = (env, message, settings) => withChat(env, message.chat.id, () => startXoImpl(env, message, settings));
export const startChain = (env, message, settings) => withChat(env, message.chat.id, () => startChainImpl(env, message, settings));
export const startTrueFalse = (env, message, settings) => withChat(env, message.chat.id, () => startTrueFalseImpl(env, message, settings));
export const startProverb = (env, message, settings) => withChat(env, message.chat.id, () => startProverbImpl(env, message, settings));
export const startFlag = (env, message, settings) => withChat(env, message.chat.id, () => startFlagImpl(env, message, settings));
export const startCapital = (env, message, settings) => withChat(env, message.chat.id, () => startCapitalImpl(env, message, settings));
export const startPassword = (env, message, settings) => withChat(env, message.chat.id, () => startPasswordImpl(env, message, settings));
export const startDescribe = (env, message, settings) => withChat(env, message.chat.id, () => startDescribeImpl(env, message, settings));

export const startAhkam = (env, message, settings) => withChat(env, message.chat.id, () => startAhkamImpl(env, message, settings));
export const handleArenaMessage = (env, message) => withChat(env, message.chat?.id, () => handleArenaMessageImpl(env, message));
export async function handleArenaCallback(env, cb) {
  const chat = cb.message?.chat;
  fresh.delete(chat?.id);
  // أوامر الليل بتيجي من الخاص: بنلاقي اللعبة من الداتابيز ونشتغل على جروبها.
  if (chat?.type === 'private') {
    const found = await findGameWithPlayer(env, cb.from?.id);
    // ألعاب الخاص اللي ملهاش لاعبين (صح ولا غلط، كويز، فزورة…) كانت بتتنادى من غير
    // ما نقرا حالتها من D1 — فأي ضغطة على isolate تاني كانت ترد «السؤال ده خلص».
    if (!found) return withChat(env, chat.id, () => handleArenaCallbackImpl(env, cb));
    arena.set(found.chatId, found.state);
    const before = JSON.stringify(found.state, (k, v) => (v instanceof Set ? { __set: [...v] } : v));
    const out = await handleArenaCallbackImpl(env, { ...cb, message: { ...cb.message, chat: { ...chat, id: found.chatId, type: 'supergroup' } } });
    await persist(env, found.chatId, { version: found.version, json: before });
    return out;
  }
  return withChat(env, chat?.id, () => handleArenaCallbackImpl(env, cb));
}
export const mafiaResolveNight = (env, chatId) => withChat(env, chatId, () => mafiaResolveNightImpl(env, chatId));
export const mafiaResolveVote = (env, chatId) => withChat(env, chatId, () => mafiaResolveVoteImpl(env, chatId));

// ---------------- 11) إكس أو (2 لاعبين) ----------------

const XO_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

function xoText(state) {
  if (!state.started) {
    const names = state.players.map((p) => escapeHtml(p.name)).join(' · ') || 'لسه محدش سجّل';
    return `❌⭕ <b>إكس أو</b>\nاللاعبين: ${names}\nمحتاج لاعبين اتنين. اضغطوا «سجّلني» وبعدين «ابدأ».`;
  }
  const turn = state.players[state.turn];
  const grid = [0, 1, 2].map((r) => state.board.slice(r * 3, r * 3 + 3).map((v) => v || '·').join(' ')).join('\n');
  return `❌⭕ <b>إكس أو</b>\n${state.players.map((p, i) => `${i === state.turn ? '👉' : '▫️'} ${escapeHtml(p.name)}: ${p.mark}`).join('\n')}\n\n${grid}\n\nدور ${escapeHtml(turn?.name || '')} — دوس على خانة.`;
}

function xoKeyboard(state) {
  if (!state.started) {
    return { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'xo:join' }], [{ text: '🚀 ابدأ', callback_data: 'xo:go' }]] };
  }
  const rows = [];
  for (let r = 0; r < 3; r += 1) {
    const row = [];
    for (let c = 0; c < 3; c += 1) {
      const i = r * 3 + c;
      const v = state.board[i];
      row.push({ text: v || '·', callback_data: 'xo:p:' + i });
    }
    rows.push(row);
  }
  return { inline_keyboard: rows };
}

async function startXoImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const solo = isPrivateChat(chatId);
  const me = { id: message.from.id, name: displayName(message.from), mark: '❌' };
  const bot = { id: BOT_ID, name: BOT_NAME, mark: '⭕', bot: true };
  // 2026-12-27 · تحدي عضوين: لو الأمر بالرد على عضو (أو «تحدي @user») اللعبة
  // بتبدأ بين الاتنين على طول بدل ما نستنى حد يدوس «انضم».
  const target = message.reply_to_message?.from;
  const pvp = Boolean(target && !target.is_bot && target.id !== message.from.id);
  setGame(chatId, {
    type: 'xo',
    players: solo ? [me, bot] : pvp ? [me, { id: target.id, name: displayName(target), mark: '⭕' }] : [],
    turn: 0,
    board: Array(9).fill(''),
    started: solo || pvp,
    host: message.from.id,
    level: solo ? await botLevel(env, message.from.id, 'xo') : 'mid',
  });
  const state = arena.get(chatId);
  if (solo) {
    return send(env, chatId, `${xoText(state)}\n${pick(BOT_TAUNTS.start)}`, { reply_markup: xoKeyboard(state) });
  }
  if (pvp) {
    return send(env, chatId, `⚔️ تحدي: ${me.name} ضد ${displayName(target)}\n${xoText(state)}`, { reply_markup: xoKeyboard(state) });
  }
  // رد على رسالة البوت أو على نفسه: مفيش خصم بشري، فنقولها صريحة بدل لوبي ساكت.
  if (target) {
    return send(env, chatId, `محتاج ترد على رسالة عضو عشان أتحداه — الرد على رسالتي أنا مش تحدي.\n${xoText(state)}`, { reply_markup: xoKeyboard(state) });
  }
  return send(env, chatId, xoText(state), { reply_markup: xoKeyboard(state) });
}

/** نهاية الجولة: نقاط للبشر، وإحصاء ضد البوت، وهزار. */
async function xoFinish(env, chatId, state, player, cb) {
  const winnerMark = xoWinner(state.board);
  const full = state.board.every(Boolean);
  if (!winnerMark && !full) return null;
  const bot = state.players.find((p) => p.bot);
  const human = state.players.find((p) => !p.bot);
  await logGame(env, chatId, 'xo', 'end', { actor: player.id, detail: winnerMark ? 'فوز ' + winnerMark : 'تعادل' });
  const line = state.board;
  end(chatId);
  if (!winnerMark) {
    if (bot && human) await botResult(env, human.id, 'xo', 'draw');
    await answerCallback(env, cb.id, 'تعادل');
    return edit(env, chatId, cb.message.message_id, `🤝 تعادل! ${bot && human ? pick(BOT_TAUNTS.draw) : 'الجولة دي مفيش فايز.'}`);
  }
  if (bot && human) {
    const humanWon = winnerMark === human.mark;
    const rec = await botResult(env, human.id, 'xo', humanWon ? 'win' : 'loss');
    if (humanWon) await award(env, chatId, human.id, 2);
    const tail = humanWon ? pick(BOT_TAUNTS.userWin) : pick(BOT_TAUNTS.botWin);
    const score = `نتيجتك معايا: ${ar(rec.wins)} كسبت · ${ar(rec.losses)} خسرت.`;
    await answerCallback(env, cb.id, humanWon ? 'كسبت 🎉' : 'خسرت');
    return edit(
      env,
      chatId,
      cb.message.message_id,
      `${humanWon ? '🏆' : '💀'} <b>${escapeHtml(humanWon ? human.name : BOT_NAME)}</b> كسب الجولة.\n${tail}\n<i>${score}</i>`,
    );
  }
  await award(env, chatId, player.id, 2);
  await answerCallback(env, cb.id, 'كسبت 🎉');
  return edit(env, chatId, cb.message.message_id, `🏆 <b>${escapeHtml(player.name)}</b> كسب إكس أو وخد <b>2</b> نقطة.`);
}

async function xoCallback(env, cb, action, arg) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'xo') return answerCallback(env, cb.id, 'مفيش إكس أو شغالة.');
  if (action === 'join') {
    if (state.started) return answerCallback(env, cb.id, 'اللعبة بدأت خلاص.');
    if (state.players.some((p) => p.id === cb.from.id)) return answerCallback(env, cb.id, 'إنت مسجّل.');
    if (state.players.length >= 2) return answerCallback(env, cb.id, 'اللعبة لاتنين بس.');
    state.players.push({ id: cb.from.id, name: displayName(cb.from), mark: state.players.length === 0 ? '❌' : '⭕' });
    await logGame(env, chatId, 'xo', 'join', { actor: cb.from.id });
    await answerCallback(env, cb.id, 'سجّلتك ' + state.players.at(-1).mark);
    return edit(env, chatId, cb.message.message_id, xoText(state), { reply_markup: xoKeyboard(state) });
  }
  if (action === 'go') {
    if (cb.from.id !== state.host) return answerCallback(env, cb.id, 'صاحب اللعبة بس اللي يبدأ.');
    if (state.players.length < 2) {
      // محدش جه: البوت بيكمّل كخصم عشان اللعبة ماتقفش
      const free = state.players.some((p) => p.mark === '❌') ? '⭕' : '❌';
      state.players.push({ id: BOT_ID, name: BOT_NAME, mark: free, bot: true });
      state.level = await botLevel(env, cb.from.id, 'xo');
    }
    state.started = true;
    state.turn = 0;
    await logGame(env, chatId, 'xo', 'start', { actor: cb.from.id, detail: state.players.map((p) => p.id + ':' + p.mark).join(' · ') });
    await answerCallback(env, cb.id, 'يلا بينا ❌⭕');
    return edit(env, chatId, cb.message.message_id, xoText(state), { reply_markup: xoKeyboard(state) });
  }
  if (action === 'p') {
    if (!state.started) return answerCallback(env, cb.id, 'اللعبة لسه ما بدأتش.');
    const cell = Number(arg);
    const player = state.players[state.turn];
    if (!player || player.id !== cb.from.id) return answerCallback(env, cb.id, 'مش دورك.');
    if (state.board[cell]) return answerCallback(env, cb.id, 'الخانة دي مشغولة.');
    state.board[cell] = player.mark;
    const done = await xoFinish(env, chatId, state, player, cb);
    if (done) return done;
    state.turn = state.turn === 0 ? 1 : 0;
    // الدور على البوت؟ بيلعب على طول
    if (state.players[state.turn]?.bot) {
      const botPlayer = state.players[state.turn];
      const human = state.players[state.turn === 0 ? 1 : 0];
      const move = xoBotMove(state.board, botPlayer.mark, human.mark, state.level || 'mid');
      if (move >= 0) state.board[move] = botPlayer.mark;
      const botDone = await xoFinish(env, chatId, state, botPlayer, cb);
      if (botDone) return botDone;
      state.turn = state.turn === 0 ? 1 : 0;
      await answerCallback(env, cb.id, '');
      return edit(env, chatId, cb.message.message_id, `${xoText(state)}\n${pick(BOT_TAUNTS.botMove)}`, {
        reply_markup: xoKeyboard(state),
      });
    }
    await answerCallback(env, cb.id, '');
    return edit(env, chatId, cb.message.message_id, xoText(state), { reply_markup: xoKeyboard(state) });
  }
  return answerCallback(env, cb.id, '');
}

// ---------------- 12) سلسلة الكلمات (2 وأكتر) ----------------

const CHAIN_MIN = 2;

function chainText(state) {
  const names = state.players.map((p) => escapeHtml(p.name)).join(' · ');
  if (!state.started) return `🔗 <b>سلسلة الكلمات</b>\nاللاعبين: ${names || 'لسه محدش سجّل'}\nمحتاج ${ar(CHAIN_MIN)} على الأقل. الكلمة اللي بعدها تبدأ بآخر حرف.`;
  const last = state.words.at(-1);
  return `🔗 <b>سلسلة الكلمات</b>\n${state.words.length ? `آخر كلمة: <b>${escapeHtml(last)}</b>\nاكتب كلمة تبدأ بـ «${escapeHtml([...last].at(-1) || '')}»` : 'ابدأوا بأي كلمة'}\n\n👥 ${names}`;
}

function chainKeyboard(state) {
  if (!state.started) {
    return { inline_keyboard: [[{ text: '🎯 سجّلني', callback_data: 'ch:join' }], [{ text: '🚀 ابدأ', callback_data: 'ch:go' }]] };
  }
  return { inline_keyboard: [] };
}

async function startChainImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  // في الخاص: لعبة جديدة تقفل القديمة تلقائيًا بدل ما تقف على «فيه لعبة شغالة»
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  const solo = isPrivateChat(chatId);
  setGame(chatId, {
    type: 'chain',
    players: solo
      ? [
          { id: message.from.id, name: displayName(message.from), points: 0 },
          { id: BOT_ID, name: BOT_NAME, points: 0, bot: true },
        ]
      : [],
    words: [],
    used: [],
    started: solo,
    host: message.from.id,
    lastAt: Date.now(),
  });
  const state = arena.get(chatId);
  if (solo) return send(env, chatId, `${chainText(state)}\n${pick(BOT_TAUNTS.start)}`);
  return send(env, chatId, chainText(state), { reply_markup: chainKeyboard(state) });
}

async function chainCallback(env, cb, action) {
  const chatId = cb.message.chat.id;
  const state = arena.get(chatId);
  if (!state || state.type !== 'chain') return answerCallback(env, cb.id, 'مفيش سلسلة شغالة.');
  if (action === 'join') {
    if (state.started) return answerCallback(env, cb.id, 'اللعبة بدأت.');
    if (state.players.some((p) => p.id === cb.from.id)) return answerCallback(env, cb.id, 'إنت مسجّل.');
    state.players.push({ id: cb.from.id, name: displayName(cb.from), points: 0 });
    await logGame(env, chatId, 'chain', 'join', { actor: cb.from.id });
    await answerCallback(env, cb.id, 'سجّلتك');
    return edit(env, chatId, cb.message.message_id, chainText(state), { reply_markup: chainKeyboard(state) });
  }
  if (action === 'go') {
    if (cb.from.id !== state.host) return answerCallback(env, cb.id, 'صاحب اللعبة بس اللي يبدأ.');
    if (state.players.length < CHAIN_MIN) state.players.push({ id: BOT_ID, name: BOT_NAME, points: 0, bot: true });
    state.started = true;
    state.lastAt = Date.now();
    await logGame(env, chatId, 'chain', 'start', { actor: cb.from.id });
    await answerCallback(env, cb.id, 'يلا 🔗');
    return edit(env, chatId, cb.message.message_id, chainText(state));
  }
  return answerCallback(env, cb.id, '');
}

/** كلمة في السلسلة: لازم تبدأ بآخر حرف، ومتتكررش. */
/** قاموس بسيط لسلسلة الكلمات: أول حرف → كلمات. */
/** تخمين محلي لما الموديل مايردش (كلمات شائعة في الوصف). */
const PWD_HINTS = [
  ['قهو', 'قهوة'], ['بنشرب', 'قهوة'], ['شاي', 'شاي'], ['موبايل', 'موبايل'], ['تليفون', 'موبايل'],
  ['قلم', 'قلم'], ['كتاب', 'كتاب'], ['عربيه', 'عربية'], ['عربية', 'عربية'], ['مدرسه', 'مدرسة'],
  ['بحر', 'بحر'], ['شمس', 'شمس'], ['قمر', 'قمر'], ['سرير', 'سرير'], ['بنام', 'سرير'],
  ['اكل', 'أكل'], ['بطيخ', 'بطيخ'], ['مانجا', 'مانجا'], ['كوره', 'كورة'], ['ملعب', 'ملعب'],
  ['شباك', 'شباك'], ['باب', 'باب'], ['مفتاح', 'مفتاح'], ['ساعه', 'ساعة'], ['نضاره', 'نظارة'],
];

export function localGuess(text) {
  const t = normalise(String(text || ''));
  for (const [needle, word] of PWD_HINTS) if (t.includes(normalise(needle))) return word;
  return '';
}

const CHAIN_WORDS = (() => {
  const base = [
    ...WORDS.map((w) => w[0]),
    'مدرسه', 'قهوه', 'نيل', 'هرم', 'شمس', 'قمر', 'بحر', 'عصفور', 'موبايل', 'امتحان', 'اجازه', 'مستشفي',
    'كتاب', 'قلم', 'باب', 'شباك', 'كوره', 'ملعب', 'مدرسين', 'نسمه', 'هوا', 'اسد', 'ديك', 'كلب', 'بطه',
    'تفاح', 'خيار', 'رمان', 'نار', 'رمل', 'ليمون', 'نعناع', 'عنب', 'بصل', 'لمون', 'نخله', 'هلال',
    'لمبه', 'هاتف', 'فيل', 'لمعه', 'عين', 'نور', 'راديو', 'وساده', 'هدهد', 'دب', 'بلي', 'يد', 'دراجه',
    'هجره', 'رقبه', 'اميره', 'هزار', 'رغيف', 'فنجان', 'نافوره', 'هروله', 'لمس', 'سحاب', 'بقره', 'هندسه',
  ];
  const map = new Map();
  for (const w of base) {
    const clean = normalise(String(w || '')).trim();
    if (clean.length < 3 || /\s/.test(clean)) continue;
    const ch = [...clean][0];
    if (!map.has(ch)) map.set(ch, []);
    if (!map.get(ch).includes(clean)) map.get(ch).push(clean);
  }
  return map;
})();

/** كلمة بوت تبدأ بالحرف المطلوب ومش متكررة. */
export function chainBotWord(need, used = []) {
  const options = (CHAIN_WORDS.get(need) || []).filter((w) => !used.includes(w));
  return options.length ? pick(options) : null;
}

export async function chainWord(env, message, state) {
  const chatId = message.chat.id;
  const word = normalise(messageText(message)).trim();
  if (!word || word.length < 2 || /\s/.test(word)) return false;
  if (!state.players.some((p) => p.id === message.from.id)) return false;
  if (state.used.includes(word)) {
    await send(env, chatId, 'الكلمة دي اتقالت قبل كده يا صاحبي — هات غيرها.');
    return true;
  }
  const last = state.words.at(-1);
  if (last) {
    const need = [...last].at(-1);
    if ([...word][0] !== need) {
      await send(env, chatId, `لأ يا ${escapeHtml(displayName(message.from))} — لازم تبدأ بـ «${escapeHtml(need)}».`);
      return true;
    }
  }
  state.words.push(word);
  state.used.push(word);
  state.lastAt = Date.now();
  const player = state.players.find((p) => p.id === message.from.id);
  player.points = (player.points || 0) + 1;
  await award(env, chatId, message.from.id, 1);
  await logGame(env, chatId, 'chain', 'word', { actor: message.from.id, detail: word });
  if (state.words.length % 5 === 0) {
    await send(env, chatId, `🔗 خمس كلمات على بعض! آخر كلمة: <b>${escapeHtml(word)}</b> — كمّلوا.`);
  }
  // البوت بيلعب بعدك في الخاص
  const botPlayer = state.players.find((p) => p.bot);
  if (botPlayer) {
    const need = [...word].at(-1);
    const reply = chainBotWord(need, state.used);
    if (reply) {
      state.words.push(reply);
      state.used.push(reply);
      botPlayer.points = (botPlayer.points || 0) + 1;
      await send(env, chatId, `${BOT_NAME}: <b>${escapeHtml(reply)}</b>\n${pick(BOT_TAUNTS.botMove)}`);
    } else {
      await send(env, chatId, `${BOT_NAME}: مش لاقي كلمة بـ«${escapeHtml(need)}» — خد النقطة 😄`);
      await award(env, chatId, message.from.id, 1);
    }
  }
  return true;
}

/** تطبيع عربي بسيط: تشكيل وتطويل، وأ/إ/آ ← ا، ة ← ه، ى ← ي. */
export function normaliseArabic(text) {
  return String(text || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * إجابة بالكتابة على سؤال كويز شغال — 2026-12-27: الطالب بيكتب «القاهرة»
 * أو «أ» بدل ما يدوس زرار. مطابقة متطابقة بعد التطبيع، مش تقريبية.
 */
export async function answerQuizText(env, message) {
  const chatId = message?.chat?.id;
  if (!chatId) return false;
  // 2026-12-27 · صفر تكلفة على المسار العادي: لو مفيش لعبة في ذاكرة الـisolate
  // مفيش قراءة من D1 لكل رسالة. (الزرار هو المسار الأساسي دايمًا.)
  if (!arena.has(chatId)) return false;
  const text = normaliseArabic(message.text);
  if (!text || text.length > 60) return false;
  return withChat(env, chatId, async () => {
    const state = arena.get(chatId);
    if (!state || state.type !== 'quiz' || !state.q) return false;
    const letters = { ا: 0, ب: 1, ج: 2, د: 3 };
    let idx = -1;
    if (text.length === 1 && letters[text] !== undefined) idx = letters[text];
    else idx = state.q.options.map(normaliseArabic).findIndex((o) => o === text);
    if (idx < 0) return false;
    if (idx !== Number(state.q.answer)) {
      await resetStreak(env, chatId, message.from.id);
      await send(env, chatId, `❌ غلط يا ${escapeHtml(displayName(message.from))}، جرّب تاني.`);
      return true;
    }
    end(chatId);
    const streak = await bumpStreak(env, chatId, message.from.id);
    const bonus = quizBonus(streak);
    const total = QUIZ_BASE + bonus;
    await award(env, chatId, message.from.id, total);
    const sess = await loadQuizSession(env, chatId);
    let finalLine = '';
    if (sess) {
      sess.score = Number(sess.score || 0) + total;
      if (Number(sess.round) >= Number(sess.total)) {
        await clearQuizSession(env, chatId);
        finalLine = `\n\n🏁 <b>خلصت ${ar(sess.total)} أسئلة</b> · مجموعك <b>${ar(sess.score)}</b> نقط`;
      } else {
        sess.round = Number(sess.round) + 1;
        await saveQuizSession(env, chatId, sess);
      }
    }
    await send(
      env,
      chatId,
      `✅ <b>إجابتك صح</b> · ${escapeHtml(displayName(message.from))}\n<b>${rtlSafe(state.q.q)}</b>\nالإجابة الصح: <b>${state.q.options[state.q.answer]}</b>\n🪙 ${ar(total)} نقط${finalLine}\n\n<i>اكتب «كويز» لسؤال جديد</i>`,
    );
    return true;
  });
}

/**
 * لعبة «أحكام» — 2026-12-27: حد يكتب «أحكام»، الناس تكتب «أنا»، واللي فتحها
 * يكتب «ابدا الحكم» والبوت يختار حاكم ومحكوم عشوائي. كل جولة اختيار جديد.
 */
async function startAhkamImpl(env, message, settings) {
  const chatId = message.chat.id;
  if (!(await gamesAllowed(env, message, settings))) return;
  if (arena.has(chatId)) {
    if (isPrivateChat(chatId)) end(chatId);
    else return send(env, chatId, LIVE.busy());
  }
  setGame(chatId, {
    type: 'ahkam',
    host: message.from.id,
    hostName: displayName(message.from),
    players: [],
    round: 0,
    started: false,
    deadline: Date.now() + 10 * 60 * 1000,
  });
  const opened = send(
    env,
    chatId,
    `⚖️ <b>أحكام</b>\n${mention(message.from.id, displayName(message.from))} فتح اللعبة.\nاكتبوا <b>أنا</b> عشان تدخلوا، ولما تخلصوا اكتبوا <b>ابدا الحكم</b>.`,
  );
  await logGame(env, chatId, 'ahkam', 'open', { actor: message.from.id }).catch(() => {});
  return opened;
}

async function ahkamMessage(env, message, state, text) {
  const chatId = message.chat.id;
  const userId = message.from.id;
  const name = displayName(message.from);

  if (text === 'الغاء') {
    end(chatId);
    await send(env, chatId, 'تمام، قفلت لعبة الأحكام.');
    return true;
  }

  if (text === 'انا') {
    if (state.started) return send(env, chatId, 'الجولة بدأت خلاص — استنوا الجولة الجاية.').then(() => true);
    if (state.players.some((p) => p.id === userId)) return send(env, chatId, `${mention(userId, name)} إنت مسجل خلاص.`).then(() => true);
    state.players.push({ id: userId, name });
    // 2026-12-30 · محمد: «اللاعب يكتب أنا ويقعد يستنى» — الرد بيتبعت في نفس وقت
    // تسجيل اللوج بدل ما يستنى وراه (رحلتين شبكة بالتوازي مش ورا بعض).
    const joined = send(env, chatId, `✅ ${mention(userId, name)} دخل — العدد بقى ${ar(state.players.length)}.`);
    await logGame(env, chatId, 'ahkam', 'join', { actor: userId }).catch(() => {});
    return joined.then(() => true);
  }

  // 2026-12-30 · محمد: «نعم» نفس «ابدا الحكم» بالظبط — تختار اتنين عشوائي وتبدأ الجولة.
  if (text === 'ابدا الحكم' || text === 'ابدأ الحكم' || text === 'نعم') {
    if (userId !== state.host) return send(env, chatId, 'اللي فتح اللعبة بس هو اللي يبدأ الحكم.').then(() => true);
    if (state.players.length < 2) return send(env, chatId, `محتاج لاعبين اتنين على الأقل — دلوقتي ${ar(state.players.length)}.`).then(() => true);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const judge = pick(state.players);
    const others = state.players.filter((p) => p.id !== judge.id);
    const judged = pick(others);
    state.round = Number(state.round || 0) + 1;
    state.started = true;
    state.current = { judge: judge.id, judged: judged.id };
    state.deadline = Date.now() + 10 * 60 * 1000;
    await logGame(env, chatId, 'ahkam', 'round', { actor: userId, detail: `${judge.id}>${judged.id}` });
    return send(
      env,
      chatId,
      `⚖️ <b>الجولة ${ar(state.round)}</b>\n👑 الحاكم: <b>${mention(judge.id, judge.name)}</b>\n🎯 المحكوم عليه: <b>${mention(judged.id, judged.name)}</b>\n\n${mention(judge.id, judge.name)} احكم عليه، ولما تخلص اكتبوا <b>ابدا الحكم</b> تاني لجولة جديدة.`,
    ).then(() => {
      state.started = false;
      return true;
    });
  }

  return false;
}
