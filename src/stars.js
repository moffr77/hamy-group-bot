// كروت النجوم: ٦٩ كارت على تلات درجات (عادي · نادر · اسطوري). البوت بينزّل كارت
// في الجروب، وأول واحد يكتب اسم النجم في دقيقتين ياخده. المكرر بيتهادى بالرد.
//
// الرسالة بتفضل لغز: مفيش اسم في الكارت، بس التصنيف وعدد الحروف، وبعدها أول حرف
// وآخر حرف. كده اللي يعرف النجم فعلاً هو اللي ياخده، مش اللي بيلقط كلام.
import { sendMessage, editMessage, editCaption, sendPhoto, answerCallback } from './tg.js';
import { all, first, prefetchedRow, run, getSettings } from './store.js';
import { displayName, escapeHtml, mention, menuKey, messageCount, messageText } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = (ms) => new Date(ms).toISOString();

// ---------------- الكروت ----------------

const CAT = {
  ball: ['لاعب كورة', '⚽'],
  sing: ['مطرب', '🎤'],
  singf: ['مطربة', '🎤'],
  act: ['ممثل', '🎬'],
  actf: ['ممثلة', '🎬'],
  book: ['أديب', '✍️'],
  poet: ['شاعر', '📜'],
  sci: ['عالم', '🔬'],
  space: ['رائد فضاء', '🚀'],
  hist: ['قائد تاريخي', '⚔️'],
  sport: ['رياضي', '🏅'],
};

const TABLE = {
  legend: [
    ['محمد صلاح', 'ball'],
    ['أم كلثوم', 'singf'],
    ['عمر الشريف', 'act'],
    ['عبد الحليم حافظ', 'sing'],
    ['فيروز', 'singf'],
    ['صلاح الدين الأيوبي', 'hist'],
    ['الخوارزمي', 'sci'],
    ['ألفريد نوبل', 'sci'],
    ['نيل أرمسترونج', 'space'],
    ['أحمد خالد توفيق', 'book'],
    ['محمد عبده', 'sing'],
    ['يوسف شاهين', 'act'],
  ],
  rare: [
    ['أحمد زكي', 'act'],
    ['عادل إمام', 'act'],
    ['سعاد حسني', 'actf'],
    ['محمد عبد الوهاب', 'sing'],
    ['وردة', 'singf'],
    ['عمرو دياب', 'sing'],
    ['محمد حماقي', 'sing'],
    ['كاظم الساهر', 'sing'],
    ['ليونيل ميسي', 'ball'],
    ['كريستيانو رونالدو', 'ball'],
    ['محمد أبو تريكة', 'ball'],
    ['حسام حسن', 'ball'],
    ['نيمار', 'ball'],
    ['مايكل جوردان', 'sport'],
    ['محمد علي كلاي', 'sport'],
    ['أوسين بولت', 'sport'],
    ['توفيق الحكيم', 'book'],
    ['نجيب محفوظ', 'book'],
    ['طه حسين', 'book'],
    ['أحمد شوقي', 'poet'],
    ['فؤاد المهندس', 'act'],
    ['عبد المنعم مدبولي', 'act'],
    ['سميرة سعيد', 'singf'],
    ['أنغام', 'singf'],
    ['محمد منير', 'sing'],
    ['صالح سليم', 'ball'],
    ['أحمد شوبير', 'sport'],
    ['مصطفى أمين', 'book'],
  ],
  common: [
    ['إيهاب توفيق', 'sing'],
    ['تامر حسني', 'sing'],
    ['رامي صبري', 'sing'],
    ['بهاء سلطان', 'sing'],
    ['شيرين عبد الوهاب', 'singf'],
    ['أصالة', 'singf'],
    ['نانسي عجرم', 'singf'],
    ['إليسا', 'singf'],
    ['صابر الرباعي', 'sing'],
    ['ماجد المهندس', 'sing'],
    ['راغب علامة', 'sing'],
    ['وائل كفوري', 'sing'],
    ['ياسمين عبد العزيز', 'actf'],
    ['منة شلبي', 'actf'],
    ['أحمد حلمي', 'act'],
    ['محمد هنيدي', 'act'],
    ['محمد سعد', 'act'],
    ['كريم عبد العزيز', 'act'],
    ['أحمد السقا', 'act'],
    ['يسرا', 'actf'],
    ['ليلى علوي', 'actf'],
    ['يحيى الفخراني', 'act'],
    ['محمود عبد العزيز', 'act'],
    ['رمضان صبحي', 'ball'],
    ['محمد النني', 'ball'],
    ['عمر مرموش', 'ball'],
    ['محمود تريزيجيه', 'ball'],
    ['محمد الشناوي', 'ball'],
    ['روبرت ليفاندوفسكي', 'ball'],
    ['كيليان مبابي', 'ball'],
    ['كيفن دي بروين', 'ball'],
    ['روجر فيدرر', 'sport'],
    ['رافاييل نادال', 'sport'],
    ['نوفاك دجوكوفيتش', 'sport'],
    ['عبد الرحمن الأبنودي', 'poet'],
  ],
};

export const RARITY = {
  common: { key: 'common', label: 'عادي', emoji: '🟢', weight: 60 },
  rare: { key: 'rare', label: 'نادر', emoji: '🔵', weight: 30 },
  legend: { key: 'legend', label: 'اسطوري', emoji: '🟡', weight: 10 },
};

export const STAR_CARDS = Object.entries(TABLE)
  .flatMap(([rarity, rows]) => rows.map(([name, cat]) => ({ name, cat: CAT[cat][0], icon: CAT[cat][1], rarity })))
  .map((card, i) => ({ ...card, id: `c${String(i + 1).padStart(2, '0')}` }));

export const TOTAL_CARDS = STAR_CARDS.length;
export const byRarity = (rarity) => STAR_CARDS.filter((c) => c.rarity === rarity).length;
export const WINDOW_MS = 2 * 60 * 1000; // دقيقتين زي ما الطالب بيشوف الكارت
export const HINT_AT = [45 * 1000, 90 * 1000]; // أول حرف، وبعده آخر حرف
const GAP_MIN = 60 * 60 * 1000; // أقرب كارتين ساعة
const GAP_MAX = 150 * 60 * 1000;

const cardById = (id) => STAR_CARDS.find((c) => c.id === id) || null;

export function cardByName(text) {
  const key = menuKey(text);
  if (!key) return null;
  return STAR_CARDS.find((c) => menuKey(c.name) === key) || null;
}

/** «محمد صلاح» تساوي نفسها بس — الكلام الزيادة مش بيفوز. */
export function sameName(text, name) {
  const a = menuKey(text).split(' ').filter(Boolean);
  const b = menuKey(name).split(' ').filter(Boolean);
  if (!a.length || a.length !== b.length) return false;
  return a.every((tok, i) => stripAl(tok) === stripAl(b[i]));
}

const stripAl = (tok) => (tok.length > 3 && tok.startsWith('ال') ? tok.slice(2) : tok);

export function lettersOf(name) {
  return menuKey(name).replace(/ /g, '').length;
}

export function pickCard(rng = Math.random) {
  const roll = rng() * 100;
  let acc = 0;
  let bucket = 'common';
  for (const r of Object.values(RARITY)) {
    acc += r.weight;
    if (roll < acc) { bucket = r.key; break; }
  }
  const pool = STAR_CARDS.filter((c) => c.rarity === bucket);
  return pool[Math.floor(rng() * pool.length) % pool.length] || STAR_CARDS[0];
}

// ---------------- الكارت نفسه ----------------

function dropText(card, stage) {
  const r = RARITY[card.rarity];
  const lines = [
    '🃏 <b>كارت نزل في الجروب</b>',
    `${r.emoji} ${r.label} · ${card.icon} ${card.cat} · ${ar(lettersOf(card.name))} حروف`,
  ];
  if (stage >= 1) lines.push(`أول حرف: <b>${escapeHtml(firstLetter(card.name))}</b>`);
  if (stage >= 2) lines.push(`آخر حرف: <b>${escapeHtml(lastLetter(card.name))}</b>`);
  if (stage === 0) lines.push('<i>أول واحد يكتب اسم النجم ياخده — قدامكم دقيقتين.</i>');
  else if (stage === 1) lines.push('<i>باقي دقيقة وربع تقريبًا — اكتب الاسم.</i>');
  else lines.push('<i>باقي نص دقيقة — اكتب الاسم.</i>');
  return lines.join('\n');
}

const firstLetter = (name) => menuKey(name).replace(/ /g, '').charAt(0);
const lastLetter = (name) => menuKey(name).replace(/ /g, '').slice(-1);

function wonText(card, winner, { isNew, unique }) {
  const r = RARITY[card.rarity];
  const lines = [
    `🎉 ${mention(winner.id, displayName(winner))} خد كارت «${escapeHtml(card.name)}» ${r.emoji} ${r.label}`,
  ];
  if (isNew) lines.push(`بقى عنده ${ar(unique)} من ${ar(TOTAL_CARDS)} كارت.`);
  else lines.push(`كان عنده الكارت ده — النسخة الزيادة اتحولت لمكرر، ويقدر يهديه.`);
  return lines.join('\n');
}

// ---------------- التخزين ----------------

async function activeDrop(env, chatId, now = Date.now()) {
  // 2026-12-30 · الصف بييجي في دفعة الرسالة — مفيش استعلام لوحده.
  const cached = prefetchedRow(env, 'drop');
  if (cached !== undefined) return cached || null;
  const row = await one(
    env,
    'SELECT * FROM card_drops WHERE chat_id = ? AND closed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1',
    [String(chatId), iso(now)],
  );
  return row || null;
}

async function latestOpenDrop(env, chatId) {
  return one(env, 'SELECT * FROM card_drops WHERE chat_id = ? AND closed_at IS NULL ORDER BY created_at DESC LIMIT 1', [String(chatId)]);
}

const nextKey = (chatId) => `card:next:${chatId}`;

async function nextDropAt(env, chatId) {
  const row = await one(env, 'SELECT value FROM config WHERE key = ?', [nextKey(chatId)]);
  const at = Date.parse(row?.value || '');
  return Number.isFinite(at) ? at : 0;
}

async function setNextDrop(env, chatId, at) {
  await w(env, 'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [nextKey(chatId), iso(at)]);
}

// 2026-12-30 · محمد: كارت النجم كل ١٢ ساعة في كل جروب، كل جروب لوحده.
function nextGap() {
  return 12 * 60 * 60 * 1000;
}

/** ينزّل كارت دلوقتي. cardId للتجربة، وسيبها فاضية في الشغل العادي. */
// ٢٠٢٦-١٢-٢٩ · صورة اللاعب: من ويكيبيديا (ترخيص حر) ومشوّشة قبل ما تنزل،
// عشان الاسم مايبانش من الوش. اللينك بيتكاش في KV عشان مانسألش ويكيبيديا كل كارت.
const PHOTO_BLUR = 0; // ٢٠٢٦-١٢-٢٩ · محمد عايز الصورة واضحة — مفيش تشويش.

export async function wikiPhoto(env, name) {
  const cacheKey = `photo2:${name}`;
  try {
    const hit = await env.SETTINGS.get(cacheKey);
    // 'none' قديمة من نسخة قبل كده: بنتجاهلها ونحاول تاني بدل ما نحبس اللاعب من غير صورة.
    if (hit && hit !== 'none') return hit;
  } catch {}

  const summary = async (title) => {
    const r = await fetch(
      `https://ar.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { headers: { accept: 'application/json', 'user-agent': 'CyborgBot/1.0 (https://t.me/HamyGroupBot)' } },
    ).catch(() => null);
    if (!r || !r.ok) return null;
    const j = await r.json().catch(() => null);
    if (!j || j.type === 'disambiguation') return null;
    // الأصل الأول: أوضح صورة متاحة، والـproxy هو اللي بيصغّرها.
    return j.originalimage?.source || j.thumbnail?.source || null;
  };

  let src = await summary(name);
  if (!src) {
    // صفحات التوضيح (زي «أم كلثوم») بتحتاج بحث الأول.
    const r = await fetch(
      `https://ar.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=${encodeURIComponent(name)}`,
      { headers: { accept: 'application/json', 'user-agent': 'CyborgBot/1.0 (https://t.me/HamyGroupBot)' } },
    ).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    const first = j?.query?.search?.[0]?.title;
    if (first && first !== name) src = await summary(first);
  }

  let url = src
    // a=t = القص من فوق، عشان اسم اللاعب اللي على القميص تحت يتقطع.
    ? `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=480&h=480&fit=cover&a=t&blur=${PHOTO_BLUR}&output=png`
    : null;
  // البروكسي خدمة عامة — لو وقع، بنبعت الصورة الأصلية بدل ما الكارت يختفي خالص.
  if (url) {
    const alive = await fetch(url, { method: 'GET' }).then((r) => r.ok).catch(() => false);
    if (!alive) url = src;
  }
  // بنكاش اللينك اللي لقياه بس. «مفيش صورة» مش بنخزنه ٣٠ يوم —
  // لو ويكيبيديا ردت غلط مرة، البوت كان هيفضل شايف اللاعب من غير صورة.
  if (url) {
    try {
      await env.SETTINGS.put(cacheKey, url, { expirationTtl: 30 * 24 * 3600 });
    } catch {}
  }
  return url;
}

// أزرار الكارت: ليبلات حقيقية بدل ما الكارت ينزل من غير أي زرار مفهوم.
// 2026-12-30 · جروبات مستثناة من كارت النجم: -2073945976264 هي رسايل مباشرة لقناة
// (تيليجرام بيرفض أي إرسال فيها من غير topic)، ومحمد: مفيش حاجة في القنوات.
export const CARD_SKIP = new Map([
  ['-2073945976264', 'رسايل مباشرة لقناة — ممنوع الإرسال فيها'],
  ['-1004316047539', 'جروب مذاكرة — ممنوع أي كارت فيه'],
]);

const DROP_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '🟢 عادي', callback_data: 'st:r:common' },
      { text: '🔵 نادر', callback_data: 'st:r:rare' },
      { text: '🟡 اسطوري', callback_data: 'st:r:legend' },
    ],
    [{ text: '🏆 توب المجمّعين', callback_data: 'st:top' }],
  ],
};

export async function startDrop(env, chatId, { cardId = null, now = Date.now(), rng = Math.random } = {}) {
  const card = cardId ? cardById(cardId) : pickCard(rng);
  if (!card) return null;
  // ٢٠٢٦-١٢-٢٩ · الكارت بينزل بصورة لاعب حقيقية مشوّشة. مفيش صورة = مفيش كارت:
  // بنجرّب كروت تانية بدل ما ننزّل كارت من غير صورة.
  let photo = await wikiPhoto(env, card.name).catch(() => null);
  let chosen = card;
  // 2026-12-30 · صورة ناقصة مش لازم تمنع الكارت: بندور على نجم تاني عنده صورة،
  // ولو مفيش، الكارت بينزل نص من غير صورة — الجروب مبيتسابش من غير كارت.
  for (let i = 0; i < 5 && !photo; i += 1) {
    chosen = pickCard(rng);
    photo = await wikiPhoto(env, chosen.name).catch(() => null);
  }
  let sent = null;
  if (photo) {
    sent = await sendPhoto(env, chatId, photo, dropText(chosen, 0), DROP_KEYBOARD).catch(() => null);
  } else {
    sent = await sendMessage(env, chatId, dropText(chosen, 0), { reply_markup: DROP_KEYBOARD }).catch(() => null);
  }
  // 2026-12-30 · سبب فشل الإرسال لازم يبان بدل ما الكارت يختفي في صمت.
  if (!sent?.ok) return { error: String(sent?.error || sent?.description || 'send_failed'), card: chosen.name, photo: Boolean(photo) };
  const messageId = sent?.result?.message_id ?? null;
  const dropId = `d${now.toString(36)}${Math.floor(rng() * 1e6).toString(36)}`;
  await w(
    env,
    'INSERT OR REPLACE INTO card_drops (chat_id, drop_id, card_id, created_at, expires_at, hint_stage, message_id) VALUES (?, ?, ?, ?, ?, 0, ?)',
    [String(chatId), dropId, chosen.id, iso(now), iso(now + WINDOW_MS), messageId],
  );
  await setNextDrop(env, chatId, now + nextGap(rng));
  return { card: chosen, dropId, messageId };
}

async function closeDrop(env, drop, { winner = null, now = Date.now() } = {}) {
  await w(
    env,
    'UPDATE card_drops SET closed_at = ?, won_by = ?, won_at = ? WHERE chat_id = ? AND drop_id = ?',
    [iso(now), winner ? winner.id : null, winner ? iso(now) : null, String(drop.chat_id), drop.drop_id],
  );
  const card = cardById(drop.card_id);
  if (!card) return;
  const text = winner ? wonText(card, winner, winner.meta) : `🃏 الوقت خلص — محدش كتب اسم النجم.\nالنجم كان: <b>${escapeHtml(card.name)}</b> ${RARITY[card.rarity].emoji} ${RARITY[card.rarity].label}`;
  if (drop.message_id) {
    // الكارت صورة، فالكشف بيتعدّل في الكابشن. لو مش صورة، نرجع للنص.
    const edited = await editCaption(env, Number(drop.chat_id), drop.message_id, text).catch(() => null);
    if (edited?.ok) return;
    const asText = await editMessage(env, Number(drop.chat_id), drop.message_id, text).catch(() => null);
    if (asText?.ok) return;
  }
  await sendMessage(env, Number(drop.chat_id), text).catch(() => {});
}

async function giveCard(env, chatId, userId, cardId, now = Date.now()) {
  const row = await one(env, 'SELECT qty FROM star_cards WHERE chat_id = ? AND user_id = ? AND card_id = ?', [String(chatId), userId, cardId]);
  if (row) {
    await w(env, 'UPDATE star_cards SET qty = qty + 1 WHERE chat_id = ? AND user_id = ? AND card_id = ?', [String(chatId), userId, cardId]);
  } else {
    await w(env, 'INSERT INTO star_cards (chat_id, user_id, card_id, qty, first_at) VALUES (?, ?, ?, 1, ?)', [String(chatId), userId, cardId, iso(now)]);
  }
  const counts = await one(env, 'SELECT COUNT(*) AS n FROM star_cards WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  return { isNew: !row, unique: Number(counts?.n) || 0 };
}

/** أي رسالة في الجروب بتعدي هنا: لو فيها اسم النجم اللي نازل، صاحبها ياخد الكارت. */
export async function checkCardAnswer(env, message, { now = Date.now() } = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = messageText(message).trim();
  if (!chatId || !user || user.is_bot || !text || text.length > 60) return false;

  const drop = await activeDrop(env, chatId, now);
  if (!drop) return false;
  const card = cardById(drop.card_id);
  if (!card || !sameName(text, card.name)) return false;

  const res = await giveCard(env, chatId, user.id, card.id, now);
  await closeDrop(env, drop, { winner: { id: user.id, ...user, meta: res }, now });
  return true;
}

// ---------------- الكرون ----------------

/** كل دقيقة: تلميحات متدرجة، قفل المنتهي، ونزول كارت جديد لو وقته جه. */
export async function cardsTick(env, { now = Date.now(), rng = Math.random, only = null } = {}) {
  // ١) الكروت المفتوحة: تلميح جديد أو قفل. استعلام واحد لكل الجروبات،
  //    عشان الكرون ده بيشتغل كل دقيقة ومش حملة على D1.
  const open = await q(env, 'SELECT * FROM card_drops WHERE closed_at IS NULL ORDER BY created_at ASC LIMIT 10');
  for (const drop of open) {
    const chatId = Number(drop.chat_id);
    const card = cardById(drop.card_id);
    if (!card) { await closeDrop(env, drop, { now }); continue; }
    if (now >= Date.parse(drop.expires_at)) { await closeDrop(env, drop, { now }); continue; }
    const stage = Number(drop.hint_stage) || 0;
    const nextStage = stage < 2 && now >= Date.parse(drop.created_at) + HINT_AT[stage] ? stage + 1 : stage;
    if (nextStage === stage) continue;
    await w(env, 'UPDATE card_drops SET hint_stage = ? WHERE chat_id = ? AND drop_id = ?', [nextStage, String(chatId), drop.drop_id]);
    if (drop.message_id) {
      // الكارت بقى صورة، فالتلميح بيتعدّل في الكابشن مش في نص الرسالة.
      await editCaption(env, chatId, drop.message_id, dropText(card, nextStage), { reply_markup: DROP_KEYBOARD }).catch(() => null);
    }
  }

  // ٢) كروت جديدة: الجروبات اللي موعدها جه — ٤ في الدقيقة بحد أقصى.
  // 2027-01-01 · قراءة واحدة بدل قراءة لكل جروب: الإعدادات جاية مع نفس الاستعلام،
  // والجروبات الساكنة (مفيش رسالة في آخر ساعة) بتتخطى — كانت بتدفع قراءة كل دقيقة.
  const idleCutoff = iso(now - 60 * 60 * 1000);
  const due = await q(
    env,
    "SELECT g.chat_id AS chat_id, s.json AS json FROM groups g " +
      "LEFT JOIN config c ON c.key = 'card:next:' || g.chat_id " +
      "LEFT JOIN settings s ON s.chat_id = g.chat_id " +
      'WHERE g.active = 1 AND (c.value IS NULL OR c.value <= ?) ' +
      'AND EXISTS (SELECT 1 FROM msg_log m WHERE m.chat_id = g.chat_id AND m.at >= ?) LIMIT 4',
    [iso(now), idleCutoff],
  );
  for (const row of due) {
    const chatId = Number(row.chat_id);
    if (CARD_SKIP.has(String(chatId))) {
      await setNextDrop(env, chatId, now + 365 * 24 * 3600 * 1000);
      continue;
    }
    // وقت إيقاف البوستات: جروب الاختبار بس هو اللي بياخد كروت.
    if (only && !only.has(String(chatId))) {
      await setNextDrop(env, chatId, now + 6 * 3600 * 1000);
      continue;
    }
    let settings = null;
    try { settings = row.json ? JSON.parse(row.json) : null; } catch { settings = null; }
    if (settings === null) settings = await getSettings(env, chatId).catch(() => null);
    if (!settings?.games?.enabled) {
      // الألعاب مقفولة: منسيبش الجروب في الطابور كل دقيقة.
      await setNextDrop(env, chatId, now + 6 * 3600 * 1000);
      continue;
    }
    if (await latestOpenDrop(env, chatId)) continue;
    await startDrop(env, chatId, { now, rng });
  }
  return true;
}

// ---------------- المجموعة ----------------

export async function collectionOf(env, chatId, userId) {
  const rows = await q(env, 'SELECT card_id, qty FROM star_cards WHERE chat_id = ? AND user_id = ? ORDER BY first_at DESC', [String(chatId), userId]);
  const mine = rows.map((r) => ({ card: cardById(r.card_id), qty: Number(r.qty) || 0 })).filter((x) => x.card);
  const by = { common: 0, rare: 0, legend: 0 };
  for (const item of mine) by[item.card.rarity] += 1;
  return { cards: mine, unique: mine.length, total: mine.reduce((s, x) => s + x.qty, 0), by };
}

export async function topCollectors(env, chatId, limit = 10) {
  return q(
    env,
    'SELECT user_id, COUNT(*) AS unique_cards, SUM(qty) AS total FROM star_cards WHERE chat_id = ? GROUP BY user_id ORDER BY unique_cards DESC, total DESC, user_id ASC LIMIT ?',
    [String(chatId), limit],
  );
}

async function nameOf(env, chatId, userId) {
  const row = await one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return row?.first_name || `عضو ${userId}`;
}

/** هدية مكرر: لازم يكون معاك نسختين، والتاني يبقى متحدد بالرد. */
export async function giftCard(env, chatId, from, target, nameText) {
  if (!target) return { ok: false, reason: 'reply' };
  if (target.id === from.id) return { ok: false, reason: 'self' };
  if (target.is_bot) return { ok: false, reason: 'bot' };
  const card = cardByName(nameText);
  if (!card) return { ok: false, reason: 'unknown' };
  const row = await one(env, 'SELECT qty FROM star_cards WHERE chat_id = ? AND user_id = ? AND card_id = ?', [String(chatId), from.id, card.id]);
  const qty = Number(row?.qty) || 0;
  if (!qty) return { ok: false, reason: 'notyours' };
  if (qty < 2) return { ok: false, reason: 'lastcopy' };

  await w(env, 'UPDATE star_cards SET qty = qty - 1 WHERE chat_id = ? AND user_id = ? AND card_id = ?', [String(chatId), from.id, card.id]);
  const res = await giveCard(env, chatId, target.id, card.id);
  return { ok: true, card, isNew: res.isNew, unique: res.unique };
}

// ---------------- الأوامر ----------------

export async function handleStarsCommand(env, message, ctx = {}) {
  const raw = String(ctx?.raw || '').trim();
  const chatId = message.chat.id;
  const user = message.from || {};
  const isPrivate = message.chat.type === 'private' || Number(chatId) > 0;

  // «اهدي كارت <اسم>» بالرد على العضو
  const gift = raw.match(/^(?:اهدي|اهدى|هدي)\s+كارت\s*(.*)$/);
  if (gift) {
    if (isPrivate) return sendMessage(env, chatId, 'الهدية بتتم في الجروب — رد على العضو واكتب «اهدي كارت <اسم>».');
    const settings = await getSettings(env, chatId);
    if (!settings.games?.enabled) return false;
    const res = await giftCard(env, chatId, user, message.reply_to_message?.from, gift[1]);
    if (res.ok) {
      return sendMessage(
        env,
        chatId,
        `🎁 ${mention(user.id, displayName(user))} هدى ${mention(message.reply_to_message.from.id, displayName(message.reply_to_message.from))} كارت «${escapeHtml(res.card.name)}»\n${res.isNew ? `بقى عنده ${ar(res.unique)} من ${ar(TOTAL_CARDS)} كارت.` : 'كان عنده الكارت ده — بقى نسخة زيادة.'}`,
      );
    }
    const why = {
      reply: 'رد على العضو اللي هتاخده الهدية في رسالته.',
      self: 'مش هتهدي نفسك.',
      bot: 'البوت مش بيلم كروت.',
      unknown: 'مفيش كارت بالاسم ده. اكتب «كروت النجوم» تشوف القايمة.',
      notyours: 'الكارت ده مش معاك أصلاً.',
      lastcopy: 'دي نسختك الوحيدة — الهدية للمكرر بس.',
    }[res.reason] || 'مش عارف أهدي الكارت ده.';
    return sendMessage(env, chatId, why);
  }

  if (!['كروتي', 'كروت النجوم', 'توب المجمعين', 'توب الكروت', 'نزل كارت'].includes(raw)) return false;

  if (raw === 'نزل كارت') {
    if (!ctx?.admin) return sendMessage(env, chatId, 'تنزيل الكارت للمشرفين — أو استنى الكارت بينزل لوحده.');
    const open = await latestOpenDrop(env, chatId);
    if (open) {
      const card = cardById(open.card_id);
      return sendMessage(env, chatId, card ? `فيه كارت شغال دلوقتي (${escapeHtml(card.name)}) — استنى يخلص.` : 'فيه كارت شغال دلوقتي.');
    }
    const started = await startDrop(env, chatId);
    if (!started) return sendMessage(env, chatId, 'معرفتش أنزّل كارت دلوقتي.');
    return true;
  }

  const settings = await getSettings(env, chatId).catch(() => null);
  if (!settings?.games?.enabled) return false;

  if (raw === 'كروت النجوم') {
    return sendMessage(
      env,
      chatId,
      [
        `🃏 <b>كروت النجوم — ${ar(TOTAL_CARDS)} كارت</b>`,
        RULE,
        `🟢 عادي — ${ar(STAR_CARDS.filter((c) => c.rarity === 'common').length)} كارت`,
        `🔵 نادر — ${ar(STAR_CARDS.filter((c) => c.rarity === 'rare').length)} كارت`,
        `🟡 اسطوري — ${ar(STAR_CARDS.filter((c) => c.rarity === 'legend').length)} كارت`,
        RULE,
        '<b>إزاي تاخد كارت</b>',
        `البوت بينزّل كارت من غير اسم — تصنيف وعدد حروف. أول واحد يكتب اسم النجم في دقيقتين ياخده، وبعد ${ar(45)} ثانية بينزل أول حرف، وبعد ${ar(90)} ثانية آخر حرف.`,
        RULE,
        '<b>أوامرك</b>',
        '«كروتي» — مجموعتك',
        '«توب المجمعين» — ترتيب الجروب',
        '«اهدي كارت &lt;الاسم&gt;» بالرد — تهدي مكرر',
      ].join('\n'),
    );
  }

  if (raw === 'توب المجمعين' || raw === 'توب الكروت') {
    const top = await topCollectors(env, chatId, 10);
    if (!top.length) return sendMessage(env, chatId, 'محدش جمع كارت لسه — أول كارت ينزل، اكتب اسم النجم بسرعة.');
    const lines = ['🏆 <b>توب المجمعين</b>', RULE];
    for (let i = 0; i < top.length; i += 1) {
      const name = await nameOf(env, chatId, top[i].user_id);
      lines.push(`${ar(i + 1)}. ${mention(top[i].user_id, name)} — ${ar(Number(top[i].unique_cards))} كارت${Number(top[i].total) > Number(top[i].unique_cards) ? ` (+${ar(Number(top[i].total) - Number(top[i].unique_cards))} مكرر)` : ''}`);
    }
    return sendMessage(env, chatId, lines.join('\n'));
  }

  // «كروتي»
  if (isPrivate) return sendMessage(env, chatId, 'الكروت في الجروبات — اكتب «كروتي» في الجروب.');
  const mine = await collectionOf(env, chatId, user.id);
  if (!mine.unique) return sendMessage(env, chatId, 'لسه معندكش كروت. أول ما كارت ينزل اكتب اسم النجم بسرعة — اللي بيلحق بيلقط.');
  const pct = Math.round((mine.unique / TOTAL_CARDS) * 100);
  const filled = Math.round(pct / 10);
  const bar = '▰'.repeat(filled) + '▱'.repeat(10 - filled);
  const lines = [
    '🃏 <b>مجموعتي — اجمع الكروت</b>',
    RULE,
    `معاك ${messageCount(mine.total)} · ${ar(mine.unique)} مختلف من ${ar(TOTAL_CARDS)}`,
    `اكتملت ${ar(pct)}% ${bar}`,
    '',
    `${RARITY.legend.emoji} اسطوري · ${ar(mine.by.legend)} من ${ar(byRarity('legend'))}`,
    `${RARITY.rare.emoji} نادر · ${ar(mine.by.rare)} من ${ar(byRarity('rare'))}`,
    `${RARITY.common.emoji} عادي · ${ar(mine.by.common)} من ${ar(byRarity('common'))}`,
    RULE,
    'اهدي كارت لصاحبك: «اهدي كارت + الاسم» بالرد عليه في الجروب',
  ];
  if (mine.total > mine.unique) lines.push(`<i>وعندك ${ar(mine.total - mine.unique)} مكرر تقدر تهديهم.</i>`);
  const keyboard = {
    inline_keyboard: [
      [
        { text: '🟡 اسطوري', callback_data: 'st:r:legend' },
        { text: '🔵 نادر', callback_data: 'st:r:rare' },
        { text: '🟢 عادي', callback_data: 'st:r:common' },
      ],
      [{ text: '🏆 توب المجمّعين', callback_data: 'st:top' }],
    ],
  };
  return sendMessage(env, chatId, lines.join('\n'), { reply_markup: keyboard });
}

// ---------------- أزرار «كروتي» ----------------

/** كارت تصنيف واحد: كل كروته، ومعاه ✅ اللي معاك. */
export async function rarityCard(env, chatId, userId, rarity) {
  const meta = RARITY[rarity];
  if (!meta) return null;
  const rows = await q(env, 'SELECT card_id FROM star_cards WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  const mine = new Set(rows.map((r) => r.card_id));
  const pool = STAR_CARDS.filter((c) => c.rarity === rarity);
  const have = pool.filter((c) => mine.has(c.id)).length;
  const lines = [
    `${meta.emoji} <b>كروت ${meta.label}</b>`,
    RULE,
    `معاك ${ar(have)} من ${ar(pool.length)}`,
    '',
  ];
  for (const card of pool) lines.push(`${mine.has(card.id) ? '✅' : '🔒'} ${escapeHtml(card.name)}`);
  lines.push(RULE, '🔒 يعني لسه مجبتوش — أول ما ينزل، اكتب اسم النجم بسرعة.');
  const keyboard = {
    inline_keyboard: [
      [
        { text: '🟡 اسطوري', callback_data: 'st:r:legend' },
        { text: '🔵 نادر', callback_data: 'st:r:rare' },
        { text: '🟢 عادي', callback_data: 'st:r:common' },
      ],
      [{ text: '🏆 توب المجمّعين', callback_data: 'st:top' }],
    ],
  };
  return { text: lines.join('\n'), keyboard };
}

export async function starsCallback(env, cq) {
  const data = String(cq.data || '');
  if (!data.startsWith('st:')) return false;
  const chatId = cq.message?.chat?.id;
  const userId = cq.from?.id;
  if (!chatId || !userId) return false;
  const [, action, arg] = data.split(':');

  if (action === 'top') {
    const top = await topCollectors(env, chatId, 10);
    if (!top.length) {
      await answerCallback(env, cq.id, 'محدش جمع كارت لسه');
      return true;
    }
    const lines = ['🏆 <b>توب المجمّعين</b>', RULE];
    for (let i = 0; i < top.length; i += 1) {
      const name = await nameOf(env, chatId, top[i].user_id);
      lines.push(`${ar(i + 1)}. ${mention(top[i].user_id, name)} — ${ar(Number(top[i].unique_cards))} من ${ar(TOTAL_CARDS)}`);
    }
    await answerCallback(env, cq.id, '');
    await sendMessage(env, chatId, lines.join('\n')).catch(() => {});
    return true;
  }

  if (action === 'r') {
    const card = await rarityCard(env, chatId, userId, arg);
    if (!card) {
      await answerCallback(env, cq.id, 'تصنيف مش معروف');
      return true;
    }
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  return false;
}
