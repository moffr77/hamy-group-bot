// الزخرفة: تحويل النص لأشكال مزخرفة. الحروف العربية مالهاش بدائل يونيكود مزخرفة،
// فالعربي بيتزخرف بإطار وكشيدة وتشكيل، واللاتيني بس هو اللي بيتغيّر شكله — والأرقام تفضل زي ما هي.
//
// ٣٦ شكل + ١٢ إطار + حروف مزخرفة، وكله بأزرار: الكارت بيوريك ٦ في الصفحة،
// وتنقّل بين «أشكال · إطارات · حروف». النص المطلوب بيتخزن في state لحد ما الزخرفة تخلص.

import { ar } from './voice.js';
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { first, run } from './store.js';
import { escapeHtml } from './text.js';
import { RULE } from './theme.js';

const MAX_INPUT = 60;
const PAGE = 6;
const PENDING_TTL = 3600 * 1000;

const LATIN = {
  bold: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳' },
  italic: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧' },
  mono: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣' },
  script: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏' },
  double: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫' },
  sans: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝖠𝖡𝖢𝖣𝖤𝖥𝖦𝖧𝖨𝖩𝖪𝖫𝖬𝖭𝖮𝖯𝖰𝖱𝖲𝖳𝖴𝖵𝖶𝖷𝖸𝖹𝖺𝖻𝖼𝖽𝖾𝖿𝗀𝗁𝗂𝗃𝗄𝗅𝗆𝗇𝗈𝗉𝗊𝗋𝗌𝗍𝗎𝗏𝗐𝗑𝗒𝗓' },
};

function mapLatin(text, style) {
  const table = LATIN[style];
  if (!table) return text;
  const from = [...table.from];
  const to = [...table.to];
  return [...text]
    .map((ch) => {
      const i = from.indexOf(ch);
      return i >= 0 ? to[i] : ch;
    })
    .join('');
}

/** كشيدة بين حروف الكلمة العربية، من غير ما تلمس الأرقام ولا المسافات. */
export function kashida(text) {
  return text
    .split(' ')
    .map((word) => {
      if (!/[\u0621-\u064A]/.test(word)) return word;
      const chars = [...word];
      const out = [];
      chars.forEach((ch, i) => {
        out.push(ch);
        const next = chars[i + 1];
        const bothArabic = /[\u0621-\u064A]/.test(ch) && next && /[\u0621-\u064A]/.test(next);
        if (bothArabic && i % 2 === 1) out.push('\u0640');
      });
      return out.join('');
    })
    .join(' ');
}

/** أشكال سطر واحد: النص نفسه بيفضل زي ما هو، اللي بيتغير اللي حواليه. */
export const SHAPES = [
  ['نجوم', (t) => `✧･ﾟ: *${t}* :ﾟ･✧`],
  ['نجمة', (t) => `✦ ${t} ✦`],
  ['نجوم تانية', (t) => `✩ ${t} ✩`],
  ['قلب', (t) => `♡ ${t} ♡`],
  ['قلوب', (t) => `♥ ${t} ♥`],
  ['قلب كبير', (t) => `❥ ${t} ❥`],
  ['قوس', (t) => `「${t}」`],
  ['موجة', (t) => `•´¯\`¯·. ${t} .·¯\`¯´•`],
  ['إطار قرآني', (t) => `﴿ ${t} ﴾`],
  ['وردة', (t) => `✿ ${t} ✿`],
  ['وردة تانية', (t) => `❀ ${t} ❀`],
  ['خط', (t) => `▬▬ ${t} ▬▬`],
  ['خطين', (t) => `═ ${t} ═`],
  ['سهم', (t) => `➤ ${t} ➤`],
  ['سهم تاني', (t) => `➳ ${t} ➳`],
  ['برق', (t) => `⚡ ${t} ⚡`],
  ['نار', (t) => `🔥 ${t} 🔥`],
  ['قمر', (t) => `☾ ${t} ☽`],
  ['شمس', (t) => `☀ ${t} ☀`],
  ['ملكي', (t) => `♛ ${t} ♛`],
  ['ماسة', (t) => `◆ ${t} ◆`],
  ['معين', (t) => `❖ ${t} ❖`],
  ['مثلث', (t) => `▲ ${t} ▲`],
  ['دواير', (t) => `◦•●◉ ${t} ◉●•◦`],
  ['زخرفة', (t) => `༺ ${t} ༻`],
  ['زخرفة تانية', (t) => `꧁ ${t} ꧂`],
  ['أقواس', (t) => `【${t}】`],
  ['نقط', (t) => `•·.· ${t} ·.·•`],
  ['شريط', (t) => `╰☆☆ ${t} ☆☆╯`],
  ['كشيدة', (t) => kashida(t)],
];

/** ١٢ إطار: صندوق حوالين النص. */
export const FRAMES = [
  ['صندوق', (t) => `╔═══╗\n║ ${t} ║\n╚═══╝`],
  ['خط رفيع', (t) => `┌─────┐\n│ ${t} │\n└─────┘`],
  ['مربع', (t) => `▛▀▀▀▜\n▌ ${t} ▐\n▙▄▄▄▟`],
  ['مدور', (t) => `╭─────╮\n│ ${t} │\n╰─────╯`],
  ['ملكي', (t) => `╔═════╗\n║ ✦ ${t} ✦ ║\n╚═════╝`],
  ['معينات', (t) => `▄▀▄▀▄\n ${t} \n▀▄▀▄▀`],
  ['مزدوج', (t) => `╬═══╬\n║ ${t} ║\n╬═══╬`],
  ['تظليل', (t) => `░▒▓ ${t} ▓▒░`],
  ['زوايا', (t) => `◤ ${t} ◥`],
  ['شرايط', (t) => `▁ ▂ ▄ ${t} ▄ ▂ ▁`],
  ['ناعم', (t) => `╭•·.· ${t} ·.·•╮`],
  ['سهام', (t) => `❰❰ ${t} ❱❱`],
];

/** الحروف المزخرفة (لاتيني بس — العربي مالوش بدائل شكلية). */
export function styleList(input) {
  const text = String(input || '').trim().slice(0, MAX_INPUT);
  if (!text) return [];
  return [
    { name: 'عريض', value: mapLatin(text, 'bold') },
    { name: 'مائل', value: mapLatin(text, 'italic') },
    { name: 'ثابت', value: mapLatin(text, 'mono') },
    { name: 'مزخرف', value: mapLatin(text, 'script') },
    { name: 'مفرغ', value: mapLatin(text, 'double') },
    { name: 'بسيط', value: mapLatin(text, 'sans') },
  ].filter((s) => s.value !== text);
}

function unique(items, text) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item.value || item.value === text || seen.has(item.value)) continue;
    seen.add(item.value);
    out.push(item);
  }
  return out;
}

export function shapesOf(input) {
  const text = String(input || '').trim().slice(0, MAX_INPUT);
  if (!text) return [];
  return unique([...SHAPES.map(([name, make]) => ({ name, value: make(text) })), ...styleList(text)], text);
}

export function framesOf(input) {
  const text = String(input || '').trim().slice(0, MAX_INPUT);
  if (!text) return [];
  return unique(FRAMES.map(([name, make]) => ({ name, value: make(text) })), text);
}

/** كل الأشكال المتاحة لنص واحد (متوافق مع اللي كان قبل كده). */
export function decorate(input) {
  return shapesOf(input);
}

/** الزخرفة مسموحة بس على نص مفيهوش أوامر ولا لينكات. */
export function isDecorable(text) {
  const value = String(text || '').trim();
  if (!value || value.length > MAX_INPUT) return false;
  if (/https?:\/\/|t\.me\/|@[A-Za-z0-9_]{4,}/.test(value)) return false;
  return true;
}

// ---------------- النص المحفوظ لحد ما يختار ----------------

const pendKey = (chatId, userId) => `zk:${chatId}:${userId}`;

export async function savePending(env, chatId, userId, text) {
  await run(
    env,
    'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    [pendKey(chatId, userId), JSON.stringify({ text, at: Date.now() }), new Date().toISOString()],
  ).catch(() => {});
}

export async function loadPending(env, chatId, userId) {
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [pendKey(chatId, userId)]).catch(() => null);
  if (!row?.value) return null;
  try {
    const value = JSON.parse(row.value);
    if (!value?.text) return null;
    if (Date.now() - Number(value.at || 0) > PENDING_TTL) return null;
    return value;
  } catch {
    return null;
  }
}

// ---------------- الكارت ----------------

const VIEW_TITLE = { s: 'أشكال', f: 'إطارات', t: 'حروف' };

export async function zakhrafaCard(env, chatId, userId, { view = 's', page = 0 } = {}) {
  const pending = await loadPending(env, chatId, userId);
  if (!pending) return null;
  const kind = VIEW_TITLE[view] ? view : 's';
  const items = kind === 'f' ? framesOf(pending.text) : kind === 't' ? styleList(pending.text) : shapesOf(pending.text);
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const current = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const slice = items.slice(current * PAGE, current * PAGE + PAGE);

  const lines = [
    `✨ <b>زخرفة «${escapeHtml(pending.text)}»</b>`,
    RULE,
    `<b>${VIEW_TITLE[kind]}</b> — صفحة ${ar(current + 1)} من ${ar(pages)}`,
    '',
  ];
  if (!slice.length) lines.push('<i>مفيش أشكال في القسم ده للنص دا (الحروف المزخرفة للاتيني بس).</i>');
  slice.forEach((item, i) => lines.push(`${ar(current * PAGE + i + 1)}. ${escapeHtml(item.value)}`));

  const tabs = ['s', 'f', 't'].map((key) => ({
    text: `${kind === key ? '• ' : ''}${VIEW_TITLE[key]}`,
    callback_data: `zk:${key}:0`,
  }));
  const nav = [];
  if (current > 0) nav.push({ text: '◀️', callback_data: `zk:${kind}:${current - 1}` });
  if (current < pages - 1) nav.push({ text: '▶️', callback_data: `zk:${kind}:${current + 1}` });
  const keyboard = { inline_keyboard: nav.length ? [tabs, nav] : [tabs] };
  return { text: lines.join('\n'), keyboard };
}

/** «زخرف <النص>»: بيحفظ النص ويبعت الكارت. */
export async function sendZakhrafa(env, chatId, text, userId = 0) {
  const value = String(text || '').trim();
  if (!isDecorable(value)) {
    return sendMessage(env, chatId, 'النص طويل أو فيه لينك أو منشن — الزخرفة للنص العادي بس (لحد 60 حرف).');
  }
  await savePending(env, chatId, userId, value);
  const card = await zakhrafaCard(env, chatId, userId, { view: 's', page: 0 });
  return sendMessage(env, chatId, card.text, { reply_markup: card.keyboard });
}

/** أزرار الكارت: تنقّل بين الأشكال والإطارات والحروف. */
export async function zakhrafaCallback(env, cq) {
  const data = String(cq.data || '');
  if (!data.startsWith('zk:')) return false;
  const [, view, pageRaw] = data.split(':');
  const chatId = cq.message?.chat?.id;
  const userId = cq.from?.id;
  if (!chatId || !userId) return false;

  const card = await zakhrafaCard(env, chatId, userId, { view, page: Number(pageRaw) || 0 });
  if (!card) {
    await answerCallback(env, cq.id, 'اكتب «زخرف اسمك» الأول');
    return true;
  }
  await answerCallback(env, cq.id, '');
  const edited = await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => null);
  if (!edited?.ok) await sendMessage(env, chatId, card.text, { reply_markup: card.keyboard }).catch(() => {});
  return true;
}

export const ZAKHRAFA_HELP =
  '✨ <b>الزخرفة</b>\n' +
  'اكتب: <b>زخرف</b> وبعدها النص، وأنا أرجّعلك الأشكال في كارت بأزرار.\n' +
  RULE + '\n' +
  'مثال: زخرف محمد\n' +
  `${ar(SHAPES.length + 6)} شكل · ${ar(FRAMES.length)} إطار · وحروف مزخرفة للاتيني\n` +
  `<i>أقصى طول ${ar(MAX_INPUT)} حرف، والأرقام بتفضل زي ما هي.</i>`;
