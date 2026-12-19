// Everything the bot does in a group: commands, welcome, join requests, tags, whispers, points.
import {
  approveJoinRequest,
  sendAudio,
  sendMessage,
  editMessage,
  answerCallback,
  deleteMessage,
  getChatMember,
  restrictMember,
  banMember,
  kickMember,
  FREE_PERMISSIONS,
} from './tg.js';
import { displayName, escapeHtml, menuKey, messageText, normalise } from './text.js';
import {
  addPoints,
  all,
  first,
  getSettings,
  run,
  saveSettings,
  touchMember,
  topMembers,
  warningsFor,
} from './store.js';
import { mute, unmute } from './protect.js';
import { startConfess, startFast, startGuess, startQuiz } from './games.js';
import {
  handleArenaCallback,
  handleArenaMessage,
  startDescribe,
  startDomino,
  startHangman,
  startLudo,
  startMafia,
  startNumGuess,
  startPassword,
  startRps,
} from './arena.js';
import { CARD, PRIVATE_QUICK, addButton, backButton, editCard, groupsCard, sendCard } from './cards.js';
import {
  LOCK_LABELS,
  PENALTIES,
  PENALTY_LABELS,
  PRESETS,
  openDashboard,
  openGroupPanel,
} from './panel.js';
import { G, V, ar, greeting, pick } from './voice.js';
import { menuText, sendSurah, surahKeyboard, todayRef, fetchAyah, searchAyahs } from './quran.js';
import { ZAKHRAFA_HELP, decorate, isDecorable } from './zakhrafa.js';

export { LOCK_LABELS };
export const HELP_TEXT =
  '✨ <b>كل مميزات Cyborg</b>\n' +
  'ده اللي بعمله، وكل أمر عربي من غير سلاش.\n' +
  '——————————\n' +
  '🔒 <b>الحماية</b>\n' +
  'قفل الروابط ، التوجيه ، المعرفات ، الكلام الوسخ ، التكرار ، الصور ، الملصقات ، المتحركة\n' +
  'ونفس الأمر بـ «فتح» بدل «قفل».\n' +
  '⚖️ <b>العقوبات</b> : إنذار ، كتم ، طرد ، حظر ، تقييد (بالرد على الرسالة)\n' +
  '⚙️ <b>الاعدادات</b> : كل الأقفال والعقوبات بالزراير\n' +
  '🪶 <b>حماية جاهزه</b> : خفيفة أو متوسطة أو قوية بضغطة\n' +
  '📣 <b>تاك للكل</b> : منشن للأعضاء، ٨ في الرسالة\n' +
  '🎮 <b>الالعاب</b> : تخمين ، سؤال وجواب ، أسرع واحد ، صارحني\n' +
  '🤫 <b>همسه</b> بالرد على حد : رسالة سرية\n' +
  '🏆 <b>نقاطي</b> ، <b>توب</b> ، <b>ايدي</b> ، و<b>شكرا</b> بالرد بتدي سمعة\n' +
  '📖 <b>القرآن</b> : سور كملفات صوتية ، آية اليوم ، وبحث بالكلمة\n' +
  '✨ <b>الزخرفة</b> : اكتب «زخرفة» وبعدها النص';


export async function roleOf(env, chatId, userId) {
  if (!userId) return 'member';
  const res = await getChatMember(env, chatId, userId);
  const status = res?.result?.status;
  if (status === 'creator') return 'creator';
  if (status === 'administrator') return 'admin';
  if (status === 'member') return 'member';
  return 'other';
}

export function isAdminRole(role) {
  return role === 'creator' || role === 'admin';
}

// ---------------- panel ----------------

const LOCK_EMOJI = {
  links: '🔗',
  forwards: '↪️',
  mentions: '📣',
  words: '🤬',
  flood: '🌊',
  media: '🖼',
  stickers: '🏷',
  gifs: '🎞',
};

const DIVIDER = '——————————';

export function panelText(settings, chatId) {
  const lines = [];
  for (const key of Object.keys(LOCK_LABELS)) {
    const on = Boolean(settings.locks?.[key]);
    lines.push(`${on ? '🔒' : '🔓'} ${LOCK_LABELS[key]}: ${on ? 'مقفول' : 'مفتوح'}`);
  }
  return [
    '🛡 <b>إعدادات Cyborg</b>',
    '',
    '<b>الأقفال</b>',
    ...lines,
    '',
    '<b>العقوبة</b>',
    `⚖️ العقوبة: ${PENALTY_LABELS[settings.penalty] || settings.penalty}`,
    `⚠️ الإنذارات: ${settings.warn_limit} وبعدها ${PENALTY_LABELS[settings.warn_action] || settings.warn_action}`,
    '',
    '<b>المميزات</b>',
    `👋 الترحيب: ${settings.welcome?.enabled ? 'شغال' : 'مقفول'}`,
    `🤫 الهمسة: ${settings.whisper?.enabled ? 'شغالة' : 'مقفولة'}`,
    '',
    `🆔 معرف الجروب: <code>${chatId}</code>`,
  ].join('\n');
}

export function panelKeyboard(settings) {
  const rows = [];
  const keys = Object.keys(LOCK_LABELS);
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(
      keys.slice(i, i + 2).map((key) => ({
        text: `${settings.locks?.[key] ? '🔒' : '🔓'} ${LOCK_LABELS[key]}`,
        callback_data: `l:${key}`,
      })),
    );
  }
  rows.push([{ text: `⚖️ العقوبة: ${PENALTY_LABELS[settings.penalty] || settings.penalty}`, callback_data: 'p:next' }]);
  rows.push([
    { text: '🪶 حماية خفيفة', callback_data: 'pre:light' },
    { text: '⚖️ متوسطة', callback_data: 'pre:medium' },
    { text: '🛡 قوية', callback_data: 'pre:strong' },
  ]);
  rows.push([
    { text: `${settings.welcome?.enabled ? '🔒' : '🔓'} 👋 الترحيب`, callback_data: 'w:toggle' },
    { text: `${settings.whisper?.enabled ? '🔒' : '🔓'} 🤫 الهمسة`, callback_data: 'h:toggle' },
  ]);
  return { inline_keyboard: rows };
}

export async function openPanel(env, chatId, messageId = null) {
  const settings = await getSettings(env, chatId);
  const text = panelText(settings, chatId);
  const keyboard = panelKeyboard(settings);
  if (messageId) return editMessage(env, chatId, messageId, text, { reply_markup: keyboard });
  return sendMessage(env, chatId, text, { reply_markup: keyboard });
}


export async function handleCallback(env, cb, ctx) {
  let data = cb.data || '';
  let dmChat = null;
  if (data.startsWith('d:')) {
    const parts = data.split(':');
    dmChat = Number(parts[1]);
    data = parts.slice(2).join(':');
  }
  const chatId = dmChat || cb.message?.chat?.id;
  const messageId = cb.message?.message_id;
  const user = cb.from;

  if (data.startsWith('c:')) return openCardCallback(env, cb, data.slice(2));
  if (data === 'x:close') {
    if (messageId) await deleteMessage(env, chatId, messageId);
    await answerCallback(env, cb.id, '');
    return { ok: true };
  }

  if (data.startsWith('dg:')) {
    const target = Number(data.slice(3));
    const role = await roleOf(env, target, user.id);
    if (!isAdminRole(role)) {
      await answerCallback(env, cb.id, 'انت مش أدمن في الجروب ده يا صاحبي');
      return { ok: true };
    }
    await answerCallback(env, cb.id, '');
    return openGroupPanel(env, user.id, target, 'home', messageId, Boolean(cb.message?.photo));
  }

  if (data.startsWith('g:')) {
    const kind = data.slice(2);
    const fake = { chat: { id: chatId }, from: cb.from };
    const arenaStarts = {
      hangman: startHangman, rps: startRps, num: startNumGuess, fast: startFast,
      quiz: startQuiz, ludo: startLudo, domino: startDomino, mafia: startMafia,
      password: startPassword, describe: startDescribe,
    };
    if (arenaStarts[kind]) {
      const settings = await getSettings(env, chatId);
      await answerCallback(env, cb.id, 'يلا بينا 🎮');
      return arenaStarts[kind](env, fake, settings);
    }
    if (kind === 'panel') {
      const r = await roleOf(env, chatId, cb.from.id);
      if (!isAdminRole(r)) {
        await answerCallback(env, cb.id, 'دي للأدمن بس يا صاحبي');
        return { ok: true };
      }
      await answerCallback(env, cb.id, '');
      return openPanel(env, chatId, messageId);
    }
    await answerCallback(env, cb.id, 'يلا بينا 🎮');
    const s2 = cb.message?.chat?.type === 'private' ? null : await getSettings(env, chatId);
    if (kind === 'guess') return startGuess(env, fake, s2);
    if (kind === 'quiz') return startQuiz(env, fake, s2);
    if (kind === 'fast') return startFast(env, fake, s2);
    if (kind === 'confess') return startConfess(env, fake, s2);
  }
  if (data.startsWith('wh:')) return openWhisper(env, cb, data.slice(3));
  if (data.startsWith('gate:')) return passGate(env, cb, Number(data.slice(5)));

  const role = await roleOf(env, chatId, user.id);
  if (!isAdminRole(role)) {
    await answerCallback(env, cb.id, 'دي للأدمن بس يا صاحبي');
    return { ok: true };
  }

  const settings = await getSettings(env, chatId);
  if (data.startsWith('l:')) {
    const key = data.slice(2);
    settings.locks[key] = !settings.locks[key];
    await saveSettings(env, chatId, settings);
    await answerCallback(env, cb.id, settings.locks[key] ? `قفلت ${LOCK_LABELS[key]} 🔒` : `فتحت ${LOCK_LABELS[key]} 🔓`);
  } else if (data === 'p:next') {
    const i = PENALTIES.indexOf(settings.penalty);
    settings.penalty = PENALTIES[(i + 1) % PENALTIES.length];
    await saveSettings(env, chatId, settings);
    await answerCallback(env, cb.id, `العقوبة: ${PENALTY_LABELS[settings.penalty]}`);
  } else if (data.startsWith('pre:')) {
    const preset = PRESETS[data.slice(4)] || PRESETS.medium;
    settings.locks = { ...settings.locks, ...preset };
    await saveSettings(env, chatId, settings);
    await answerCallback(env, cb.id, 'ظبطت الحماية 🛡');
  } else if (data === 'w:toggle') {
    settings.welcome.enabled = !settings.welcome.enabled;
    await saveSettings(env, chatId, settings);
    await answerCallback(env, cb.id, settings.welcome.enabled ? 'الترحيب شغال، هرحب بالجداد بنفسي' : 'قفلت الترحيب');
  } else if (data === 'h:toggle') {
    settings.whisper.enabled = !settings.whisper.enabled;
    await saveSettings(env, chatId, settings);
    await answerCallback(env, cb.id, settings.whisper.enabled ? 'الهمسة شغالة، ابعتها وأنا هوصلها' : 'قفلت الهمسة');
  }
  if (dmChat) return dmPanel(env, chatId, user.id, messageId, Boolean(cb.message?.photo));
  if (messageId) await openPanel(env, chatId, messageId);
  return { ok: true };
}

// ---------------- commands ----------------

const LOCK_WORDS = {
  'قفل الروابط': ['links', true],
  'فتح الروابط': ['links', false],
  'قفل التوجيه': ['forwards', true],
  'فتح التوجيه': ['forwards', false],
  'قفل المعرفات': ['mentions', true],
  'قفل المنشن': ['mentions', true],
  'فتح المعرفات': ['mentions', false],
  'قفل الكلام': ['words', true],
  'قفل السب': ['words', true],
  'فتح الكلام': ['words', false],
  'فتح السب': ['words', false],
  'قفل التكرار': ['flood', true],
  'فتح التكرار': ['flood', false],
  'قفل الصور': ['media', true],
  'قفل الفديوهات': ['media', true],
  'فتح الصور': ['media', false],
  'قفل الملصقات': ['stickers', true],
  'فتح الملصقات': ['stickers', false],
  'قفل المتحركه': ['gifs', true],
  'فتح المتحركه': ['gifs', false],
};

// ---------------- القرآن والزخرفة ----------------

export async function openSurah(env, chatId, number) {
  const res = await sendSurah(env, chatId, number);
  if (!res.ok) return sendMessage(env, chatId, 'السورة دي مش موجودة.');
  if (res.mode === 'link') return sendMessage(env, chatId, res.message);
  return sendAudio(env, chatId, res.audio, res.title);
}

export async function sendAyahOfDay(env, chatId, date = new Date()) {
  const ref = todayRef(date);
  const text = await fetchAyah(ref);
  if (!text) return sendMessage(env, chatId, 'مش قادر أوصل لنص الآية دلوقتي، جرّب تاني بعد شوية.');
  return sendMessage(env, chatId, `📖 <b>آية اليوم</b>\n——————————\n${escapeHtml(text)}\n——————————\n<i>سورة ${escapeHtml(ref.name)} — آية ${ar(ref.ayah)}</i>`);
}

export async function searchQuran(env, chatId, keyword) {
  const word = String(keyword || '').trim();
  if (word.length < 2) return sendMessage(env, chatId, 'اكتب كلمة أطول من حرفين عشان أقدر أدوّر.');
  const rows = await searchAyahs(word, 5);
  if (rows === null) return sendMessage(env, chatId, 'البحث في القرآن محتاج نت ومش متاح دلوقتي. جرّب بعد شوية.');
  if (!rows.length) return sendMessage(env, chatId, `مفيش آية فيها «${escapeHtml(word)}».`);
  const body = rows
    .map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.text)}\n<i>${escapeHtml(r.surahName)} — آية ${ar(r.ayah)}</i>`)
    .join('\n\n');
  return sendMessage(env, chatId, `🔎 <b>«${escapeHtml(word)}» في القرآن</b>\n——————————\n${body}`);
}

export async function sendZakhrafa(env, chatId, text) {
  const value = String(text || '').trim();
  if (!isDecorable(value)) {
    return sendMessage(env, chatId, 'النص طويل أو فيه لينك أو منشن — الزخرفة للنص العادي بس (لحد ٦٠ حرف).');
  }
  const shapes = decorate(value);
  const body = shapes.map((s, i) => `${ar(i + 1)}. ${escapeHtml(s.value)}`).join('\n');
  return sendMessage(env, chatId, `✨ <b>زخرفة «${escapeHtml(value)}»</b>\n——————————\n${body}`);
}

export async function handleCommand(env, message, ctx) {
  const raw = normalise(messageText(message));
  const chatId = message.chat.id;
  const user = message.from || {};
  const settings = await getSettings(env, chatId);
  const role = await roleOf(env, chatId, user.id);
  const admin = isAdminRole(role) || user.id === Number(env.OWNER_ID || 0);

  // أوامر السلاش للقائمة: /settings /help /top
  const slash = (messageText(message).trim().split(/\s+/)[0] || '').toLowerCase();
  const aliases = { '/start': 'help', '/help': 'help', '/settings': 'settings', '/top': 'top', '/tag': 'tag' };
  const alias = aliases[slash];
  if (alias === 'help') {
    return sendMessage(env, chatId, HELP_TEXT);
  }
  if (alias === 'settings') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId);
  }
  if (alias === 'top') {
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, V.noPoints());
    const lines = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || 'عضو')} : ${ar(r.points)}`);
    return sendMessage(env, chatId, `<b>توب النقط</b>\n${lines.join('\n')}`);
  }
  if (alias === 'tag') {
    return tagAll(env, message, settings, admin);
  }

  // كل الأوامر عربي من غير سلاش. السلاش باقي كتوافق بس، مش الطريقة المعروضة.
  if (['ابدا', 'ابدأ', 'يلا نبدا', 'help', 'كل المميزات', 'المميزات', 'مساعده'].includes(raw)) {
    return sendMessage(env, chatId, HELP_TEXT);
  }
  if (['الالعاب', 'العاب', 'ألعاب', 'اللعبه', 'فتح الالعاب'].includes(raw)) {
    return sendMessage(
      env,
      chatId,
      '🎮 <b>الألعاب</b>\n' +
        'عشرة ألعاب، وكل واحدة بنقط. اختار من الأزرار أو اكتب اسمها.\n' +
        '——————————\n' +
        '🪢 المشنقة · ✊ حجر ورقة مقص · 🔢 خمّن الرقم\n' +
        '⚡ تحدي سريع · ❓ أسئلة ثقافية · 🎲 لودو\n' +
        '🁫 دومينو · 🕵️ مافيا · 🗝 كلمة السر · 🎯 اوصف وخمن',
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🪢 المشنقة', callback_data: 'g:hangman' }, { text: '✊ حجر ورقة مقص', callback_data: 'g:rps' }],
            [{ text: '🔢 خمّن الرقم', callback_data: 'g:num' }, { text: '⚡ تحدي سريع', callback_data: 'g:fast' }],
            [{ text: '❓ أسئلة ثقافية', callback_data: 'g:quiz' }, { text: '🎲 لودو', callback_data: 'g:ludo' }],
            [{ text: '🁫 دومينو', callback_data: 'g:domino' }, { text: '🕵️ مافيا', callback_data: 'g:mafia' }],
            [{ text: '🗝 كلمة السر', callback_data: 'g:password' }, { text: '🎯 اوصف وخمن', callback_data: 'g:describe' }],
          ],
        },
      },
    );
  }
  if (['المشنقه', 'مشنقه', 'hangman'].includes(raw)) return startHangman(env, message, settings);
  if (['حجر ورقه مقص', 'حجر ورقة مقص', 'rps'].includes(raw)) return startRps(env, message, settings);
  if (['خمن الرقم', 'خمن رقم', 'رقم'].includes(raw)) return startNumGuess(env, message, settings);
  if (['لودو', 'ludo'].includes(raw)) return startLudo(env, message, settings);
  if (['دومينو', 'domino'].includes(raw)) return startDomino(env, message, settings);
  if (['مافيا', 'mafia'].includes(raw)) return startMafia(env, message, settings);
  if (['كلمه السر', 'كلمة السر', 'password'].includes(raw)) return startPassword(env, message, settings);
  if (['اوصف وخمن', 'اوصف'].includes(raw)) return startDescribe(env, message, settings);

  // القرآن: ملف صوتي للسورة + آية اليوم + بحث بالكلمة
  if (['قران', 'القران', 'سور', 'القران الكريم'].includes(raw)) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return sendMessage(env, chatId, menuText(0), { reply_markup: surahKeyboard(0) });
  }
  if (['ايه اليوم', 'ايه النهارده', 'اية اليوم'].includes(raw)) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return sendAyahOfDay(env, chatId);
  }
  const searchMatch = messageText(message).trim().match(/^(?:ابحث|بحث)\s+(?:في\s+)?(?:ال)?قرآن\s+(.+)$/);
  if (searchMatch) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return searchQuran(env, chatId, searchMatch[1].trim());
  }

  // الزخرفة
  const zakhrafaMatch = messageText(message).trim().match(/^زخرف(?:ه|ة)\s+([\s\S]+)$/);
  if (zakhrafaMatch) {
    if (!settings.zakhrafa?.enabled) return sendMessage(env, chatId, 'الزخرفة مقفولة هنا. الأدمن يفتحها من «الاعدادات» ← «المميزات».');
    return sendZakhrafa(env, chatId, zakhrafaMatch[1]);
  }
  if (['زخرفه', 'زخرفة', 'زخارف'].includes(raw)) return sendMessage(env, chatId, ZAKHRAFA_HELP);
  if (['تخمين', 'خمن'].includes(raw)) return startGuess(env, message, settings);
  if (['سؤال', 'سؤال وجواب', 'كويز', 'اسئله', 'أسئلة'].includes(raw)) return startQuiz(env, message, settings);
  if (['اسرع', 'اسرع واحد'].includes(raw)) return startFast(env, message, settings);
  if (['صارحني', 'صارحنى'].includes(raw)) return startConfess(env, message, settings);

  // قفل/فتح بالأمر
  for (const [phrase, [key, value]] of Object.entries(LOCK_WORDS)) {
    if (raw === normalise(phrase) || raw.startsWith(normalise(phrase) + ' ')) {
      if (!admin) return sendMessage(env, chatId, V.notAdmin());
      settings.locks[key] = value;
      if (raw.includes('بالكتم')) settings.penalty = 'mute';
      if (raw.includes('بالطرد')) settings.penalty = 'kick';
      await saveSettings(env, chatId, settings);
      return sendMessage(env, chatId, V.lockChanged(LOCK_LABELS[key], value));
    }
  }

  if (raw === 'قفل الكل' || raw === 'فتح الكل') {
    if (!admin) return sendMessage(env, chatId, V.notOwner());
    const value = raw === 'قفل الكل';
    for (const key of Object.keys(LOCK_LABELS)) settings.locks[key] = value;
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, V.allLocks(value));
  }

  if (['الاعدادات', 'اعدادات', 'cyborg', 'سايبورج', 'حامي'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId);
  }

  if (raw === 'حمايه جاهزه') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId);
  }

  if (raw.startsWith('عدد الانذارات')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const n = Number((raw.match(/\d+/) || [])[0]);
    if (!n || n < 2 || n > 10) return sendMessage(env, chatId, 'اكتب رقم من 2 لـ10، مثال: عدد الانذارات 5');
    settings.warn_limit = n;
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, V.warnLimit(n, PENALTY_LABELS[settings.warn_action] || settings.warn_action));
  }

  if (raw === 'انذار' && message.reply_to_message) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const target = message.reply_to_message.from;
    const before = await warningsFor(env, chatId, target.id);
    const after = before + 1;
    await run(
      env,
      `INSERT INTO members (chat_id, user_id, warnings) VALUES (?, ?, ?)
       ON CONFLICT(chat_id, user_id) DO UPDATE SET warnings = excluded.warnings`,
      [chatId, target.id, after],
    );
    if (after >= Number(settings.warn_limit || 3)) {
      if (settings.warn_action === 'ban') await banMember(env, chatId, target.id);
      else if (settings.warn_action === 'mute') await mute(env, chatId, target.id, 'restrict');
      else await kickMember(env, chatId, target.id);
      await run(env, 'UPDATE members SET warnings = 0 WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
      return sendMessage(env, chatId, V.warnLimitHit(displayName(target), after));
    }
    return sendMessage(env, chatId, V.warnGiven(displayName(target), after, settings.warn_limit));
  }

  if (['حظر', 'كتم', 'طرد', 'تقييد'].includes(raw) && message.reply_to_message) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const target = message.reply_to_message.from;
    if (raw === 'حظر') await banMember(env, chatId, target.id);
    if (raw === 'طرد') await kickMember(env, chatId, target.id);
    if (raw === 'كتم') await mute(env, chatId, target.id, 'delete');
    if (raw === 'تقييد') await mute(env, chatId, target.id, 'restrict');
    return sendMessage(env, chatId, V.punishmentDone(raw, displayName(target)));
  }

  if (raw === 'الغاء كتم' && message.reply_to_message) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    await unmute(env, chatId, message.reply_to_message.from.id);
    return sendMessage(env, chatId, 'فكيت الكتم، خليه يتكلم.');
  }

  if (raw === 'تاك للكل' || raw === 'تاج للكل' || raw === '@all' || raw === 'تاك') {
    return tagAll(env, message, settings, admin);
  }

  if (raw === 'همسه' || raw === 'اهمس') {
    return startWhisper(env, message, settings);
  }

  if (raw === 'نقاطي') {
    const row = await first(env, 'SELECT points, reputation FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    return sendMessage(env, chatId, `${displayName(user)}: ${ar(row?.points || 0)} نقطة ، سمعة ${ar(row?.reputation || 0)}`);
  }

  if (raw === 'توب') {
    if (!settings.points?.enabled) return { ok: true };
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, V.noPoints());
    const lines = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || 'عضو')} : ${ar(r.points)}`);
    return sendMessage(env, chatId, `<b>توب النقط</b>\n${lines.join('\n')}`);
  }

  if (raw === 'شكرا' || raw === 'تسلم' || raw === 'تسلم ايدك') {
    if (message.reply_to_message?.from && message.reply_to_message.from.id !== user.id) {
      await addPoints(env, chatId, message.reply_to_message.from.id, 1);
      await run(
        env,
        `INSERT INTO members (chat_id, user_id, reputation) VALUES (?, ?, 1)
         ON CONFLICT(chat_id, user_id) DO UPDATE SET reputation = reputation + 1`,
        [chatId, message.reply_to_message.from.id],
      );
      return sendMessage(env, chatId, V.thanks(displayName(message.reply_to_message.from)));
    }
    return { ok: true };
  }

  if (raw === 'ايدي' || raw === 'معلوماتي') {
    const row = await first(env, 'SELECT points, reputation, warnings FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    return sendMessage(
      env,
      chatId,
      `<b>${escapeHtml(displayName(user))}</b>\nمعرف: <code>${user.id}</code>\nنقط: ${ar(row?.points || 0)}\nسمعة: ${ar(row?.reputation || 0)}\nإنذارات: ${ar(row?.warnings || 0)}`,
    );
  }

  return null;
}

// ---------------- tag all ----------------

export async function tagAll(env, message, settings, admin) {
  const chatId = message.chat.id;
  if (!admin) return sendMessage(env, chatId, V.notAdmin());
  const members = await all(env, 'SELECT user_id, first_name FROM members WHERE chat_id = ? ORDER BY last_seen DESC LIMIT 2000', [chatId]);
  if (!members.length) return sendMessage(env, chatId, V.tagNoMembers());
  const chunks = [];
  for (let i = 0; i < members.length; i += 8) chunks.push(members.slice(i, i + 8));
  const text = (messageText(message).split(/\s+/).slice(2).join(' ') || 'تاك للكل').trim();
  let queued = 0;
  for (const chunk of chunks.slice(0, 250)) {
    await run(env, 'INSERT INTO tag_queue (chat_id, text, created_at) VALUES (?, ?, ?)', [
      chatId,
      `${escapeHtml(text)}\n${chunk.map((m) => `<a href="tg://user?id=${m.user_id}">${escapeHtml(m.first_name || 'عضو')}</a>`).join(' ')}`,
      new Date().toISOString(),
    ]);
    queued += 1;
  }
  return sendMessage(
    env,
    chatId,
    V.tagQueued(queued, members.length),
  );
}

export async function drainTagQueue(env) {
  const rows = await all(env, 'SELECT id, chat_id, text FROM tag_queue ORDER BY id LIMIT 20', []);
  for (const row of rows) {
    await sendMessage(env, row.chat_id, row.text, { disable_web_page_preview: true });
    await run(env, 'DELETE FROM tag_queue WHERE id = ?', [row.id]);
  }
  return rows.length;
}

// ---------------- whispers ----------------

export async function startWhisper(env, message, settings) {
  const chatId = message.chat.id;
  if (!settings.whisper?.enabled) return sendMessage(env, chatId, G.whisperOff());
  const target = message.reply_to_message?.from;
  if (!target) return sendMessage(env, chatId, G.whisperNoReply());
  if (target.id === message.from.id) return sendMessage(env, chatId, G.whisperSelf());
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await run(env, 'INSERT INTO whispers (id, chat_id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    chatId,
    message.from.id,
    target.id,
    messageText(message).replace(/^همسه|^اهمس/, '').trim() || '—',
    new Date().toISOString(),
  ]);
  return sendMessage(
    env,
    chatId,
    G.whisperCard(escapeHtml(displayName(target))),
    { reply_markup: { inline_keyboard: [[{ text: 'افتح الهمسة', callback_data: `wh:${id}` }]] } },
  );
}

export async function openWhisper(env, cb, id) {
  const row = await first(env, 'SELECT * FROM whispers WHERE id = ?', [id]);
  if (!row) {
    await answerCallback(env, cb.id, G.whisperMissing());
    return { ok: true };
  }
  if (cb.from.id !== row.to_id) {
    await answerCallback(env, cb.id, G.whisperNotYours());
    return { ok: true };
  }
  const sent = await sendMessage(env, row.to_id, `🤫 <b>همسة</b>\n${escapeHtml(row.body)}`);
  if (!sent.ok) {
    await answerCallback(env, cb.id, G.whisperDmFirst(), { show_alert: true });
    return { ok: true };
  }
  await run(env, 'UPDATE whispers SET opened_at = ? WHERE id = ?', [new Date().toISOString(), id]);
  await answerCallback(env, cb.id, G.whisperDelivered());
  return { ok: true };
}

// ---------------- welcome, gate, join requests ----------------

export function welcomeText(settings, chat, user) {
  const template = settings.welcome?.text || 'نوّرت يا {NAME} 🌿 {GROUP} بقى أحلى.';
  return escapeHtml(
    template
      .replace(/\{NAME\}/g, displayName(user))
      .replace(/\{GROUP\}/g, chat.title || 'الجروب'),
  );
}

const joinBurst = new Map();

function isRaid(chatId) {
  const now = Date.now();
  const list = (joinBurst.get(chatId) || []).filter((t) => now - t < 60 * 1000);
  list.push(now);
  joinBurst.set(chatId, list);
  return list.length >= 5;
}

function looksFake(user, admins) {
  const name = normalise(user.first_name || '');
  if (!name) return false;
  if (/(ادمن|admin|مشرف|owner|مالك|support|دعم)/.test(name)) return true;
  return admins.some((a) => a && normalise(a) === name);
}

export async function onNewMembers(env, message, settings) {
  const chat = message.chat;
  for (const user of message.new_chat_members || []) {
    if (user.is_bot) continue;
    await touchMember(env, chat.id, user);
    if (settings.locks?.raid && isRaid(chat.id)) {
      await restrictMember(env, chat.id, user.id, { can_send_messages: false });
      await sendMessage(env, chat.id, `🚨 ${escapeHtml(displayName(user))}، في هجوم انضمام، فكتمتك لحد ما الهدوء يرجع.`);
      continue;
    }
    if (settings.locks?.fake) {
      let admins = [];
      try {
        admins = JSON.parse((await env.SETTINGS.get(`admins:${chat.id}`)) || '[]');
      } catch {
        admins = [];
      }
      if (looksFake(user, admins)) {
        await restrictMember(env, chat.id, user.id, { can_send_messages: false });
        await sendMessage(env, chat.id, `🎭 ${escapeHtml(displayName(user))}، الاسم ده مش ليك. كتمتك لحد ما تغيّره.`);
        continue;
      }
    }
    if (settings.gate?.enabled) {
      await restrictMember(env, chat.id, user.id, { can_send_messages: false });
      await sendMessage(
        env,
        chat.id,
        `أهلاً ${escapeHtml(displayName(user))} 👋 قبل ما تكتب، اضغط الزرار تحت وأنا أفتحلك الباب.`,
        { reply_markup: { inline_keyboard: [[{ text: 'أنا هنا 👍', callback_data: `gate:${user.id}` }]] } },
      );
    } else if (settings.welcome?.enabled) {
      await sendMessage(env, chat.id, welcomeText(settings, chat, user));
    }
  }
  return { ok: true };
}

export async function passGate(env, cb, userId) {
  if (cb.from.id !== userId) {
    await answerCallback(env, cb.id, 'الزرار ده مش ليك يا صاحبي');
    return { ok: true };
  }
  await restrictMember(env, cb.message.chat.id, userId, FREE_PERMISSIONS);
  await answerCallback(env, cb.id, 'أهلاً بيك 🌿');
  await sendMessage(env, cb.message.chat.id, `${escapeHtml(displayName(cb.from))} دخل الجروب 🎉 خدوا بالكم منه.`);
  return { ok: true };
}

export async function onJoinRequest(env, update, settings) {
  const req = update.chat_join_request;
  const chatId = req.chat.id;
  await touchMember(env, chatId, req.from);
  if (settings.gate?.enabled) {
    const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/approveChatJoinRequest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, user_id: req.from.id }),
    }).catch(() => null);
    return { ok: Boolean(res?.ok) };
  }
  return { ok: true };
}


// ---------------- الخاص: القايمة والكروت ----------------

export const MENU = {
  home: '🏠 ابدأ',
  groups: '⚙️ جروباتي',
  add: '➕ ضيفني لجروبك واكسب نقط',
  games: '🎮 الالعاب',
  whisper: '🤫 ابعت همسه',
  confess: '💌 صارحني',
  protect: '🛡 الحماية',
  points: '🏆 النقط',
  all: '✨ كل المميزات »',
  panel: '🛡 لوحة التحكم',
};

export function privateKeyboard() {
  return {
    // القايمة نفسها بقت رسالة جوه الشات (كارت بأزرار inline)،
    // والكيبورد تحت اتقلّل لتلات زراير بس.
    keyboard: [
      [{ text: MENU.home }],
      [{ text: MENU.groups }, { text: MENU.panel }],
      [{ text: MENU.all }],
    ],
    resize_keyboard: true,
    is_persistent: true,
    input_field_placeholder: 'اكتب أو اختار من الأزرار',
  };
}

export const PRIVATE_INTRO = CARD.main().caption;

/** كل زرار في القايمة -> مفتاح. المطابقة بالحروف بس، فالإيموجي مش بتفرق. */
export function menuRoutes() {
  const map = new Map();
  const add = (label, route) => map.set(menuKey(label), route);
  add(MENU.home, 'home');
  add('ابدا', 'home');
  add('الرئيسيه', 'home');
  add('القائمه', 'home');
  add(MENU.groups, 'groups');
  add('جروباتي', 'groups');
  add(MENU.panel, 'panel');
  add('لوحة التحكم', 'panel');
  add('لوحه التحكم', 'panel');
  add('الادارة', 'panel');
  add('الاعدادات', 'groups');
  add('اعدادات', 'groups');
  add(MENU.add, 'add');
  add('ضيفني', 'add');
  add('ضيفني لجروبك', 'add');
  add(MENU.games, 'games');
  add('الالعاب', 'games');
  add('العاب', 'games');
  add(MENU.whisper, 'whisper');
  add('همسه', 'whisper');
  add('ابعت همسه', 'whisper');
  add(MENU.confess, 'confess');
  add('صارحني', 'confess');
  add(MENU.protect, 'protect');
  add('الحمايه', 'protect');
  add('حمايه جاهزه', 'protect');
  add(MENU.points, 'points');
  add('نقاطي', 'points');
  add(MENU.all, 'all');
  add('كل المميزات', 'all');
  add('المميزات', 'all');
  add('مساعده', 'all');
  add('help', 'all');
  add('ازاي اشغله', 'how');
  add('ازاي اشغله؟', 'how');
  add('عن البوت', 'about');
  return map;
}

const START_WORDS = new Set(['start', 'ابدا', 'القائمه', 'القايمه', 'منيو', 'menu', 'هاي', 'هلا']);

/** جروبات العضو اللي البوت فيها وهو مشرف عليها. */
export async function groupsFor(env, userId) {
  const rows = await all(env, 'SELECT chat_id, title FROM groups WHERE active = 1 ORDER BY created_at DESC LIMIT 20', []);
  const mine = [];
  for (const row of rows) {
    const role = await roleOf(env, row.chat_id, userId);
    if (isAdminRole(role)) mine.push(row);
  }
  return mine;
}

export async function sendMainCard(env, userId) {
  await sendCard(env, userId, CARD.main());
  return sendMessage(env, userId, PRIVATE_QUICK.caption, { reply_markup: privateKeyboard() });
}

export async function sendGroupsCard(env, userId, title = 'جروباتي') {
  const groups = await groupsFor(env, userId);
  const note = groups.length
    ? '👇 اختار الجروب اللي عايز تظبطه'
    : 'ضيفني لجروبك وارفعني مشرف، وبعدها هتلاقي جروباتك هنا. أنا مستني.';
  return sendCard(env, userId, groupsCard(groups, { title, note }));
}

async function openCardCallback(env, cb, kind) {
  const chatId = cb.message?.chat?.id;
  const messageId = cb.message?.message_id;
  const isPhoto = Boolean(cb.message?.photo);
  const user = cb.from;
  if (kind === 'points:me') {
    const row = await first(
      env,
      'SELECT COALESCE(SUM(points),0) AS points, COALESCE(SUM(reputation),0) AS rep, COUNT(*) AS n FROM members WHERE user_id = ?',
      [user.id],
    );
    await answerCallback(env, cb.id, '');
    return sendMessage(
      env,
      user.id,
      '🏆 <b>نقاطك</b>\n' +
        `النقط: <b>${ar(row?.points || 0)}</b>\n` +
        `السمعة: <b>${ar(row?.rep || 0)}</b>\n` +
        `في ${ar(row?.n || 0)} جروب.`,
    );
  }
  let card;
  if (kind === 'groups' || kind === 'settings') {
    const groups = await groupsFor(env, user.id);
    const note = groups.length
      ? '👇 اختار الجروب اللي عايز تظبطه'
      : 'ضيفني لجروبك وارفعني مشرف، وبعدها هتلاقي جروباتك هنا. أنا مستني.';
    card = groupsCard(groups, { title: kind === 'settings' ? 'الاعدادات' : 'جروباتي', note });
  } else if (kind === 'add') {
    card = CARD.add();
  } else {
    card = (CARD[kind] || CARD.main)();
  }
  await answerCallback(env, cb.id, '');
  return editCard(env, chatId, messageId, card, isPhoto);
}

export async function dmPanel(env, chatId, userId, messageId = null, isPhoto = false) {
  return openGroupPanel(env, userId, chatId, 'home', messageId, isPhoto);
}

export async function handlePrivate(env, message) {
  const user = message.from;
  const userId = user.id;
  const key = menuKey(messageText(message));

  if (!key || START_WORDS.has(key)) return sendMainCard(env, userId);

  const route = menuRoutes().get(key);
  if (!route) {
    return sendMessage(env, userId, PRIVATE_QUICK.caption, { reply_markup: privateKeyboard() });
  }
  if (route === 'home') return sendMainCard(env, userId);
  if (route === 'groups') return sendGroupsCard(env, userId, 'جروباتي');
  if (route === 'panel') return openDashboard(env, userId);
  if (route === 'add') return sendCard(env, userId, CARD.add());
  const card = CARD[route];
  if (card) return sendCard(env, userId, card());
  return sendMessage(env, userId, PRIVATE_QUICK.caption, { reply_markup: privateKeyboard() });
}
