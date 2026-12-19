// الزخرفة: تحويل النص لأشكال مزخرفة. الحروف العربية مالهاش بدائل يونيكود مزخرفة،
// فالعربي بيتزخرف بإطار وكشيدة وتشكيل، واللاتيني بس هو اللي بيتغيّر شكله — والأرقام تفضل زي ما هي.

import { ar } from './voice.js';

const MAX_INPUT = 60;

const LATIN = {
  bold: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳' },
  italic: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧' },
  mono: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣' },
  script: { from: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', to: '𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏' },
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

/** كل الأشكال المتاحة لنص واحد. الأرقام بتفضل زي ما هي في كل الحالات. */
export function decorate(input) {
  const text = String(input || '').trim().slice(0, MAX_INPUT);
  if (!text) return [];
  return [
    { name: 'نجوم', value: `✧･ﾟ: *${text}* :ﾟ･✧` },
    { name: 'نجمة', value: `✦ ${text} ✦` },
    { name: 'قلب', value: `♡ ${text} ♡` },
    { name: 'قوس', value: `「${text}」` },
    { name: 'موجة', value: `•´¯\`¯·. ${text} .·¯\`¯´•` },
    { name: 'إطار', value: `﴿ ${text} ﴾` },
    { name: 'وردة', value: `✿ ${text} ✿` },
    { name: 'خط', value: `▬▬ ${text} ▬▬` },
    { name: 'كشيدة', value: kashida(text) },
    { name: 'عريض', value: mapLatin(text, 'bold') },
    { name: 'مائل', value: mapLatin(text, 'italic') },
    { name: 'ثابت', value: mapLatin(text, 'mono') },
    { name: 'مزخرف', value: mapLatin(text, 'script') },
  ].filter((v) => v.value !== text);
}

/** الزخرفة مسموحة بس على نص مفيهوش أوامر ولا لينكات. */
export function isDecorable(text) {
  const value = String(text || '').trim();
  if (!value || value.length > MAX_INPUT) return false;
  if (/https?:\/\/|t\.me\/|@[A-Za-z0-9_]{4,}/.test(value)) return false;
  return true;
}

export const ZAKHRAFA_HELP =
  '✨ <b>الزخرفة</b>\n' +
  'اكتب: <b>زخرفة</b> وبعدها النص، وأنا أرجّعلك ٩ أشكال تختار منهم.\n' +
  '——————————\n' +
  'مثال: زخرفة محمد\n' +
  `<i>أقصى طول ${ar(MAX_INPUT)} حرف، والأرقام بتفضل زي ما هي.</i>`;
