// المربعات (Dots & Boxes) — ٦×٦ نقط = ٢٥ مربع و٦٠ خط (٣٠ أفقي + ٣٠ رأسي).
// أحمر = اللاعب · أزرق = البوت · اللي يقفل الضلع الرابع ياخد المربع ويلعب تاني.
// الحالة في D1 (game_state) عشان التايمر يشتغل من الكرون مش من ذاكرة الـisolate.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { ar } from './voice.js';
import { escapeHtml } from './text.js';
import { loadGame, saveGame } from './gamestate.js';
import { addPoints } from './store.js';
import { RULE } from './theme.js';

const N = 6; // نقط في كل ضلع
const SIDE = N - 1; // ٥ مربعات في كل صف
const TOTAL_LINES = 2 * N * (N - 1); // ٦٠
const TURN_MS = 30000; // ٣٠ ثانية للدور

/** رقم الخط الأفقي: صف النقطة r (٠..٥) وعمود البداية c (٠..٤) → ٠..٢٩ */
const H = (r, c) => r * SIDE + c;
/** رقم الخط الرأسي: صف النقطة r (٠..٤) وعمود النقطة c (٠..٥) → ٣٠..٥٩ */
const V = (r, c) => N * SIDE + r * N + c;

/** أضلاع المربع sq بالترتيب: فوق · تحت · شمال · يمين */
export function sidesOf(sq) {
  const r = Math.floor(sq / SIDE);
  const c = sq % SIDE;
  return [H(r, c), H(r + 1, c), V(r, c), V(r, c + 1)];
}

/** المربعات الملامسة للخط li (واحد أو اتنين). */
export function squaresOfLine(li) {
  const out = [];
  if (li < N * SIDE) {
    const r = Math.floor(li / SIDE);
    const c = li % SIDE;
    if (r > 0) out.push((r - 1) * SIDE + c);
    if (r < SIDE) out.push(r * SIDE + c);
  } else {
    const k = li - N * SIDE;
    const r = Math.floor(k / N);
    const c = k % N;
    if (c > 0) out.push(r * SIDE + c - 1);
    if (c < SIDE) out.push(r * SIDE + c);
  }
  return out;
}

const emptyLines = () => '0'.repeat(TOTAL_LINES);
const emptyOwners = () => '0'.repeat(SIDE * SIDE);
const freeLines = (lines) => [...lines].map((v, i) => (v === '0' ? i : -1)).filter((i) => i >= 0);
const scoreOf = (owners, who) => [...owners].filter((v) => v === who).length;

/** اللوحة نص ثابت العرض: نقط + خطوط مرسومة، وجوه المربع حرف اللاعب اللي خده. */
export function renderBoard(lines, owners) {
  const out = [];
  for (let r = 0; r < N; r += 1) {
    let row = '+';
    for (let c = 0; c < SIDE; c += 1) row += (lines[H(r, c)] === '1' ? '---' : '   ') + '+';
    out.push(row);
    if (r === SIDE) continue;
    let mid = lines[V(r, 0)] === '1' ? '|' : ' ';
    for (let c = 0; c < SIDE; c += 1) {
      const owner = owners[r * SIDE + c];
      mid += owner === '1' ? ' R ' : owner === '2' ? ' B ' : '   ';
      mid += lines[V(r, c + 1)] === '1' ? '|' : ' ';
    }
    out.push(mid);
  }
  return out.join('\n');
}

/** البوت: لو فيه مربع ناقصه ضلع واحد خده، وإلا ابعد عن اللي بيدي الخصم ضلع تالت. */
export function pickBotLine(lines) {
  const free = freeLines(lines);
  if (!free.length) return -1;
  for (const li of free) {
    if (squaresOfLine(li).some((sq) => sidesOf(sq).filter((x) => lines[x] === '1').length === 3)) return li;
  }
  let best = free[0];
  let bestCost = Infinity;
  for (const li of free) {
    let cost = 0;
    for (const sq of squaresOfLine(li)) {
      const drawn = sidesOf(sq).filter((x) => lines[x] === '1').length;
      if (drawn === 2) cost += 1;
      if (drawn === 1) cost += 0.1;
    }
    if (cost < bestCost) { bestCost = cost; best = li; }
  }
  return best;
}

/** بيرسم الخط لصاحب الدور. بيرجع عدد المربعات اللي اتقفلت. */
export function drawLine(state, li, who) {
  const lines = Array.isArray(state.lines) ? [...state.lines] : [...String(state.lines)];
  if (li < 0 || li >= TOTAL_LINES || lines[li] === '1') return -1;
  lines[li] = '1';
  const owners = Array.isArray(state.owners) ? [...state.owners] : [...String(state.owners)];
  let gained = 0;
  for (const sq of squaresOfLine(li)) {
    if (owners[sq] === '0' && sidesOf(sq).every((x) => lines[x] === '1')) {
      owners[sq] = who;
      gained += 1;
    }
  }
  state.lines = lines.join('');
  state.owners = owners.join('');
  return gained;
}

const done = (state) => freeLines(state.lines).length === 0;

function names(state) {
  if (state.mode === 'duo') {
    return {
      red: state.duo?.a?.name || 'الأحمر',
      blue: state.duo?.b?.name || 'الأزرق',
    };
  }
  return { red: state.starter?.name || 'إنت', blue: 'البوت' };
}

export function dotsView(state, note = '') {
  const { red, blue } = names(state);
  const mine = scoreOf(state.owners, '1');
  const his = scoreOf(state.owners, '2');
  const left = SIDE * SIDE - mine - his;
  let turnLine;
  if (state.over) turnLine = 'اللعبة خلصت.';
  else if (state.turn === 1) turnLine = state.mode === 'duo' ? `دور <b>${escapeHtml(red)}</b> 🔴` : `دورك يا <b>${escapeHtml(red)}</b> — دوس على مربع واختار الضلع.`;
  else turnLine = state.mode === 'duo' ? `دور <b>${escapeHtml(blue)}</b> 🔵` : 'دور البوت… 🤖';
  return [
    '🔴 <b>المربعات</b> · ٦×٦ نقط · ٢٥ مربع · ٦٠ خط',
    '1. دوس على مربع فاضي واختار الضلع اللي عايز توصله',
    '2. اللي يقفل الضلع الرابع في مربع يخده ويتكتب باسمه',
    '3. كل مربع بنقطة، وأكتر مربعات يفوز',
    '4. الدور بينتقل بعد كل ضلع، وعندك ٣٠ ثانية تلعب',
    RULE,
    `🔴 ${escapeHtml(red)}: <b>${ar(mine)}</b> · 🔵 ${escapeHtml(blue)}: <b>${ar(his)}</b> · فاضل <b>${ar(left)}</b> مربع`,
    turnLine,
    note,
    `<code>${renderBoard(state.lines, state.owners)}</code>`,
  ].filter((x) => x !== '').join('\n');
}

export function dotsButtons(state) {
  const rows = [];
  if (state.over) {
    return {
      inline_keyboard: [
        [{ text: '🔁 العب تاني', callback_data: 'bd:q:new' }, { text: '🎲 العب مع حد تاني', callback_data: 'bd:q:duo' }],
        [{ text: 'قفل', callback_data: 'bd:q:close' }],
      ],
    };
  }
  if (state.sel >= 0 && state.turn === 1) {
    const sq = state.sel;
    const [up, down, left, right] = sidesOf(sq);
    const b = (li, label) => ({ text: state.lines[li] === '1' ? '✖️' : label, callback_data: `bd:q:l:${sq}:${[up, down, left, right].indexOf(li)}` });
    rows.push([b(up, '⬆️'), b(down, '⬇️')]);
    rows.push([b(left, '⬅️'), b(right, '➡️')]);
    rows.push([{ text: '↩️ رجوع', callback_data: 'bd:q:back' }]);
    return { inline_keyboard: rows };
  }
  for (let r = 0; r < SIDE; r += 1) {
    const row = [];
    for (let c = 0; c < SIDE; c += 1) {
      const sq = r * SIDE + c;
      const owner = state.owners[sq];
      const text = owner === '1' ? '🔴' : owner === '2' ? '🔵' : ar(sq + 1);
      row.push({ text, callback_data: `bd:q:p:${sq}` });
    }
    rows.push(row);
  }
  return { inline_keyboard: rows };
}

function newState(from, mode = 'bot') {
  return {
    type: 'dots',
    lines: emptyLines(),
    owners: emptyOwners(),
    turn: 1,
    mode,
    starter: { id: Number(from?.id || 0), name: String(from?.first_name || 'لاعب') },
    duo: { a: null, b: null },
    sel: -1,
    msg: null,
    deadline: Date.now() + TURN_MS,
    over: false,
  };
}

async function save(env, chatId, state, version) {
  const ok = await saveGame(env, chatId, state, version).catch(() => false);
  return ok;
}

export async function startDots(env, chatId, from, mode = 'bot') {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  const state = newState(from, mode);
  state.deadline = Date.now() + TURN_MS;
  const sent = await sendMessage(env, chatId, dotsView(state), { reply_markup: dotsButtons(state) });
  state.msg = Number(sent?.result?.message_id || 0) || null;
  await save(env, chatId, state, 0);
  return sent;
}

async function refresh(env, chatId, state, note = '') {
  if (!state.msg) return;
  await editMessage(env, chatId, state.msg, dotsView(state, note), { reply_markup: dotsButtons(state) }).catch(() => null);
}

/** دور البوت كامل: بيلعب لحد ما يخلص مربعاته أو ميبقاش عنده ضلع يقفله. */
function botTurn(state, noteOut) {
  let guard = 0;
  while (state.turn === 2 && !state.over && guard < TOTAL_LINES) {
    guard += 1;
    const li = pickBotLine(state.lines);
    if (li < 0) break;
    const gained = drawLine(state, li, '2');
    if (gained > 0) noteOut.push(`🤖 البوت خد ${ar(gained)} مربع`);
    else { state.turn = 1; state.deadline = Date.now() + TURN_MS; }
  }
  if (done(state)) state.over = true;
}

/** 2026-12-29 · محمد: الفايز في المربعات بياخد نقط زي سلم وتعبان (١٠ نقط). */
async function awardIfHumanWon(env, chatId, state) {
  const mine = scoreOf(state.owners, '1');
  const his = scoreOf(state.owners, '2');
  const winnerId = state.mode === 'duo'
    ? (mine > his ? state.duo?.a?.id : his > mine ? state.duo?.b?.id : 0)
    : (mine > his ? state.starter?.id : 0);
  if (!winnerId) return 0;
  await addPoints(env, chatId, winnerId, 10).catch(() => null);
  return 10;
}

function finish(state) {
  state.over = true;
  const mine = scoreOf(state.owners, '1');
  const his = scoreOf(state.owners, '2');
  const { red, blue } = names(state);
  let line;
  if (mine > his) line = `🏆 <b>${escapeHtml(red)}</b> كسب ${ar(mine)} — ${ar(his)}`;
  else if (his > mine) line = `🤖 <b>البوت كسب</b> ${ar(his)} — ${ar(mine)}`;
  else line = `🤝 تعادل ${ar(mine)} — ${ar(his)}`;
  return line;
}

/**
 * أزرار المربعات. بترجع true لو الضغطة بتاعتها.
 * كل ضغطة بتقرا الحالة من D1 وتكتبها بشرط إن النسخة ما اتغيرتش.
 */
export async function dotsCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('bd:q:')) return false;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  const parts = data.split(':');
  const action = parts[2] || '';
  const loaded = await loadGame(env, chatId).catch(() => null);
  if (!loaded || loaded.state?.type !== 'dots') {
    await answerCallback(env, cq.id, 'اللعبة دي اتقفلت — اكتب «المربعات» تبدأ واحدة جديدة.');
    return true;
  }
  const { state } = loaded;
  let version = loaded.version;
  if (state.msg && Number(state.msg) !== Number(messageId)) {
    await answerCallback(env, cq.id, 'دي لعبة قديمة — العب من الرسالة الأخيرة.');
    return true;
  }
  const userId = Number(cq.from?.id || 0);
  const userName = String(cq.from?.first_name || 'لاعب');

  if (action === 'new' || action === 'duo') {
    await startDots(env, chatId, cq.from, action === 'duo' ? 'duo' : 'bot');
    await answerCallback(env, cq.id, action === 'duo' ? 'لعبة اتنين 👥' : 'يلا نلعب 🔁');
    return true;
  }
  if (action === 'close') {
    await editMessage(env, chatId, messageId, '🔒 اتقفلت — اكتب «المربعات» لو عايز تلعب تاني.').catch(() => null);
    await saveGame(env, chatId, { ...state, type: 'dots-closed' }, version).catch(() => false);
    await answerCallback(env, cq.id, 'اتقفلت 🔒');
    return true;
  }
  if (state.over) {
    await answerCallback(env, cq.id, 'اللعبة خلصت — دوس «العب تاني».');
    return true;
  }

  // لعبة الاتنين: أول واحد يضغط يبقى الأحمر، وتاني واحد الأزرق.
  if (state.mode === 'duo') {
    if (!state.duo.a) state.duo.a = { id: userId, name: userName };
    else if (state.duo.a.id !== userId && !state.duo.b) state.duo.b = { id: userId, name: userName };
  }
  // ٢٠٢٦-١٢-٢٩ · في لعبة البوت أي عضو في الجروب يلعب دور الأحمر — مفيش قفل على صاحب الأمر.
  // «استنى دورك» بتبقى في لعبة الاتنين بس (كل واحد في دوره).
  if (state.mode === 'duo') {
    const mySeat = state.duo.a?.id === userId ? 1 : state.duo.b?.id === userId ? 2 : 0;
    if (!mySeat) {
      await answerCallback(env, cq.id, 'استنى دورك 🙂');
      return true;
    }
    if (mySeat !== state.turn) {
      await answerCallback(env, cq.id, 'استنى دورك 🙂');
      return true;
    }
  }

  // اختيار مربع لعرض أضلاعه
  if (action === 'p' || action === 'back') {
    if (action === 'back') state.sel = -1;
    else {
      const sq = Number(parts[3]);
      if (Number.isNaN(sq) || sq < 0 || sq >= SIDE * SIDE) return true;
      if (state.owners[sq] !== '0') {
        await answerCallback(env, cq.id, 'المربع ده خلص خلاص.');
        return true;
      }
      state.sel = sq;
    }
    if (!(await save(env, chatId, state, version))) {
      await answerCallback(env, cq.id, 'دوس تاني 🙏');
      return true;
    }
    await refresh(env, chatId, state);
    await answerCallback(env, cq.id, 'اختار الضلع');
    return true;
  }

  if (action !== 'l') return true;
  const sq = Number(parts[3]);
  const side = Number(parts[4]);
  if (Number.isNaN(sq) || Number.isNaN(side) || side < 0 || side > 3) return true;
  const li = sidesOf(sq)[side];
  if (state.lines[li] === '1') {
    await answerCallback(env, cq.id, 'الخط ده مرسوم خلاص.');
    return true;
  }
  const notes = [];
  const gained = drawLine(state, li, state.turn === 1 ? '1' : '2');
  if (gained > 0) notes.push(state.mode === 'duo' ? `✅ ${escapeHtml(state.turn === 1 ? names(state).red : names(state).blue)} خد ${ar(gained)} مربع ويلعب تاني` : `✅ خدت ${ar(gained)} مربع — العب تاني`);
  state.sel = -1;
  if (done(state)) {
    state.over = true;
    notes.push(finish(state));
    const pts = await awardIfHumanWon(env, chatId, state);
    if (pts) notes.push(`🪙 +${ar(pts)} نقط للفايز`);
  } else if (gained === 0) {
    if (state.turn === 1 && state.mode === 'bot') { state.turn = 2; botTurn(state, notes); }
    else if (state.turn === 1 && state.mode === 'duo') { state.turn = 2; state.deadline = Date.now() + TURN_MS; }
    else { state.turn = 1; state.deadline = Date.now() + TURN_MS; }
    if (done(state)) {
      state.over = true;
      notes.push(finish(state));
      const pts = await awardIfHumanWon(env, chatId, state);
      if (pts) notes.push(`🪙 +${ar(pts)} نقط للفايز`);
    }
  } else {
    state.deadline = Date.now() + TURN_MS;
  }
  if (!(await save(env, chatId, state, version))) {
    await answerCallback(env, cq.id, 'دوس تاني 🙏');
    return true;
  }
  await refresh(env, chatId, state, notes.join('\n'));
  await answerCallback(env, cq.id, notes[0] ? String(notes[0]).slice(0, 60) : 'تمام');
  return true;
}

/** التايمر: الوقت خلص على اللاعب — اللعبة بتتقفل بهدوء ومعاها «العب تاني»، مش البوت يلعب مكانه. */
export async function dotsTimeout(env, chatId, state) {
  if (state.over || state.turn !== 1) return false;
  state.over = true;
  state.closed = 'timeout';
  const ok = await save(env, chatId, state, 0);
  if (!ok) return false;
  await refresh(env, chatId, state, '⏱ الوقت خلص — اللعبة اتقفلت. اكتب «المربعات» أو دوس «العب تاني».');
  return true;
}
