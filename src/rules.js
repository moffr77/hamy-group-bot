// القواعد الجاهزة: ٥ أنواع × ٨ قوانين. الأدمن يختار النوع والبوت يعتمده على الجروب
// في ضغطة — بدل ما يظبط تسع أقفال والعقوبة والإنذارات واحدة واحدة.
//
// القوانين مش نصوص مكتوبة بإيد: كل نوع عنده «باكدج» من التعديلات، والنص اللي بيتعرض
// بيتولد من نفس التعديلات. يعني اللي الأدمن بيقراه هو اللي البوت بيعمله بالظبط.
import { sendMessage, answerCallback, editMessage } from './tg.js';
import { getSettings, saveSettings, forgetSettings } from './store.js';
import { escapeHtml } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

/** تسميات القوانين: كل مفتاح في الإعدادات ووصفه. */
const LAW_LABELS = {
  'locks.links': ['الروابط', (v) => (v ? 'مقفولة' : 'مفتوحة')],
  'locks.forwards': ['التوجيه', (v) => (v ? 'مقفول' : 'مفتوح')],
  'locks.mentions': ['المنشن', (v) => (v ? 'مقفول' : 'مفتوح')],
  'locks.media': ['الميديا', (v) => (v ? 'مقفولة' : 'مفتوحة')],
  'locks.stickers': ['الملصقات', (v) => (v ? 'مقفولة' : 'مفتوحة')],
  'locks.gifs': ['المتحركة', (v) => (v ? 'مقفولة' : 'مفتوحة')],
  'locks.words': ['الكلمات الممنوعة', (v) => (v ? 'مقفولة' : 'مفتوحة')],
  'locks.edited': ['تعديل الرسايل', (v) => (v ? 'ممنوع' : 'مسموح')],
  'locks.flood': ['التكرار', (v) => (v ? 'مقفول' : 'مفتوح')],
  'welcome.enabled': ['الترحيب', (v) => (v ? 'شغال' : 'مقفول')],
  'games.enabled': ['الألعاب', (v) => (v ? 'شغالة' : 'مقفولة')],
  'extras.porn.enabled': ['مانع الإباحي', (v) => (v ? 'شغال' : 'مقفول')],
  'extras.edit_guard.enabled': ['حماية التعديل', (v) => (v ? 'شغالة' : 'مقفولة')],
  'extras.interaction.mention': ['رد التفاعل', (v) => (v ? 'شغال' : 'مقفول')],
};

const PENALTY_LABEL = { delete: 'مسح', warn: 'إنذار', mute: 'كتم', kick: 'طرد', ban: 'حظر' };

function valueAt(settings, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), settings);
}

/** نصوص القوانين من الباكدج نفسه — مش نص مكتوب لوحده. */
export function lawsOf(preset) {
  const laws = [];
  for (const [path, value] of Object.entries(preset.patch)) {
    if (path === 'penalty') {
      laws.push(['العقوبة', `العقوبة: ${PENALTY_LABEL[value] || value}`]);
      continue;
    }
    if (path === 'warn_limit') {
      laws.push(['الإنذارات', `الإنذارات: ${ar(value)}`]);
      continue;
    }
    if (path === 'warn_action') {
      laws.push(['بعد الإنذارات', `بعد الإنذارات: ${PENALTY_LABEL[value] || value}`]);
      continue;
    }
    if (path === 'locks.flood' && value && typeof value === 'object') {
      laws.push(['حد التكرار', `حد التكرار: ${ar(value.max)} رسالة في ${ar(value.window)} ثانية`]);
      continue;
    }
    if (path === 'flood') {
      laws.push(['حد التكرار', `حد التكرار: ${ar(value.max)} رسالة في ${ar(value.window)} ثانية`]);
      continue;
    }
    const meta = LAW_LABELS[path];
    if (!meta) continue;
    laws.push([meta[0], `${meta[0]}: ${meta[1](value)}`]);
  }
  return laws;
}

/** ٥ أنواع، كل واحد ٨ قوانين بالظبط. */
export const PRESETS = [
  {
    id: 'light',
    name: 'خفيف',
    emoji: '🟢',
    tagline: 'جروب هادي — بنمسك الروابط والزحمة وبس',
    patch: {
      'locks.links': true,
      'locks.forwards': true,
      'locks.flood': true,
      penalty: 'delete',
      warn_limit: 3,
      warn_action: 'mute',
      'welcome.enabled': true,
      'games.enabled': true,
    },
  },
  {
    id: 'balanced',
    name: 'متوسط',
    emoji: '🟡',
    tagline: 'الأنسب لجروب طلبة — كل حاجة مقفولة اللي ليها لازمة',
    patch: {
      'locks.links': true,
      'locks.forwards': true,
      'locks.media': true,
      'locks.stickers': true,
      'locks.words': true,
      'locks.flood': true,
      penalty: 'warn',
      warn_action: 'mute',
    },
  },
  {
    id: 'strict',
    name: 'صارم',
    emoji: '🔴',
    tagline: 'جروب مفتوح للناس — أقفل كل حاجة واطرد اللي بيزعّق',
    patch: {
      'locks.links': true,
      'locks.forwards': true,
      'locks.mentions': true,
      'locks.media': true,
      'locks.stickers': true,
      'locks.edited': true,
      'locks.flood': true,
      penalty: 'kick',
    },
  },
  {
    id: 'study',
    name: 'مذاكرة',
    emoji: '📚',
    tagline: 'كلام بس — مفيش ميديا ولا ألعاب ولا زحمة',
    patch: {
      'locks.links': true,
      'locks.media': true,
      'locks.stickers': true,
      'locks.gifs': true,
      'locks.flood': { max: 4, window: 10, action: 'mute', mute_minutes: 10 },
      'games.enabled': false,
      'welcome.enabled': true,
      penalty: 'delete',
    },
  },
  {
    id: 'fun',
    name: 'هزار',
    emoji: '🎉',
    tagline: 'جروب صحاب — كل حاجة مفتوحة إلا السبام',
    patch: {
      'locks.links': true,
      'locks.forwards': false,
      'locks.media': false,
      'locks.stickers': false,
      'locks.flood': { max: 12, window: 10, action: 'mute', mute_minutes: 5 },
      'games.enabled': true,
      'welcome.enabled': true,
      'extras.interaction.mention': true,
    },
  },
];

export const presetById = (id) => PRESETS.find((p) => p.id === id) || null;

/** بيحط الباكدج على الإعدادات الحالية ويرجّع النسخة الجديدة (من غير ما يحفظ). */
export function applyPatch(settings, preset) {
  const next = JSON.parse(JSON.stringify(settings));
  for (const [path, value] of Object.entries(preset.patch)) {
    const keys = path.split('.');
    let node = next;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (!node[keys[i]] || typeof node[keys[i]] !== 'object') node[keys[i]] = {};
      node = node[keys[i]];
    }
    node[keys[keys.length - 1]] = value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : value;
  }
  next.rules = { preset: preset.id, at: new Date().toISOString() };
  return next;
}

// ---------------- الكروت ----------------

export function rulesCard(activeId = null) {
  const lines = [
    '🛡 <b>القواعد الجاهزة</b>',
    RULE,
    '<i>اختار نوع، شوف القوانين، واعتمدها في ضغطة — البوت يظبط الأقفال والعقوبات لوحده.</i>',
    '',
  ];
  for (const preset of PRESETS) {
    lines.push(`${preset.emoji} <b>${preset.name}</b>${preset.id === activeId ? ' ✅' : ''} — ${preset.tagline}`);
  }
  const rows = PRESETS.map((preset) => [{ text: `${preset.emoji} ${preset.name}`, callback_data: `rl:show:${preset.id}` }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

export function presetCard(preset, activeId = null) {
  const laws = lawsOf(preset);
  const lines = [
    `${preset.emoji} <b>قواعد ${preset.name}</b>${preset.id === activeId ? ' ✅ <i>(مطبقة دلوقتي)</i>' : ''}`,
    `<i>${preset.tagline}</i>`,
    RULE,
  ];
  laws.forEach((law, i) => lines.push(`${ar(i + 1)}. ${law[1]}`));
  const keyboard = {
    inline_keyboard: [
      [{ text: '✅ اعتمد القواعد', callback_data: `rl:apply:${preset.id}` }],
      [{ text: '🛡 أنواع تانية', callback_data: 'rl:home' }],
    ],
  };
  return { text: lines.join('\n'), keyboard };
}

// ---------------- التنفيذ ----------------

export async function applyPreset(env, chatId, id) {
  const preset = presetById(id);
  if (!preset) return { ok: false, reason: 'unknown' };
  const settings = await getSettings(env, chatId);
  const next = applyPatch(settings, preset);
  await saveSettings(env, chatId, next);
  forgetSettings(chatId);
  return { ok: true, preset, laws: lawsOf(preset) };
}

/** «القواعد» — للمشرفين بس، والأزرار هي اللي بتعتمد. */
export async function handleRulesCommand(env, message, ctx = {}) {
  const raw = String(ctx?.raw || '').trim();
  if (!['القواعد', 'القواعد الجاهزة', 'قواعد'].includes(raw)) return false;
  const chatId = message.chat.id;
  if (message.chat.type === 'private' || Number(chatId) > 0) {
    return sendMessage(env, chatId, 'القواعد بتتظبط في الجروب — اكتب «القواعد» هناك.');
  }
  if (!ctx?.admin) return sendMessage(env, chatId, 'القواعد للمشرفين بس.');
  const settings = await getSettings(env, chatId).catch(() => null);
  const card = rulesCard(settings?.rules?.preset || null);
  return sendMessage(env, chatId, card.text, { reply_markup: card.keyboard });
}

export async function rulesCallback(env, cq, { isAdmin = false } = {}) {
  const data = String(cq.data || '');
  if (!data.startsWith('rl:')) return false;
  const chatId = cq.message?.chat?.id;
  if (!chatId) return false;
  const [, action, id] = data.split(':');

  if (!isAdmin) {
    await answerCallback(env, cq.id, 'القواعد للمشرفين بس');
    return true;
  }

  if (action === 'home') {
    const settings = await getSettings(env, chatId).catch(() => null);
    const card = rulesCard(settings?.rules?.preset || null);
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'show') {
    const preset = presetById(id);
    if (!preset) {
      await answerCallback(env, cq.id, 'نوع مش معروف');
      return true;
    }
    const settings = await getSettings(env, chatId).catch(() => null);
    const card = presetCard(preset, settings?.rules?.preset || null);
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'apply') {
    const res = await applyPreset(env, chatId, id);
    if (!res.ok) {
      await answerCallback(env, cq.id, 'نوع مش معروف');
      return true;
    }
    await answerCallback(env, cq.id, `✅ اعتمدت قواعد ${res.preset.name}`);
    const card = presetCard(res.preset, res.preset.id);
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    await sendMessage(
      env,
      chatId,
      `✅ <b>اتعمدت قواعد ${res.preset.name}</b> ${res.preset.emoji}\n${RULE}\n${res.laws.map((l, i) => `${ar(i + 1)}. ${escapeHtml(l[1])}`).join('\n')}\n${RULE}\n<i>أي حاجة منها بتتغير من «الاعدادات» في أي وقت.</i>`,
    ).catch(() => {});
    return true;
  }

  return false;
}
