// Everything the bot does in a group: commands, welcome, join requests, tags, whispers, points.
import {
  approveJoinRequest,
  call,
  sendAudio,
  sendMessage,
  editMessage,
  answerCallback,
  deleteMessage,
  getChatMember,
  getMe,
  restrictMember,
  banMember,
  promoteMember,
  demoteMember,
  pinMessage,
  unpinMessage,
  userPhotoFileId,
  unbanMember,
  kickMember,
  FREE_PERMISSIONS,
  sendPhoto,
  sendPoll,
  setChatPermissions,
  chatPermissions,
  restoreChatPermissions,
} from './tg.js';
import { displayName, escapeHtml, mention, menuKey, messageText, normalise } from './text.js';
import {
  addPoints,
  all,
  first,
  getSettings,
  markSeen,
  run,
  saveSettings,
  seenRecently,
  touchMember,
  rememberUser,
  findUserByName,
  topMembers,
  topMembersAll,
  warningsFor,
} from './store.js';
import { mute, unmute } from './protect.js';
import { matchAdminCommand, ambiguousAdminWord, isWakeOnly, strictAdminCommand, stripWake, adminVerbOf, closestCommandWord, USAGE } from './admin-words.js';
import { handleAiDm } from './ai.js';
import { startConfess } from './games.js';
import { findMedia, duration } from './media.js';
import { APP_URL, bannerBytes } from './cards.js';
import {
  handleArenaCallback,
  handleArenaMessage,
  startChain,
  startDescribe,
  startTrueFalse,
  startProverb,
  startFlag,
  startCapital,
  startDomino,
  startFast,
  startHangman,
  startLudo,
  startMafia,
  startNumGuess,
  startPassword,
  startQuiz,
  startRps,
  startXo,
  startAhkam,
} from './arena.js';
import { isOwner, canReadWhispers, primaryOwnerId } from './owner.js';
import { aiGroupsOn } from './ai-switch.js';
import { handleExtrasCommand, likeCount, recordReason } from './winda.js';
import { handleChallengeCommand } from './challenge.js';
import { handleCupCommand } from './cup.js';
import { handleKingsCommand } from './kings.js';
import { handleTitlesCommand } from './titles.js';
import { handleStarsCommand } from './stars.js';
import { handleBankCommand } from './economy.js';
import { handleMemberStats } from './memberstats.js';
import { handleFastGames } from './fastgames.js';
import { handleBoardGames } from './board.js';
import { handleDeen, handleDeenCommand } from './deen.js';
import { handleRiddle, handleRiddleCommand } from './riddle.js';
import { handleCeleb, handleCelebCommand } from './celeb.js';
import { handleRulesCommand } from './rules.js';
import { handleOrdersCommand } from './orders.js';
import { CONFIRM_FROM, MAX_PURGE, purgeAll, purgeMessages } from './purge.js';
import { newJob, resolveVideo, serviceDownload, writeRequest } from './audio.js';
import { startKhyarak, khyarakCallback, khyarakNext } from './khyarak.js';
import { startKat, katCallback, katNext, katPrivate } from './kat.js';
import { CARD, PRIVATE_QUICK, addButton, backButton, editCard, groupsCard, sendCard } from './cards.js';
import { startDots } from './dots.js';
import { handleInfoQuiz, infoQuizCallback } from './infoquiz.js';
import { handleWordle, handleWordleCommand, wordleCallback } from './wordle.js';
import { handleMillionCommand, millionCallback } from './million.js';
import { handleStudy, studyCallback } from './study.js';
import { groupsTop, handleKhatma, khatmaCallback } from './khatma.js';
import { handleTasbeeh, tasbeehCallback } from './tasbeeh.js';
import { handleRadio } from './radio.js';
import { card as themed, btn, backRow, pairs } from './theme.js';
import {
  LOCK_LABELS,
  PENALTIES,
  PENALTY_LABELS,
  PRESETS,
  openDashboard,
  openGroupPanel,
} from './panel.js';
import { G, V, ar, AUDIO_LINES, greeting, pick, PURGE_LINES, RANK_LINES } from './voice.js';
import {
  PAGE_COUNT,
  menuText,
  pageCaption,
  pageForSurah,
  pageImageUrls,
  pageKeyboard,
  pageText,
  sendSurah,
  surahNumberOnPage,
  surahText,
  surahKeyboard,
  todayRef,
  fetchAyah,
  searchAyahs,
} from './quran.js';
import { buildAyahCard } from './ayahcard.js';
import { addReminder, buyItem, groupStats, topMembersWeek, parseMuteDuration, parseReminder, quoteCard, rankLine, rankOf, shopCard, statsCard, temporaryMute, weeklyReport, zikrOf } from './extra.js';
import { answerQuestion, postQuestion, toggleAutoQuiz } from './autoquiz.js';
import { answerEmoji, postEmojiGame } from './emoji-game.js';
import { speakableText } from './speech-text.js';
import { setSalahReminder, toggleSalahReminder } from './salah-reminder.js';
import { parsePoll } from './poll.js';
import { confessReplyStart } from './games.js';
import { calcReply } from './calc.js';
import { summarizeReply } from './summarize.js';
import { addGateChannel, clearGate, getGate, removeGateChannel } from './subgate.js';
import { BANK } from './bank.js';
import { ZAKHRAFA_HELP, decorate, isDecorable, sendZakhrafa } from './zakhrafa.js';

export { LOCK_LABELS };
export const HELP_TEXT = themed({
  title: 'كل المميزات',
  status: 'اللي بيعمله Cyborg',
  body: [
    '🛡 حماية · 🎮 10 ألعاب · 🏆 نقط وتوب',
    '🤫 همسة · 💌 صارحني · 📖 قرآن · ✨ زخرفة',
    '✏️ منعه · 🧾 برنت · 📣 قفل القنوات · 🚫 مانع الاباحي',
    '📝 اضف ردي · ⭐ ردود مميزة · 🔗 رد انلاين · ⌨️ كيبورد',
    '🧑 جنسي · 🔥 متفاعلين · ❤️ لايك ايدي · 🏅 كليشه',
  ],
  foot: 'في الجروب اكتب: نقاطي · التوب · الالعاب · سؤال · همسه · الاعدادات · المميزات',
});


export async function roleOf(env, chatId, userId) {
  if (!userId) return 'member';
  // 2026-12-28 · صاحب البوت أدمن دايمًا، من غير سؤال لتليجرام.
  if (isOwner(env, userId)) return 'creator';
  const kv = env.SETTINGS;
  const key = `role:${chatId}:${userId}`;
  if (kv?.get) {
    try {
      const raw = await kv.get(key);
      if (raw) {
        const hit = JSON.parse(raw);
        const ttl = hit.role === 'creator' || hit.role === 'admin' ? 5 * 60 * 1000 : 60 * 1000;
        if (hit && typeof hit.at === 'number' && Date.now() - hit.at < ttl) return hit.role;
      }
    } catch {
      /* كاش بايظ = نسأل تليجرام */
    }
  }
  // 2027-01-02 · فشل نداء واحد مايخليش المشرف يبان عضو: بنعيد المحاولة مرة، ولو
  // فشلت برضه بنرجع 'unknown' — واللي بيستخدمها بيقول للمستخدم إنه مش عارف،
  // مش يسكت. السكوت على فحص فاشل أسوأ نتيجة.
  let res = await getChatMember(env, chatId, userId).catch(() => null);
  if (!res || !res.ok) res = await getChatMember(env, chatId, userId).catch(() => null);
  if (!res || !res.ok) return 'unknown';
  const status = res?.result?.status;
  const role = status === 'creator' ? 'creator' : status === 'administrator' ? 'admin' : status === 'member' ? 'member' : 'other';
  if (kv?.put) await kv.put(key, JSON.stringify({ role, at: Date.now() })).catch(() => {});
  return role;
}

/**
 * 2026-12-31 · قرار main: صلاحية العضو تتقرأ من تيليجرام وقت التنفيذ نفسه، مش من كاش
 * ولا من جدول عندنا. مستخدمة في القفل والكتم والطرد والحظر — أي قرار بيمسّ حد.
 */
export async function liveRole(env, chatId, userId) {
  if (!userId) return 'member';
  if (isOwner(env, userId)) return 'creator';
  const res = await getChatMember(env, chatId, userId).catch(() => null);
  const status = res?.result?.status;
  if (!res || !res.ok) return 'unknown';
  if (status === 'creator') return 'creator';
  if (status === 'administrator') return 'admin';
  if (status === 'member') return 'member';
  return 'other';
}

export function isAdminRole(role) {
  return role === 'creator' || role === 'admin';
}

// «مسح <رقم>» — مسح جماعي للأدمن من سجل البوت. المسح مش رجوع فيه، فالكبير بيتأكد الأول.
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toLatinDigits = (t) => String(t || '').replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

export async function runPurge(env, chatId, n, user) {
  const res = await purgeMessages(env, chatId, n);
  const who = escapeHtml(displayName(user));
  // المعلومة الأول وبعدين الهزار — اللي بيمسح عايز يعرف العدد قبل أي حاجة.
  if (!res.found) return sendMessage(env, chatId, pick(PURGE_LINES.none)());
  // 2026-12-29 · محمد: التأكيد قصير وجاف — «اتمسح كذا» وبس، مفيش هزار ولا كلام زيادة.
  if (res.deleted && !res.failed) {
    const extra = [];
    if (res.found < n) extra.push(`(السجل فيه ${ar(res.found)} رسالة في آخر ٤٨ ساعة)`);
    if (res.older) extra.push(`فيه ${ar(res.older)} رسالة أقدم من ٤٨ ساعة تيليجرام مش بيسمح بمسحها.`);
    return sendMessage(env, chatId, [`✅ اتمسح ${ar(res.deleted)} رسالة.`, ...extra].join('\n'));
  }
  if (res.failed) {
    return sendMessage(env, chatId, `${pick(PURGE_LINES.fail)(who)}\nاتمسح ${ar(res.deleted)} وفشل ${ar(res.failed)}.`);
  }
  return sendMessage(env, chatId, pick(PURGE_LINES.none)());
}

/** مسح شامل: كل رسالة في الجروب من أي حد + رسايل البوت. الرد سطر واحد جاف. */
async function wipeChat(env, chatId) {
  const res = await purgeAll(env, chatId);
  if (!res.found) return sendMessage(env, chatId, 'مفيش رسايل في السجل أمسحها.');
  const lines = [`✅ اتمسح ${ar(res.deleted)} رسالة.`];
  if (res.failed) lines.push(`فشل ${ar(res.failed)} — تيليجرام رفضها.`);
  if (res.older) lines.push(`فيه ${ar(res.older)} رسالة أقدم من ٤٨ ساعة تيليجرام مش بيسمح بمسحها.`);
  return sendMessage(env, chatId, lines.join('\n'));
}

async function canPurge(env, chatId, userId) {
  if (isOwner(env, userId)) return true;
  return isAdminRole(await roleOf(env, chatId, userId));
}

// «رتبتي» — رتبة العضو في الجروب نفسه، مش رتبة البوت.
// قراءة بس: مفيش ترقية ولا تعديل، وبنسأل تيليجرام كل مرة عشان الرتبة تتغير.
export async function sendMyRank(env, chatId, user) {
  if (!user?.id) {
    return sendMessage(env, chatId, 'مش عارف أقرا مين إنت — ابعت «رتبتي» تاني من حسابك.');
  }
  const who = escapeHtml(displayName(user));
  if (isOwner(env, user.id)) return sendMessage(env, chatId, pick(RANK_LINES.owner)(who));
  const res = await getChatMember(env, chatId, user.id);
  if (!res?.ok) return sendMessage(env, chatId, pick(RANK_LINES.unknown)(who));
  const status = res.result?.status;
  if (status === 'creator') return sendMessage(env, chatId, pick(RANK_LINES.creator)(who));
  if (status === 'administrator') return sendMessage(env, chatId, pick(RANK_LINES.admin)(who));
  if (status === 'member' || status === 'restricted') return sendMessage(env, chatId, pick(RANK_LINES.member)(who));
  if (status === 'left' || status === 'kicked') return sendMessage(env, chatId, pick(RANK_LINES.left)(who));
  return sendMessage(env, chatId, pick(RANK_LINES.unknown)(who));
}

// ---------------- panel ----------------

const WHISPER_TTL_MS = 24 * 60 * 60 * 1000; // الهمسة بتقعد يوم واحد
const SALAM_REPLY = 'وعليكم السلام ورحمة الله وبركاته 🌿';
// 2026-12-29 · محمد: الصلاة على النبي ﷺ نص ثابت (مش ذكاء صناعي) — بيرد على الصيغ المعروفة.
const SALAT_REPLY = 'ﷺ اللهم صلِّ وسلِّم على نبينا محمد 🌿';
const SALAT_RE = /(?:صل[ىي]?\s*الله|اللهم\s*صل[ىي]?|صل[ىي]?\s*علي\s*النبي|صلوا\s*علي\s*النبي|صلا[ةه]\s*علي\s*النبي|صل[ىي]?\s*علي\s*محمد)/;
const SALAM_RE = /^(?:ال)?سلام\s*عليكم(?:\s*ورحمه\s*الله(?:\s*وبركاته)?)?$/;

const BOT_NOT_ADMIN = 'مش قادر أنفّذ — لازم أكون مشرف في الجروب بصلاحية «تقييد الأعضاء». ارفعني مشرف وجرّب تاني.';

/** البوت لازم يكون أدمن بصلاحية تقييد الأعضاء — مش بنحاول ونسيب تيليجرام يرفض. */
let cachedBotId = null;
async function botCanRestrict(env, chatId, needPromote = false) {
  const kv = env.SETTINGS;
  const ckey = `botperm:${chatId}:${needPromote ? 1 : 0}`;
  if (kv?.get) {
    try {
      const raw = await kv.get(ckey);
      if (raw) {
        const hit = JSON.parse(raw);
        const ttl = hit.ok ? 5 * 60 * 1000 : 60 * 1000; // لو مش أدمن: دقيقة، عشان الرفع يبان بسرعة
        if (hit && typeof hit.at === 'number' && Date.now() - hit.at < ttl) return Boolean(hit.ok);
      }
    } catch {
      /* كاش بايظ = نسأل تليجرام */
    }
  }
  const verdict = await botCanRestrictRaw(env, chatId, needPromote);
  if (kv?.put) await kv.put(ckey, JSON.stringify({ ok: verdict, at: Date.now() })).catch(() => {});
  return verdict;
}

async function botCanRestrictRaw(env, chatId, needPromote = false) {
  if (!cachedBotId) {
    const me = await getMe(env).catch(() => null);
    cachedBotId = me?.result?.id || null;
  }
  if (!cachedBotId) return true; // مش عارفين آيدي البوت — تيليجرام هو اللي هيحكم
  const res = await getChatMember(env, chatId, cachedBotId).catch(() => null);
  const m = res?.result;
  if (!m) return true;
  if (m.status === 'creator') return true;
  if (m.status !== 'administrator') return false;
  if (m.can_restrict_members === false) return false;
  if (needPromote && m.can_promote_members === false) return false;
  return true;
}


/** إشعار الأدمن: خاص الأول، ولو البوت مش قادر يبعت خاص (العضو مفتحش محادثة معاه)
 * بيروح للجروب كرد على الأمر. ٢٠٢٦-١٢-٢٨ · «رفع مشرف @Yousefazb» ضاع لأن الخاص فشل. */
/** لينك دعوة للجروب — عشان الأدمن يبعته للعضو اللي مش موجود. */
async function inviteLinkFor(env, chatId) {
  const made = await call(env, 'createChatInviteLink', { chat_id: chatId, member_limit: 1 }).catch(() => null);
  if (made?.ok && made.result?.invite_link) return made.result.invite_link;
  const exp = await call(env, 'exportChatInviteLink', { chat_id: chatId }).catch(() => null);
  return exp?.ok ? exp.result : null;
}

async function chatTitleOf(env, chatId) {
  const row = await first(env, 'SELECT title FROM groups WHERE chat_id = ?', [chatId]).catch(() => null);
  return row?.title || '';
}

async function notifyAdmin(env, message, text) {
  const uid = message?.from?.id;
  if (uid) {
    const dm = await sendMessage(env, uid, text).catch(() => null);
    if (dm?.ok) return dm;
  }
  return sendMessage(
    env,
    message.chat.id,
    text,
    message.message_id ? { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } } : {},
  );
}

/** بيدوّر على العضو المقصود: الرد، أو المنشن، أو اليوزرنيم في النص. */
async function adminTarget(env, message) {
  if (message.reply_to_message?.from) return message.reply_to_message.from;
  const mention = (message.entities || []).find((e) => e.type === 'text_mention' && e.user);
  if (mention?.user) return mention.user;

  const text = messageText(message) || '';

  // @يوزر مكتوب في الأمر — بنجيب الآيدي من الأعضاء اللي البوت شافهم
  const tag = (text.match(/@([A-Za-z0-9_]{4,32})/) || [])[1];
  if (tag) {
    const handle = tag.toLowerCase();
    // ١) السجل الدائم: أي عضو البوت عرف عنه حاجة (اتكلم · اتكتم · أدمن · اتحظر).
    const known = await findUserByName(env, handle);
    if (known?.id) return known;
    const row = await first(
      env,
      'SELECT user_id, first_name, username FROM members WHERE chat_id = ? AND lower(username) = ?',
      [message.chat.id, handle],
    ).catch(() => null);
    if (row?.user_id) return { id: row.user_id, first_name: row.first_name || null, username: row.username || null };
    // 2026-12-27 · تليجرام مش بيسمح بالبحث باليوزر، فبندور في كل الأعضاء اللي
    // البوت شافهم في أي جروب تاني — نفس البوت، نفس البيانات.
    const anywhere = await first(
      env,
      'SELECT user_id, first_name, username FROM members WHERE lower(username) = ? ORDER BY last_seen DESC LIMIT 1',
      [handle],
    ).catch(() => null);
    if (anywhere?.user_id) return { id: anywhere.user_id, first_name: anywhere.first_name || null, username: anywhere.username || null };
    // 2026-12-28 · طلب محمد: اليوزرنيم اللي مش في الكاش البوت يسأل تيليجرام عليه،
    // ولو تيليجرام معرفهوش يسكت خالص.
    // ١) المشرفين: تيليجرام بيرجّع اليوزرنيم والآيدي في كل نداء.
    const admins = await call(env, 'getChatAdministrators', { chat_id: message.chat.id }).catch(() => null);
    const adminList = Array.isArray(admins?.result) ? admins.result : [];
    const adminHit = adminList.find(
      (a) => String(a.user?.username || '').toLowerCase() === handle,
    );
    if (adminHit?.user?.id) {
      return { id: adminHit.user.id, first_name: adminHit.user.first_name || null, username: adminHit.user.username || null };
    }
    // ٢) getChat باليوزرنيم: بيرجّع آيدي العضو لو تيليجرام عارفه. آيدي الجروبات
    // سالب أو نص، فبنقبل رقم موجب بس — عشان ما نكتمش جروب بالغلط.
    const found = await call(env, 'getChat', { chat_id: `@${tag}` }).catch(() => null);
    const person = found?.result?.user || found?.result || null;
    const pid = Number(person?.id);
    if (Number.isFinite(pid) && pid > 0 && String(person.id) === String(pid)) {
      return { id: pid, first_name: person.first_name || null, username: person.username || tag };
    }
    // مش موجود في أي مصدر — سكوت.
    return null;
  }

  // آيدي رقمي مكتوب في الأمر
  const num = (text.match(/(?:^|\s)(\d{5,15})(?:\s|$)/) || [])[1];
  if (num) {
    const id = Number(num);
    const member = await getChatMember(env, message.chat.id, id).catch(() => null);
    const u = member?.result?.user;
    return { id, first_name: u?.first_name || `العضو ${id}`, username: u?.username || null };
  }
  return null;
}

/** رد إداري فيه صورة العضو واسمه ويوزره وآيديه. */
async function sendTargetCard(env, chatId, user, headline, detail = '', extra = []) {
  const name = escapeHtml(displayName(user));
  const lines = [headline, '', `👤 <b>${name}</b>${user.username ? ` · @${escapeHtml(user.username)}` : ''}`];
  if (detail) lines.push(detail);
  const caption = lines.join('\n');
  const markup = {
    inline_keyboard: [
      [
        { text: '🔇 كتم', callback_data: `a:mute:${user.id}` },
        { text: '⚠️ تحذير', callback_data: `a:warn:${user.id}` },
        { text: '👢 طرد', callback_data: `a:kick:${user.id}` },
      ],
      ...extra,
    ],
  };
  const fileId = await userPhotoFileId(env, user.id).catch(() => null);
  if (fileId) {
    const res = await sendPhoto(env, chatId, fileId, caption, markup);
    if (res?.ok) return res;
  }
  return sendMessage(env, chatId, caption, { reply_markup: markup });
}

/** تحذير عضو: بيرجّع نص الرد، وبيطبّق العقوبة لو وصل للحد. */
export async function warnMember(env, chatId, target, settings) {
  const before = await warningsFor(env, chatId, target.id);
  const after = before + 1;
  const limit = Number(settings.warn_limit || 3);
  await run(
    env,
    `INSERT INTO members (chat_id, user_id, warnings) VALUES (?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET warnings = excluded.warnings`,
    [chatId, target.id, after],
  );
  if (after >= limit) {
    if (settings.warn_action === 'ban') await banMember(env, chatId, target.id);
    else if (settings.warn_action === 'mute') await mute(env, chatId, target.id, 'restrict');
    else await kickMember(env, chatId, target.id);
    await run(env, 'UPDATE members SET warnings = 0 WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
    return { text: V.warnLimitHit(displayName(target), after), hit: true, warnings: 0 };
  }
  return { text: V.warnGiven(displayName(target), after, limit), hit: false, warnings: after };
}

/** صلاحيات المشرف اللي البوت بيدّيها — مش صلاحيات كاملة. */
const PROMOTE_RIGHTS = {
  // 2026-12-29 · محمد: ٤ صلاحيات بس — حذف رسائل · تقييد أعضاء · تثبيت · دعوة.
  // مش إضافة مشرفين ولا تغيير إعدادات الجروب، عشان أي غلطة ما تخربش الجروب.
  can_delete_messages: true,
  can_restrict_members: true,
  can_invite_users: true,
  can_pin_messages: true,
  can_manage_video_chats: false,
  can_change_info: false,
  can_promote_members: false,
  can_manage_chat: false,
};

/** يترجم خطأ تيليجرام لكلام يفهمه الأدمن. */
/** نص رسالة الفشل — مُصدَّر عشان التشخيص يقدر يقراه من غير ما يبعت رسالة. */
export function adminFailText(action, name, error, chatTitle = '') {
  return adminFail(action, name, { error }, chatTitle);
}

function adminFail(action, name, res, chatTitle = '') {
  const d = String(res?.error || '');
  const where = chatTitle ? ` في «${chatTitle}»` : '';
  let why = d || 'مش عارف السبب';
  // 2026-12-30 · محمد: «رفع مشرف 9254597365» فشل بـCHAT_ADMIN_INVITE_REQUIRED وهو عضو —
  // بس في جروب تاني. السبب الحقيقي إنه مش عضو في الجروب اللي الأمر اتكتب فيه.
  if (/CHAT_ADMIN_INVITE_REQUIRED|USER_NOT_PARTICIPANT/i.test(d)) why = `${name} مش عضو${where} — تليجرام مش بيسمح يترفع مشرف قبل ما يدخل الجروب.`;
  else if (/not enough rights|CHAT_ADMIN_REQUIRED|have no rights/i.test(d)) why = 'البوت نفسه مش أدمن كفاية — ارفعني مشرف بصلاحية «إضافة مشرفين».';
  else if (/user is an administrator|USER_ADMIN_INVALID/i.test(d)) why = 'ده أدمن أو أعلى مني، مش أقدر ألمسه.';
  else if (/participant_id_invalid|user not found|PARTICIPANT/i.test(d)) why = 'مش لاقي العضو ده في الجروب.';
  else if (/chat owner|CHAT_OWNER/i.test(d)) why = 'ده صاحب الجروب.';
  else if (/message to pin not found|message_id_invalid/i.test(d)) why = 'الرسالة دي مش موجودة.';
  else if (/can't restrict self|user_id_invalid/i.test(d)) why = 'مش أقدر أنفّذ الأمر على الشخص ده.';
  return `❌ ${action} فشل: ${name}\nالسبب: ${why}`;
}

/** تنظيف أمر المستخدم: نشيل علامات الترقيم والشدّة والمسافات الزيادة. */
function cleanCmd(text) {
  return String(text || '')
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[!؟?.,،؛;:…«»"'\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GAME_BUTTONS = [
  ['🪢 المشنقة', 'g:hangman'],
  ['✊ حجر ورقة مقص', 'g:rps'],
  ['🔢 خمّن الرقم', 'g:num'],
  ['⚡ تحدي سريع', 'g:fast'],
  ['❓ أسئلة ثقافية', 'g:quiz'],
  ['🎲 لودو', 'g:ludo'],
  ['🧱 دومينو', 'g:domino'],
  ['🕵️ مافيا', 'g:mafia'],
  ['🔑 كلمة السر', 'g:password'],
  ['🎯 اوصف وخمن', 'g:describe'],
  ['❌ إكس أو', 'g:xo'],
  ['🔗 سلسلة الكلمات', 'g:chain'],
  ['✅ صح ولا غلط', 'g:tf'],
  ['📜 أكمل المثل', 'g:proverb'],
  ['🚩 أعلام', 'g:flag'],
  ['🌍 عواصم', 'g:capital'],
  ['🎯 خمّن الإيموجي', 'g:emoji'],
  ['⚖️ أحكام', 'g:ahkam'],
  ['🤔 لو خيروك', 'g:khyarak'],
  ['💬 كت', 'g:kat'],
  ['🟥 المربعات', 'g:squares'],
];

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
  const on = Object.keys(LOCK_LABELS).filter((key) => settings.locks?.[key]).length;
  return themed({
    title: 'إعدادات الجروب',
    status: `الحماية: ${ar(on)} من ${ar(Object.keys(LOCK_LABELS).length)} مقفول · العقوبة: ${PENALTY_LABELS[settings.penalty] || settings.penalty}`,
    body: [
      `👋 الترحيب: ${settings.welcome?.enabled ? 'شغال' : 'مقفول'} · 🤫 الهمسة: ${settings.whisper?.enabled ? 'شغالة' : 'مقفولة'}`,
      `⚠️ الإنذارات: ${ar(settings.warn_limit)} وبعدها ${PENALTY_LABELS[settings.warn_action] || settings.warn_action}`,
    ],
    foot: 'اضغط أي قفل يفتح أو يقفل، و«حماية جاهزة» بتظبط كله مرة واحدة',
  });
}

export function panelKeyboard(settings, opts = {}) {
  const rows = [];
  const keys = Object.keys(LOCK_LABELS);
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(
      keys.slice(i, i + 2).map((key) => btn(`${settings.locks?.[key] ? '🔒' : '🔓'} ${LOCK_LABELS[key]}`, `l:${key}`)),
    );
  }
  rows.push([btn('🪶 حماية خفيفة', 'pre:light'), btn('⚖️ متوسطة', 'pre:medium')]);
  rows.push([btn('🛡 قوية', 'pre:strong'), btn(`⚖️ العقوبة: ${PENALTY_LABELS[settings.penalty] || settings.penalty}`, 'p:next')]);
  rows.push([btn('👋 الترحيب', 'w:toggle'), btn('🤫 الهمسة', 'h:toggle')]);
  if (opts.owner) rows.push([{ text: '📜 عرض الهمسات', callback_data: 'wa:0' }]); // 2026-12-29 · لصاحب البوت بس
  rows.push([btn('✖️ اقفل', 'x:close')]);
  return { inline_keyboard: rows };
}


export async function openPanel(env, chatId, messageId = null, viewerId = null) {
  const settings = await getSettings(env, chatId);
  const owner = viewerId != null && canReadWhispers(env, viewerId); // زرار «عرض الهمسات» بس
  const text = panelText(settings, chatId);
  const keyboard = panelKeyboard(settings, { owner });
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

  if (data.startsWith('shop:')) {
    const res = await buyItem(env, chatId, user.id, data.slice(5));
    await answerCallback(env, cb.id, res.text.slice(0, 190), { show_alert: !res.ok });
    if (res.ok && messageId && chatId) {
      const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
      const shop = shopCard(row?.points || 0);
      await editCard(env, chatId, messageId, shop);
    }
    return { ok: true };
  }

  if (data === 'w:rules') {
    await answerCallback(env, cb.id, '');
    return sendMessage(env, cb.message.chat.id, RULES_TEXT);
  }
  if (data === 'c:aiask') {
    await answerCallback(env, cb.id, '');
    return sendMessage(
      env,
      chatId,
      'اكتب سؤالك هنا على طول وأنا أجاوبك. وفي الجروب اكتب «اسأل» وبعدها السؤال، أو ريبلي على رسالتي.',
    );
  }
  if (data.startsWith('c:')) return openCardCallback(env, cb, data.slice(2));
  if (data === 'x:close') {
    if (messageId) await deleteMessage(env, chatId, messageId);
    await answerCallback(env, cb.id, '');
    return { ok: true };
  }

  if (data.startsWith('eg:')) {
    const [, chosen, correct] = data.split(':');
    return answerEmoji(env, cb, chosen, correct);
  }

  if (data.startsWith('aq:')) {
    const [, chosen, correct] = data.split(':');
    return answerQuestion(env, cb, chosen, correct);
  }

  if (data.startsWith('a:')) {
    const [act, rawTarget] = data.slice(2).split(':');
    const targetId = Number(rawTarget);
    const role = await roleOf(env, targetId, user.id);
    if (!isAdminRole(role)) {
      await answerCallback(env, cb.id, 'انت مش أدمن في الجروب ده يا صاحبي');
      return { ok: true };
    }
    if (targetId === user.id) {
      await answerCallback(env, cb.id, 'مش هتعاقب نفسك يا كبير');
      return { ok: true };
    }
    if (targetId === Number(env.OWNER_ID || 0)) {
      await answerCallback(env, cb.id, 'صاحب البيت مش بيتلمس');
      return { ok: true };
    }
    let target = { id: targetId, first_name: 'العضو' };
    const cm = await getChatMember(env, chatId, targetId).catch(() => null);
    if (cm?.result?.user) target = cm.result.user;
    const fresh = await getSettings(env, chatId);
    if (act === 'mute') {
      const res = await mute(env, chatId, targetId, 'restrict');
      await answerCallback(env, cb.id, res?.ok === false ? 'تيليجرام رفض الكتم — اتأكد إني مشرف' : `اتكتم ${displayName(target)}`);
      if (res?.ok !== false) await sendTargetCard(env, chatId, target, '🔇 <b>كتم</b>');
      return { ok: true };
    }
    if (act === 'warn') {
      const res = await warnMember(env, chatId, target, fresh);
      await answerCallback(env, cb.id, res.hit ? 'وصل للحد، اتعملت العقوبة' : `تحذير رقم ${res.warnings}`);
      await sendTargetCard(env, chatId, target, res.text, res.hit ? '' : `⚠️ التحذيرات: ${ar(res.warnings)} من ${ar(fresh.warn_limit || 3)}`);
      return { ok: true };
    }
    if (act === 'kick') {
      const res = await kickMember(env, chatId, targetId);
      await answerCallback(env, cb.id, res?.ok === false ? 'تيليجرام رفض الطرد — اتأكد إني مشرف' : `اتطرد ${displayName(target)}`);
      return { ok: true };
    }
    await answerCallback(env, cb.id, 'إجراء مش معروف');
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

  // تأكيد المسح الجماعي: بنعيد فحص الأدمن هنا كمان — الزرار نفسه مش تصريح.
  if (data.startsWith('purge:')) {
    const [, what, arg] = data.split(':');
    const chatId = cb.message?.chat?.id;
    if (what === 'no') {
      await answerCallback(env, cb.id, 'تمام، مفيش مسح');
      return { ok: true };
    }
    if (!(await canPurge(env, chatId, user.id))) {
      await answerCallback(env, cb.id, 'الأمر ده للأدمن بس');
      return { ok: true };
    }
    await answerCallback(env, cb.id, 'بمسح…');
    return runPurge(env, chatId, Number(arg) || 0, user);
  }

  if (data.startsWith('kat:')) {
    const [, qid, choice] = data.split(':');
    if (qid === 'next') return katNext(env, cb);
    return katCallback(env, cb, qid, choice);
  }
  if (data.startsWith('khy:')) {
    const [, qid, choice] = data.split(':');
    if (qid === 'next') return khyarakNext(env, cb);
    return khyarakCallback(env, cb, qid, choice);
  }
  if (data.startsWith('iq:')) return infoQuizCallback(env, cb);
  if (data.startsWith('wd:')) return wordleCallback(env, cb);
  if (data.startsWith('ml:')) return millionCallback(env, cb);
  if (data.startsWith('st:')) return studyCallback(env, cb);
  if (data.startsWith('kh:')) return khatmaCallback(env, cb);
  if (data.startsWith('ts:')) return tasbeehCallback(env, cb);
  if (data.startsWith('g:')) {
    const [kind, arg] = data.slice(2).split(':');
    const fake = { chat: { id: chatId }, from: cb.from };
    const arenaStarts = {
      hangman: startHangman, rps: startRps, num: startNumGuess, fast: startFast,
      quiz: startQuiz, ludo: startLudo, domino: startDomino, mafia: startMafia,
      password: startPassword, describe: startDescribe, xo: startXo, chain: startChain,
      tf: startTrueFalse, proverb: startProverb, flag: startFlag, capital: startCapital,
      ahkam: startAhkam,
      khyarak: (e, m, st) => startKhyarak(e, m.chat.id),
      kat: (e, m) => startKat(e, m.chat.id),
    };
    if (kind === 'emoji') {
      await answerCallback(env, cb.id, 'يلا بينا 🎯');
      return postEmojiGame(env, chatId);
    }
    // المربعات: محركها في dots.js (٦×٦ نقط · ٢٥ مربع · ٦٠ خط).
    if (kind === 'squares') {
      await answerCallback(env, cb.id, 'يلا بينا 🟥');
      return startDots(env, chatId, cb.from);
    }
    if (arenaStarts[kind]) {
      const settings = await getSettings(env, chatId);
      await answerCallback(env, cb.id, 'يلا بينا 🎮');
      return arenaStarts[kind](env, fake, settings, arg || null);
    }
    if (kind === 'panel') {
      const r = await roleOf(env, chatId, cb.from.id);
      if (!isAdminRole(r)) {
        // 2026-12-30 · قارئ الهمسات مش أدمن: بيفتحله شاشة الهمسات، مش لوحة الإعدادات.
        if (canReadWhispers(env, cb.from.id)) {
          const { whisperScreen, deliverToReader } = await import('./whisper-admin.js');
          const screen = await whisperScreen(env, chatId, 0);
          await answerCallback(env, cb.id, 'في الخاص');
          return deliverToReader(env, chatId, cb.from.id, screen, cb.message?.chat?.type !== 'private');
        }
        await answerCallback(env, cb.id, 'دي للأدمن بس يا صاحبي');
        return { ok: true };
      }
      await answerCallback(env, cb.id, '');
      return openPanel(env, chatId, messageId, cb.from?.id);
    }
    await answerCallback(env, cb.id, 'يلا بينا 🎮');
    const s2 = cb.message?.chat?.type === 'private' ? null : await getSettings(env, chatId);
    if (kind === 'guess') return startNumGuess(env, fake, s2);
    if (kind === 'quiz') return startQuiz(env, fake, s2);
    if (kind === 'fast') return startFast(env, fake, s2);
    if (kind === 'confess') return startConfess(env, fake, s2);
  }
  if (data.startsWith('wa:')) {
    const { handleWhisperAdmin } = await import('./whisper-admin.js');
    return handleWhisperAdmin(env, cb, data.slice(3));
  }
  if (data.startsWith('wh:')) return openWhisper(env, cb, data.slice(3));
  if (data.startsWith('cf:')) return confessReplyStart(env, cb, data.slice(3));
  if (data.startsWith('whdel:')) {
    const id = data.slice(6);
    const row = await first(env, 'SELECT * FROM whispers WHERE id = ?', [id]);
    // 2026-12-30 · قراء الهمسات بيمسحوا زي صاحب البوت كمان.
    if (!row || (cb.from.id !== row.to_id && !canReadWhispers(env, cb.from.id))) {
      await answerCallback(env, cb.id, 'الهمسة دي مش بتاعتك.');
      return { ok: true };
    }
    const mid = cb.message?.message_id;
    const where = cb.message?.chat?.id ?? row.chat_id;
    if (mid) await deleteMessage(env, where, mid);
    await answerCallback(env, cb.id, 'تمسحت ✅');
    return { ok: true };
  }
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
  if (messageId) await openPanel(env, chatId, messageId, user.id);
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

/** صفحة المصحف كصورة كاملة + أزرار التنقل. لو الصورة متوصلش، نص الصفحة. */
export async function openPage(env, chatId, page) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  const caption = pageCaption(p);
  const keyboard = pageKeyboard(p);
  const urls = pageImageUrls(p);

  // ١) تيليجرام يسحب الصورة من اللينك بنفسه
  for (const url of urls) {
    const sent = await sendPhoto(env, chatId, url, caption, keyboard);
    if (sent?.ok) return sent;
  }

  // ٢) البايتات من عندنا
  for (const url of urls) {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!res || !res.ok || typeof res.arrayBuffer !== 'function') continue;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 5000) continue;
    const sent = await sendPhoto(env, chatId, bytes, caption, keyboard);
    if (sent?.ok) return sent;
  }

  // ٣) نص الصفحة
  const text = await pageText(p);
  if (text) {
    return sendMessage(env, chatId, `📖 <b>${escapeHtml(caption.split('\n')[0])}</b>\n${escapeHtml(caption.split('\n')[1] || '')}\n\n${escapeHtml(text)}`, {
      reply_markup: keyboard,
    });
  }
  return sendMessage(env, chatId, `صفحة ${p} مش راضية تنزل دلوقتي، جرّب تاني بعد شوية.`, { reply_markup: keyboard });
}

/** فتح سورة = أول صفحة فيها. */
export async function openSurah(env, chatId, number) {
  return openPage(env, chatId, pageForSurah(number));
}

export async function openSurahAudio(env, chatId, number) {
  const res = await sendSurah(env, chatId, number);
  if (!res.ok) return sendMessage(env, chatId, 'السورة دي مش موجودة.');
  if (res.mode === 'link') return sendMessage(env, chatId, res.message);
  const sent = await sendAudio(env, chatId, res.audio, res.title);
  if (sent?.ok) return sent;
  // تيليجرام مش قادر يسحب الصوت؟ بنبعت نص السورة ولينك الصوت بدل ما الزرار يبان ميت.
  const text = await surahText(number);
  if (!text) return sendMessage(env, chatId, `📖 <b>${escapeHtml(res.title)}</b>\nمش قادر أجيب الصوت دلوقتي. اللينك: ${res.audio}`);
  return sendMessage(env, chatId, `📖 <b>${escapeHtml(res.title)}</b>\n${escapeHtml(text)}\n\n🎧 الصوت: ${res.audio}`);
}

export async function sendAyahOfDay(env, chatId, date = new Date()) {
  const ref = todayRef(date);
  const caption = `سورة ${ref.name} — آية ${ref.ayah}`;
  // صورة الآية بالخط العثماني من الـCDN، وبعدها بنركّبها على كارت المصحف.
  const art = await ayahArtwork(ref);
  if (art) {
    const sent = await sendPhoto(env, chatId, art, caption);
    if (sent?.ok) return sent;
  }
  const text = await fetchAyah(ref);
  if (!text) return sendMessage(env, chatId, 'مش قادر أوصل لنص الآية دلوقتي، جرّب تاني بعد شوية.');
  return sendMessage(env, chatId, `📖 <b>آية اليوم</b>\n${escapeHtml(text)}\n\n<i>${caption}</i>`);
}

/** صورة الآية العثمانية + كارت المصحف. بيرجع بايتات PNG أو null. */
async function ayahArtwork(ref) {
  const url = `https://cdn.islamic.network/quran/images/high-resolution/${ref.surah}_${ref.ayah}.png`;
  const res = await fetch(url).catch(() => null);
  if (!res || !res.ok || typeof res.arrayBuffer !== 'function') return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) return null;
  try {
    return await buildAyahCard(bytes, ref.surah - 1);
  } catch {
    return null;
  }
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

/** أوامر معروفة: اللعبة المفتوحة لازم تعديها بدل ما تاكلها. */
export const KNOWN_COMMANDS = new Set([
  'القايمه', 'الالعاب', 'كلمه اليوم', 'المشنقه', 'فزوره', 'لغز', 'معاني', 'التشابه', 'دين', 'مشاهير', 'المربعات',
  'سلم وتعبان', 'المليون', 'تحدي المعلومات', 'صح ولا غلط', 'لو خيروك', 'ذاكر', 'مذاكرتي', 'توب المذاكره',
  'الختمه', 'توب الجروبات', 'تسبيح', 'فلوسي', 'راتب', 'ممتلكاتي', 'توب الفلوس', 'تحويل', 'بقشيش', 'شيك',
  'اذاعه القران', 'وقف الاذاعه', 'توب', 'الهمسات', 'مينفعش', 'اوامر الجروب', 'قايمه الاوامر', 'مسح رسايلي',
  'تقرير', 'كارت', 'عضو', 'حمايه جاهزه', 'التكرار', 'الاعدادات', 'طرد', 'حظر', 'كتم', 'انذار', 'مسح', 'تثبيت',
  'قوانين', 'ضبط', 'ترحيب', 'نقاط', 'المكتومين', 'التحذيرات', 'الطرد', 'تاك', 'تاج للكل', 'تاك للكل',
  'ذاكرتك', 'ذاكرتي', 'اللي فاكره', 'امسح ذاكرتك',
]);

/** هل النص أمر معروف؟ (النص كله أو أول كلمة). */
export function isKnownCommand(text) {
  const t = normalise(String(text || '').trim()).replace(/^\//, '');
  if (!t) return false;
  if (KNOWN_COMMANDS.has(t)) return true;
  const first = t.split(/\s+/)[0];
  if (KNOWN_COMMANDS.has(first)) return true;
  return /^(تحويل|بقشيش|شيك)\s+[\d٠-٩]+$/.test(t);
}

/** هل الرسالة موجهة للبوت؟ منشن باليوزر أو رد على رسالة البوت بس.
 *  2026-12-29 · محمد: «ازيك يا بوت» من غير منشن ميردش عليها — الاسم لوحده مش كفاية. */
export function addressedToBot(message) {
  if (message?.reply_to_message?.from?.is_bot) return true;
  const txt = String(messageText(message) || '');
  if (/@[A-Za-z0-9_]*bot\b/i.test(txt)) return true;
  // «يا بوت + كلام» نداء مباشر. «كلام + يا بوت» مش نداء (طلب محمد 2026-12-29).
  return /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+\S/i.test(txt);
}

export async function handleCommand(env, message, ctx) {
  // الناس بتكتب علامات ترقيم في الآخر («الاعدادات؟» · «سؤال!») — بنشيلها قبل مطابقة الأوامر
  // 2026-12-29 · محمد: مفيش كلام في الجروبات، فالناس هتكتب «@البوت نقاطي» —
  // المنشن بيتشال قبل مطابقة الأوامر عشان الأمر ينفّذ.
  const rawBase = normalise(messageText(message))
    .replace(/(^|\s)@[A-Za-z0-9_]*bot\b/gi, ' ')
    .replace(/^\//, '')
    .replace(/\s+/g, ' ')
    .trim();
  // 2026-12-27 · أسماء سلاش إنجليزية للأوامر الإدارية — نفس المنطق العربي بالظبط.
  const SLASH_LATIN = { kick: 'طرد', ban: 'حظر', mute: 'كتم', warn: 'انذار', delete: 'مسح' };
  const firstWord = String(rawBase.split(/\s+/)[0] || '').toLowerCase();
  const rawBase2 = (SLASH_LATIN[firstWord] ? rawBase.replace(/^\S+/, SLASH_LATIN[firstWord]) : rawBase)
    .replace(/^[«»"'\[\]()]+/, '').replace(/[!؟?.,،؛;:…]+$/, '').trim(); // الناس بتكتب /اكس او كمان
  // 2027-01-02 · غلطة حرف واحد في الأمر («فزورا» · «كويس» لـ«كويز») بتتصحح لأقرب أمر مسجّل.
  const { commandAtStart: cmdAtStart, fuzzyCommandAtStart } = await import('./commands-registry.js');
  const firstTokens = rawBase2.split(/\s+/).filter(Boolean).slice(0, 3);
  const fuzzyHit = cmdAtStart(firstTokens) ? null : fuzzyCommandAtStart(firstTokens);
  const raw = fuzzyHit ? rawBase2.replace(/^\S+/, fuzzyHit.text.split(' ')[0]) : rawBase2;
  const chatId = message.chat.id;
  const user = message.from || {};

  // 2026-12-29 · محمد: الأمر ميتنفذش جوه جملة عادية («احلي حاجه فيكي ذاكرتك حلوه»).
  if (message.chat?.type !== 'private') {
    const said = String(messageText(message) || '').trim();
    const words = said.split(/\s+/).filter(Boolean).length;
    const aimed = /@[A-Za-z0-9_]*bot\b/i.test(said) || Boolean(message.reply_to_message?.from?.is_bot);
    // 2026-12-29 · سجل الأوامر: الأمر لازم يبدأ الرسالة (أو تكون هي الرسالة).
    const { commandAllowed } = await import('./commands-registry.js');
    let tokens = normalise(said).split(/\s+/).map((t) => t.replace(/[!؟?.,،؛;:…]+$/g, '')).filter(Boolean);
    if (['بوت', 'bot', 'cyborg', 'سايبورغ', 'سايبروج', 'يا'].includes(tokens[0]) && tokens.length > 1) tokens = tokens.slice(1);
    // أوامر الإدارة ليها مُطابِق خاص — بنسيبها له بدل ما السجل يمنعها.
    const adminMatched = matchAdminCommand(normalise(said));
    // 2026-12-31 · «يوت طاهر القلب نقي ذاكر لله» كان بيتمنع لأن «ذاكر» أمر مسجّل
    // جوّه اسم الأغنية. أوامر البحث (يوت/اغنيه/فيديو) ليها الأولوية على الفحص ده.
    const isMediaQuery = /^(?:يوت|yoot|song|اغنيه|اغنية|أغنية|فيديو|بحث|اسم)\s+\S/i.test(said);
    if (!isMediaQuery && !commandAllowed(tokens, aimed) && !adminMatched) return false;
  }

  const settings = await getSettings(env, chatId);
  const role = await roleOf(env, chatId, user.id);
  const admin = isAdminRole(role) || isOwner(env, user.id);
  // 2027-01-02 · لو تيليجرام رفض نداء الرتبة مرتين، منسكتش ومبنقولش «مش مشرف» —
  // بنقول إننا مش عارفين نتأكد، واللي بيحاول أمر إداري يعيد المحاولة.
  if (role === 'unknown' && !isOwner(env, user.id) && matchAdminCommand(normalise(messageText(message)))) {
    return sendMessage(env, chatId, 'مش عارف أتأكد من رتبتك دلوقتي (تيليجرام ماردّش) — جرّب تبعت الأمر تاني بعد شوية.');
  }

  // 2026-12-30 · طلب محمد: «رؤية الهمسة» (زرار الكيبورد، بالإيموجي أو من غيره) = نفس أمر
  // «الهمسات» بالظبط — نفس فحص canReadWhispers، في أي جروب.
  const readRaw = raw.replace(/[^\u0621-\u064A\s]/g, ' ').replace(/\s+/g, ' ').trim();
  // بنطبّع الصيغ بنفس normalise عشان «رؤية» بتيجي «رويه» بعد التطبيع.
  const isWhisperRead = ['الهمسات', 'همسات', 'كل الهمسات', 'عرض الهمسات', 'رؤية الهمسة', 'رؤيه الهمسه'].map(normalise).includes(readRaw);
  // ٢٠٢٦-١٢-٣٠ · صلاحية قراءة الهمسات بقت منفصلة (صاحب البوت + قايمة whisper_reader).
  if (!canReadWhispers(env, user.id) && isWhisperRead) {
    return sendMessage(env, chatId, '«الهمسات» دي لصاحب البوت بس — همستك انت اكتبها «همس النص» بالرد على حد.');
  }

  // ٢٠٢٦-١٢-٢٩ · طلب محمد: الأدمن (صاحب البوت) يشوف كل الهمسات.
  if (canReadWhispers(env, user.id) && isWhisperRead) {
    // 2026-12-30 · أول مرة قارئ همسات يستخدم الأمر: زرار ثابت في الجروب يفتح الشاشة بدوسة.
    const { ensureWhisperButton } = await import('./whisper-admin.js');
    await ensureWhisperButton(env, chatId, user.id).catch(() => null);
    const rows = await all(env, 'SELECT * FROM whispers ORDER BY created_at DESC LIMIT 15').catch(() => []);
    const text = rows.length
      ? `🤫 <b>آخر ${rows.length} همسة</b>\n\n${rows.map((r, i) => `${i + 1}. من <code>${r.from_id}</code> لـ <b>${escapeHtml(r.to_name || r.to_id)}</b> في الجروب <code>${r.chat_id}</code>\n   «${escapeHtml(String(r.body || '').slice(0, 120))}»`).join('\n')}`
      : 'مفيش همسات لسه.';
    // 2026-12-30 · في الجروب: الشاشة تروح خاص القارئ — الجروب مايشوفش همسات حد.
    if (message.chat?.type !== 'private') {
      const dm = await sendMessage(env, user.id, text).catch(() => null);
      if (dm?.ok) return dm;
      return sendMessage(env, chatId, 'ابعتلي رسالة في الخاص الأول عشان أقدر أبعتلك الهمسات.');
    }
    return sendMessage(env, chatId, text);
  }

  // 2026-12-29 · محمد: «مسح» لوحدها تمسح كل الجروب — كل الرسايل من أي حد،
  // ورسايل البوت نفسه كمان. مفيش رقم مطلوب، والرد سطر واحد جاف.
  if (raw === 'مسح' || ['مسح الكل', 'مسح الجروب', 'مسح كل حاجة', 'مسح كل الرسايل', 'امسح الكل'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return wipeChat(env, chatId);
  }

  // 2026-12-29 · طلب محمد: أسامي أوامر إدارية متوقعة ⇒ نفس الوظائف الموجودة.
  if (raw === 'ضبط') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId, null, user.id);
  }
  if (raw === 'الطرد') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const target = message.reply_to_message?.from;
    if (!target) return sendMessage(env, chatId, 'رد على اللي عايز تطرده — «الطرد» لوحدها مش بتنفع.');
    return kickMember(env, chatId, target, user);
  }
  if (raw === 'ترحيب') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return sendMessage(env, chatId, `👋 <b>الترحيب</b>: ${settings?.welcome?.enabled ? 'شغال' : 'مقفول'} — تظبيطه من «الاعدادات» أو «حمايه جاهزه».`);
  }
  if (raw === 'المكتومين') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const rows = await all(env, 'SELECT user_id, until FROM mutes WHERE chat_id = ? ORDER BY until DESC LIMIT 20', [String(chatId)]).catch(() => []);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش حد مكتوم في الجروب دلوقتي.');
    return sendMessage(env, chatId, `<b>المكتومين (${ar(rows.length)})</b>\n${rows.map((r) => `• <code>${r.user_id}</code>${r.until ? ` لحد ${String(r.until).slice(0, 16).replace('T', ' ')}` : ''}`).join('\n')}`);
  }
  if (raw === 'التحذيرات') {
    const target = message.reply_to_message?.from || user;
    const w = Number(await warningsFor(env, chatId, target.id).catch(() => 0)) || 0;
    return sendMessage(env, chatId, `⚠️ تحذيرات ${mention(target.id, displayName(target))}: <b>${ar(w)}</b> من 3`);
  }
  if (raw === 'نقاط') {
    const target = message.reply_to_message?.from || user;
    const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, target.id]).catch(() => null);
    const pts = Number(row?.points || 0);
    return sendMessage(env, chatId, `⭐ ${mention(target.id, displayName(target))}: <b>${ar(pts)}</b> نقطة · ${rankOf(pts).emoji} ${rankOf(pts).name}`);
  }

  // 2026-12-29 · طلب محمد: البوت يمسح رسايله هو في الجروب ده (آخر ٤٨ ساعة) — للمشرفين بس.
  if (['مسح رسايلي', 'امسح رسايلي', 'مسح رسائل البوت'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const { deleteBotMessages } = await import('./botlog.js');
    const res = await deleteBotMessages(env, chatId, 48).catch(() => ({ tried: 0, deleted: 0 }));
    return sendMessage(env, chatId, res.tried
      ? `🧹 مسحت <b>${ar(res.deleted)}</b> من <b>${ar(res.tried)}</b> رسالة ليّا في آخر ٤٨ ساعة.`
      : 'مفيش رسايل ليّا في آخر ٤٨ ساعة أمسحها.');
  }

  // 2026-12-29 · طلب محمد: «الأوامر»/«مينفعش» يرجّع قايمة الأوامر المتاحة في الجروب ده.
  if (['مينفعش', 'اوامر الجروب', 'قايمة الاوامر'].includes(raw.replace(/^\//, ''))) {
    const pub = [
      'القايمة · الالعاب', 'كلمه اليوم · المشنقه · فزورة · لغز · معاني · التشابه', 'دين · مشاهير · المربعات · سلم وتعبان · المليون',
      'تحدي المعلومات · صح ولا غلط · لو خيروك · كت', 'ذاكر 50 · مذاكرتي · توب المذاكرة', 'الختمة · توب الجروبات', 'تسبيح',
      'فلوسي · راتب · ممتلكاتي · توب الفلوس', 'تحويل 500 (بالرد على الشخص) · بقشيش 100', 'إذاعة القرآن · وقف الإذاعة', 'توب · الهمسات',
    ];
    const adm = ['طرد · حظر · كتم · انذار · مسح · تاك', 'الاعدادات · الردود · الكيبورد'];
    const lines = pub.map((l) => `• ${l}`).join('\n');
    const admLines = admin ? `\n\n<b>أوامر الإدارة</b>\n${adm.map((l) => `• ${l}`).join('\n')}` : '';
    return sendMessage(env, chatId, `<b>الأوامر المتاحة في الجروب ده</b>\n${lines}${admLines}\n\n<i>الأوامر بتشتغل من غير منشن. البوت مابيردش على كلام عادي في الجروبات — الذكاء الصناعي في الخاص بس، والتحية والصلاة على النبي ليهم رد ثابت.</i>`);
  }

  // طلب محمد: القايمة و/start يردوا فورا في الجروب نفسه مش خاص.
  if (GROUP_MENU_WORDS.has(raw.replace(/^\//, ''))) {
    return sendCard(env, chatId, CARD.main());
  }

  // مميزات ويندا (منعه · قنوات · برنت · مانع الإباحي · ردي · ردود مميزة · كيبورد · جنسي…)
  if (await handleExtrasCommand(env, message, { raw, admin, settings, role })) return true;

  // تحدي اليوم (لعبة يومية · ترتيب لايف · streak · توب أسبوعي)
  if (await handleChallengeCommand(env, message, { raw, admin, settings })) return true;

  // كاس الجروبات الليلي (نفس الأسئلة لكل الجروبات + ترتيب جروبات)
  if (await handleCupCommand(env, message, { raw, admin, settings })) return true;

  // ملوك الكلام (أكتر اتنين اتكلموا بعد ٨ بالليل)
  if (await handleKingsCommand(env, message)) return true;

  // الألقاب الأسبوعية (أكتر ٣ تفاعلوا بيختاروا لقب من ١٢)
  if (await handleTitlesCommand(env, message)) return true;

  // كروت النجوم (٦٩ كارت · أول واحد يكتب اسم النجم ياخده)
  if (await handleStarsCommand(env, message, { raw, admin, settings })) return true;

  // البنك (راتب · كنز · حصالة · سرقة/شرطة · عقارات) — الأوامر الأساسية بس، والباقي أزرار
  if (await handleBankCommand(env, message, { raw, admin, settings })) return true;

  // قنوات الاشتراك الإجباري — للمالك بس.
  if (isOwner(env, user.id)) {
    const subCmd = raw.match(/^(?:قنوات الاشتراك|قناة الاشتراك|قناه الاشتراك)\s*(.*)$/);
    if (subCmd) {
      const value = subCmd[1].trim();
      const gate = await getGate(env);
      if (!value) {
        if (!gate.channels.length) return sendMessage(env, chatId, 'مفيش قنوات اشتراك متظبطة، البوت مفتوح للكل.');
        const list = gate.channels.map((c) => `• ${escapeHtml(c.title)} — <code>${escapeHtml(c.id)}</code>`).join('\n');
        return sendMessage(env, chatId, `قنوات الاشتراك الإجباري (${gate.channels.length}):\n${list}`);
      }
      if (['قفل', 'اقفل', 'مسح', 'الغاء', 'off'].includes(value)) {
        await clearGate(env);
        return sendMessage(env, chatId, 'قفلت الاشتراك الإجباري — البوت مفتوح للكل تاني.');
      }
      const remove = value.match(/^(?:شيل|امسح|احذف)\s+(.+)$/);
      if (remove) {
        const before = gate.channels.length;
        const left = await removeGateChannel(env, remove[1].trim());
        return sendMessage(env, chatId, left.length < before ? `شلت <code>${escapeHtml(remove[1].trim())}</code> من الاشتراك.` : 'القناة دي مش موجودة في الستة أصلاً.');
      }
      const added = await addGateChannel(env, value);
      const last = added[added.length - 1];
      return sendMessage(env, chatId, `تمام، «${escapeHtml(last.title)}» (<code>${escapeHtml(last.id)}</code>) بقت في الاشتراك الإجباري. اتأكد إن البوت مشرف فيها.`);
    }
  }

  // أوامر السلاش للقائمة: /settings /help /top
  const slash = (messageText(message).trim().split(/\s+/)[0] || '').toLowerCase();
  const aliases = { '/start': 'help', '/help': 'help', '/settings': 'settings', '/top': 'top', '/tag': 'tag' };
  const alias = aliases[slash];
  if (alias === 'help') {
    return sendMessage(env, chatId, HELP_TEXT);
  }
  if (alias === 'settings') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId, null, user.id);
  }
  if (alias === 'top') {
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, V.noPoints());
    const lines = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || r.username || 'لاعب')} : ${ar(r.points)} · ${rankOf(r.points).emoji} ${rankOf(r.points).name}`);
    return sendMessage(env, chatId, `<b>توب النقط</b>\n${lines.join('\n')}`);
  }
  if (alias === 'tag') {
    return tagAll(env, message, settings, admin);
  }

  // كل الأوامر عربي من غير سلاش. السلاش باقي كتوافق بس، مش الطريقة المعروضة.
  // «بوت» لوحدها = نداء مش أمر: رد قصير ودود ومفيش أي تنفيذ.
  if (isWakeOnly(messageText(message))) {
    // 2026-12-29 · طلب محمد: مفيش رد في الجروب من غير منشن أو رد على رسالة البوت.
    // 2026-12-31 · بس «سايبورغ» لوحدها بقت نداء للذكاء — منرجّعش «اتعاملت» عشان المسار يكمّل.
    if (message.chat?.type !== 'private' && !addressedToBot(message)) return false;
    // ٢٠٢٦-١٢-٢٨ · مفيش رد فاضي («أنا سامعك، قول»). الرد لازم يقول حاجة.
    return sendMessage(env, chatId, pick([
      'معاك يا معلم — اكتب الأمر اللي عايزه أو اسألني سؤال.',
      'اكتب الأمر اللي محتاجه — مثال: «كلمه اليوم» أو «فلوسي» — أو اسألني سؤال عادي.',
    ]));
  }

  if (['ابدا', 'ابدأ', 'يلا نبدا', 'help', 'كل المميزات', 'المميزات', 'مساعده', 'مساعدة'].includes(stripWake(raw).trim())) {
    return sendMessage(env, chatId, HELP_TEXT);
  }
  // رد السلام: أي صيغة تحية معروفة
  // المنشن في آخر التحية («السلام عليكم @HamyGroupBot») ميكسرش مطابقة التحية.
  const greetRaw = raw.replace(/@\S+/g, '').replace(/\s+/g, ' ').replace(/[!؟?.,،؛;:…]+$/, '').trim();
  if (SALAM_RE.test(greetRaw)) {
    // 2026-12-29 · محمد: «في حاجات ثابتة تتنفذ برضو لو حد قال سلام عليكم أو أي صيغة
    // سلام يرد» — رد السلام نص ثابت مش ذكاء صناعي، فشغال في الجروب حتى من غير منشن.
    return sendMessage(env, chatId, SALAM_REPLY);
  }

  // تذكير الصلاة على النبي ﷺ (كل ١٧ ساعة تقريبًا)
  const salahOff = ['قفل تذكير الصلاة', 'اقفل تذكير الصلاة', 'وقف تذكير الصلاة', 'اوقف تذكير الصلاة', 'الغاء تذكير الصلاة'];
  const salahOn = ['شغل تذكير الصلاة', 'فعل تذكير الصلاة', 'رجع تذكير الصلاة', 'شغّل تذكير الصلاة'];
  const salahBare = ['تذكير الصلاة'];
  const salahCmd = [salahOff, salahOn, salahBare].findIndex((list) => list.map(normalise).includes(raw));
  if (salahCmd !== -1) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const on = salahCmd === 2
      ? await toggleSalahReminder(env, chatId)
      : await setSalahReminder(env, chatId, salahCmd === 1);
    return sendMessage(
      env,
      chatId,
      on ? '🌿 تذكير الصلاة على النبي شغال — كل ١٧ ساعة تقريبًا.' : '🔕 قفلت تذكير الصلاة على النبي في الجروب ده.',
    );
  }

  // 2026-12-29 · محمد: «صلاه عل النبي برضو» — نص ثابت مش ذكاء صناعي، شغال في الجروبات.
  if (SALAT_RE.test(greetRaw) && greetRaw.length <= 40) {
    return sendMessage(env, chatId, SALAT_REPLY);
  }

  // 2026-12-29 · محمد: «استفتاء» لوحدها كانت بتسكت — بقت تقول الصيغة.
  if (['استفتاء', 'تصويت'].includes(raw)) {
    return sendMessage(env, chatId, 'اكتب السؤال والخيارات: «استفتاء تحبوا نلعب ايه؟ | كورة | سينما | قعدة» — أو «تصويت ...».');
  }
  // استفتاء حقيقي في تيليجرام — «تصويت السؤال؟ | خيار | خيار» أو «كويز … | صح*»
  const poll = parsePoll(messageText(message));
  if (poll) {
    if (poll.error) return sendMessage(env, chatId, poll.error);
    const extra = poll.kind === 'quiz'
      ? { type: 'quiz', correct_option_id: poll.correct, is_anonymous: true }
      : { is_anonymous: true };
    const res = await sendPoll(env, chatId, poll.question, poll.options, extra);
    if (!res?.ok) return sendMessage(env, chatId, `مش عارف أعمل الاستفتاء: ${escapeHtml(res?.error || 'حاول تاني')}`);
    return true;
  }

  // حاسبة سريعة: «احسب 25*4+10»
  const calc = calcReply(messageText(message));
  if (calc) return sendMessage(env, chatId, calc);

  // تلخيص وترجمة رسالة بالرد
  const summary = await summarizeReply(env, message, user);
  if (summary) return sendMessage(env, chatId, summary);

  if (await islamicCommand(env, chatId, raw)) return true;

  if (['الالعاب', 'العاب', 'ألعاب', 'اللعبه', 'فتح الالعاب'].includes(raw)) {
    return sendMessage(
      env,
      chatId,
      themed({
        title: 'الألعاب',
        status: `${ar(GAME_BUTTONS.length)} لعبة · كل لعبة بنقط`,
        body: ['اضغط اسم اللعبة وأنا أبدأ فورًا', 'أو اكتب اسمها: مشنقه · لودو · مافيا · كلمة السر'],
        foot: 'الألعاب في الخاص كمان، من غير جروب',
      }),
      { reply_markup: { inline_keyboard: [...pairs(GAME_BUTTONS.map(([label, data]) => btn(label, data))), [btn('📜 الهمسات', 'wa:0'), btn('✖️ اقفل', 'x:close')]] } },
    );
  }
  if (['المشنقه', 'مشنقه', 'hangman'].includes(raw)) return startHangman(env, message, settings);
  if (['حجر ورقه مقص', 'حجر ورقة مقص', 'rps'].includes(raw)) return startRps(env, message, settings);
  if (['خمن الرقم', 'خمن رقم', 'رقم'].includes(raw)) return startNumGuess(env, message, settings);
  if (['لودو', 'ludo'].includes(raw)) return startLudo(env, message, settings);
  if (['احكام', 'أحكام'].includes(raw)) return startAhkam(env, message, settings);
  if (['لو خيروك', 'لو خيرك', 'خيروك'].includes(raw)) return startKhyarak(env, chatId);
  // 2026-12-30 · «كت»: سؤال خفيف بأربع اختيارات. مطابقة الكلمة بالظبط عشان «كتم» متتأثرش.
  if (raw === 'كت') return startKat(env, chatId);
  if (['اكس او', 'إكس أو', 'xo'].includes(raw)) return startXo(env, message, settings);
  // تحدي عضوين بالرد على حد — إكس أو بين الاتنين على طول.
  if (raw === 'تحدي' && message.reply_to_message) return startXo(env, message, settings);
  if (['سلسلة', 'سلسله', 'سلسلة كلمات'].includes(raw)) return startChain(env, message, settings);
  if (['دومينو', 'domino'].includes(raw)) return startDomino(env, message, settings);
  if (['مافيا', 'mafia'].includes(raw)) return startMafia(env, message, settings);
  if (['كلمه السر', 'كلمة السر', 'password'].includes(raw)) return startPassword(env, message, settings);
  if (['صح ولا غلط', 'صح وغلط', 'صح غلط'].includes(raw)) return startTrueFalse(env, message, settings);
  if (['اكمل المثل', 'أكمل المثل', 'الامثال', 'الأمثال', 'مثل', 'الامثله', 'الأمثلة'].includes(raw)) return startProverb(env, message, settings);
  if (['اعلام', 'أعلام', 'العلم', 'علم'].includes(raw)) return startFlag(env, message, settings);
  if (['عواصم', 'العواصم', 'عاصمة'].includes(raw)) return startCapital(env, message, settings);
  if (['اوصف وخمن', 'اوصف'].includes(raw)) return startDescribe(env, message, settings);

  // القرآن: ملف صوتي للسورة + آية اليوم + بحث بالكلمة
  if (['قران', 'القران', 'سور', 'القران الكريم'].includes(raw)) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return sendMessage(env, chatId, menuText(0), { reply_markup: surahKeyboard(0, 'x:close') });
  }
  if (['ايه اليوم', 'ايه النهارده', 'اية اليوم'].includes(raw)) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return sendAyahOfDay(env, chatId);
  }
  // 2026-12-29 · محمد: «ابحث» لوحدها كانت بتسكت — بقت تقول الصيغة.
  if (['ابحث', 'بحث'].includes(raw)) {
    return sendMessage(env, chatId, 'اكتب الكلمة كمان: «ابحث في القرآن صبر» — وأنا أجيبلك الآيات.');
  }
  const searchMatch = messageText(message).trim().match(/^(?:ابحث|بحث)\s+(?:في\s+)?(?:ال)?قرآن\s+(.+)$/);
  if (searchMatch) {
    if (!settings.quran?.enabled) return sendMessage(env, chatId, 'القرآن مقفول هنا. الأدمن يفتحه من «الاعدادات» ← «المميزات».');
    return searchQuran(env, chatId, searchMatch[1].trim());
  }

  // الزخرفة
  const zakhrafaMatch = messageText(message).trim().match(/^زخرف(?:ه|ة)?\s+([\s\S]+)$/);
  if (zakhrafaMatch) {
    if (!settings.zakhrafa?.enabled) return sendMessage(env, chatId, 'الزخرفة مقفولة هنا. الأدمن يفتحها من «الاعدادات» ← «المميزات».');
    return sendZakhrafa(env, chatId, zakhrafaMatch[1], user.id);
  }
  if (['زخرف', 'زخرفه', 'زخرفة', 'زخارف'].includes(raw)) return sendMessage(env, chatId, ZAKHRAFA_HELP);
  if (['تخمين', 'خمن'].includes(raw)) return startNumGuess(env, message, settings);
  if (['سؤال', 'سؤال وجواب', 'كويز', 'اسئله', 'أسئلة', 'اسئلة ثقافية', 'أسئلة ثقافية'].includes(raw)) {
    return startQuiz(env, message, settings);
  }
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

  // قفل/فتح بأي صيغة قريبة: قفل · اقفل · فتح · افتح · close · open
  // 2026-12-28 · قرار محمد: مطابقة صارمة. «قفلت» أو «هو قفلت ليه» كلام عادي، مش أمر.
  // نص الأمر بعد شيل النداء («يا بوت اقفل الدردشة» = «اقفل الدردشة»).
  const cmdText = stripWake(messageText(message));
  const cmd = normalise(cmdText);
  const strict = strictAdminCommand(cmdText, {
    allowObject: Boolean((message.entities || []).some((e) => e.type === 'text_mention')),
    // أسباب العقوبات: المالك بيفعّلها، وبعدها «كتم @user مسبب مشاكل» بيشتغل.
    allowReason: Boolean(settings.extras?.reasons?.enabled),
  });
  // 2027-01-02 · محمد: «طرده» و«امسح» كانوا سكوت خالص. المسح من غير عدد ليه سطر
  // توضيح، وأي شكل تاني قريب من أمر إداري بيتقال للمشرف أقرب أمر — الأعضاء
  // مش بيشوفوا السطر ده، فالجروب بيفضل هادي.
  if (!strict && admin) {
    const bareCmd = normalise(stripWake(raw)).trim();
    if (/^(?:امسح|مسح|احذف)(?:ه|ها|وه)?$/.test(bareCmd)) {
      return sendMessage(env, chatId, 'المسح بالعدد أو بالرد: <code>امسح 20</code> · أو ارد على الرسالة واكتب <b>امسح</b>.');
    }
    const near = closestCommandWord(stripWake(raw));
    if (near) return sendMessage(env, chatId, `مش فاهم الأمر ده — أقرب أمر: <b>${near.word}</b>.`);
  }
  const lockWord = strict?.action === 'lock' || strict?.action === 'unlock' ? strict.action : null;
  if (lockWord && !raw.includes('الكل')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const lock = lockWord === 'lock';
    if (lock) {
      // بناخد صورة كاملة من صلاحيات الجروب قبل ما نلمسها، ونرجّعها بالحرف وقت الفتح.
      if (!(await botCanRestrict(env, chatId))) return notifyAdmin(env, message, BOT_NOT_ADMIN);
      const snap = await chatPermissions(env, chatId);
      settings.locked_perms = snap;
      settings.locked_at = new Date().toISOString();
      settings.locked = true;
      await saveSettings(env, chatId, settings);
      // 2026-12-28 · قرار محمد: القفل مش بيلمس إعدادات تليجرام خالص.
      // البوت هو اللي بيمسح رسايل غير الأدمن، فصاحب البوت بيكتب عادي.
      // (مسار setChatPermissions سايبه في الكود تحت للاستخدام بعدين، مش افتراضي.)
      const botId = 9108489251;
      const self = await getChatMember(env, chatId, botId).catch(() => null);
      const me = self?.result;
      const canDelete = me && (me.status === 'creator' || (me.status === 'administrator' && me.can_delete_messages !== false));
      if (!canDelete) {
        await sendMessage(env, primaryOwnerId(env), `⚠️ الدردشة اتقفلت في الجروب ${chatId}، بس أنا مش أدمن أو مش عندي «حذف الرسايل» — فمش هقدر أمسح رسايل غير الأدمن.`).catch(() => {});
      }
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = excluded.updated_at', [`lockdel:${chatId}`, '0', new Date().toISOString(), '0']).catch(() => {});
      // 2026-12-30 · محمد: «يمسح كل حاجة» — رسايل البوت نفسه كمان. بنمسحها مرة واحدة
      // وقت القفل (مش مع كل رسالة، عشان مايدورش في لوب بيمسح رسايله الجديدة).
      const { deleteBotMessages: sweepBotMsgs } = await import('./botlog.js');
      const swept = await sweepBotMsgs(env, chatId).catch(() => ({ deleted: 0 }));
      return sendMessage(env, chatId, `🔒 الدردشة مقفولة — الرسايل بتتمسح (مسحت ${ar(swept?.deleted || 0)} من رسايلي القديمة). رسايل صاحب البوت بس هي اللي بتفضل.`);
    }
    const snap = settings.locked_perms || null;
    settings.locked = false;
    delete settings.locked_perms;
    delete settings.locked_at;
    await saveSettings(env, chatId, settings);
    // 2026-12-28 · الفتح بقى وقف المسح بس — مفيش رجوع صلاحيات لأننا مالمسناهاش.
    void snap;
    return sendMessage(env, chatId, '🔓 الدردشة اتفتحت — الرسايل مبقتش بتتمسح، اتفضلوا اتكلموا.');
  }

  if (raw === 'قفل الكل' || raw === 'فتح الكل') {
    if (!admin) return sendMessage(env, chatId, V.notOwner());
    const value = raw === 'قفل الكل';
    for (const key of Object.keys(LOCK_LABELS)) settings.locks[key] = value;
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, V.allLocks(value));
  }

  if (['الاعدادات', 'اعدادات', 'لوحة التحكم', 'لوحه التحكم', 'التحكم', 'cyborg', 'سايبورج', 'حامي'].map(normalise).includes(raw)) {
    if (!admin) {
      // 2026-12-30 · قارئ الهمسات مش أدمن: بيوصله شاشة الهمسات بس — مش اللوحة ولا مفاتيحها.
      if (canReadWhispers(env, user.id)) {
        const { whisperScreen, ensureWhisperButton, deliverToReader } = await import('./whisper-admin.js');
        await ensureWhisperButton(env, chatId, user.id).catch(() => null);
        const screen = await whisperScreen(env, chatId, 0);
        return deliverToReader(env, chatId, user.id, screen, message.chat?.type !== 'private');
      }
      return sendMessage(env, chatId, V.notAdmin());
    }
    return openPanel(env, chatId, null, user.id);
  }

  if (raw === 'حمايه جاهزه') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return openPanel(env, chatId, null, user.id);
  }

  if (raw.startsWith('عدد الانذارات')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const n = Number((raw.match(/\d+/) || [])[0]);
    if (!n || n < 2 || n > 10) return sendMessage(env, chatId, 'اكتب رقم من 2 لـ10، مثال: عدد الانذارات 5');
    settings.warn_limit = n;
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, V.warnLimit(n, PENALTY_LABELS[settings.warn_action] || settings.warn_action));
  }

  // 2026-12-27 · حدود التكرار من الإعدادات: ٨ رسائل في ١٠ ثواني افتراضيًا،
  // وقابلة للتغيير من الجروب من غير كود. إجابة الكويز مستثناة دايمًا.
  if (raw.startsWith('حد التكرار') || raw === 'التكرار') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const cfg = settings.flood || {};
    const nums = (raw.match(/\d+/g) || []).map(Number);
    if (!nums.length) {
      return sendMessage(env, chatId, `🌊 التكرار: <b>${ar(cfg.max || 8)}</b> رسالة في <b>${ar(cfg.window || 10)}</b> ثانية · العقوبة: <b>${PENALTY_LABELS[cfg.action || 'mute'] || cfg.action || 'كتم'}</b>\nللتغيير: <code>حد التكرار 8 في 10</code>`);
    }
    const max = nums[0];
    const win = nums[1] || cfg.window || 10;
    if (!max || max < 3 || max > 30) return sendMessage(env, chatId, 'الحد من ٣ لـ٣٠ رسالة. مثال: حد التكرار 8 في 10');
    if (win < 3 || win > 120) return sendMessage(env, chatId, 'المدة من ٣ لـ١٢٠ ثانية. مثال: حد التكرار 8 في 10');
    settings.flood = { ...cfg, max, window: win };
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, `✅ التكرار بقى <b>${ar(max)}</b> رسالة في <b>${ar(win)}</b> ثانية. إجابة الكويز مش بتتحسب.`);
  }

  if (raw.startsWith('عقوبة التكرار')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const map = { كتم: 'mute', حظر: 'ban', تحذير: 'warn', مسح: 'delete', طرد: 'kick' };
    const word = raw.replace('عقوبة التكرار', '').trim();
    const action = map[word];
    if (!action) return sendMessage(env, chatId, 'اختار: كتم · حظر · تحذير · مسح · طرد. مثال: عقوبة التكرار كتم');
    settings.flood = { ...(settings.flood || {}), action };
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, `✅ عقوبة التكرار بقت <b>${PENALTY_LABELS[action] || word}</b>.`);
  }

  // 2026-12-27 · عدد جولات الكويز: افتراضي ١٠، وبيتغير من الجروب.
  if (raw.startsWith('عدد الجولات')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const n = Number((raw.match(/\d+/) || [])[0]);
    if (!n) return sendMessage(env, chatId, `عدد الجولات دلوقتي <b>${ar(settings.game_rounds || 10)}</b>. للتغيير: <code>عدد الجولات 10</code>`);
    if (n < 3 || n > 50) return sendMessage(env, chatId, 'العدد من ٣ لـ٥٠ جولة.');
    settings.game_rounds = n;
    await saveSettings(env, chatId, settings);
    return sendMessage(env, chatId, `✅ الكويز بقى <b>${ar(n)}</b> جولة، وفي الآخر نتيجة نهائية.`);
  }

  // 2026-12-27 · وقت كل لعبة من الجروب: «وقت اللعبة سؤال 30» / «وقت اللعبة صح غلط 20»
  if (raw.startsWith('وقت اللعبة') || raw.startsWith('وقت اللعبه')) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const timers = { ...(settings.game_timers || { quiz: 30, tf: 20, fast: 15 }) };
    const nums = (raw.match(/\d+/g) || []).map(Number);
    const wantsQuiz = /سؤال|كويز|quiz/.test(raw);
    const wantsTf = /صح|غلط|tf/.test(raw);
    const wantsFast = /سرعة|سريع|fast/.test(raw);
    const key = wantsTf ? 'tf' : wantsFast ? 'fast' : 'quiz';
    if (!nums.length) {
      return sendMessage(env, chatId, `⏱ وقت الألعاب: سؤال <b>${ar(timers.quiz || 0)}</b>ث · صح/غلط <b>${ar(timers.tf || 0)}</b>ث · سرعة <b>${ar(timers.fast || 0)}</b>ث\nللتغيير: <code>وقت اللعبة سؤال 30</code>`);
    }
    const secs = nums[0];
    if (secs < 0 || secs > 300) return sendMessage(env, chatId, 'الوقت من ٠ لـ٣٠٠ ثانية. ٠ = من غير تايمر.');
    timers[key] = secs;
    settings.game_timers = timers;
    await saveSettings(env, chatId, settings);
    const label = key === 'tf' ? 'صح/غلط' : key === 'fast' ? 'تحدي السرعة' : 'السؤال';
    return sendMessage(env, chatId, secs ? `✅ وقت ${label} بقى <b>${ar(secs)}</b> ثانية.` : `✅ ${label} بقى من غير تايمر.`);
  }

  // ٢٠٢٦-١٢-٢٨ · الإنذار بيشتغل بالرد وباليوزرنيم وبالآيدي، ومكتوب فيه السبب.
  if (strict?.action === 'warn' || /^(انذار|إنذار|تحذير)(\s|$)/.test(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const target = await adminTarget(env, message);
    if (!target) {
      const asked = (messageText(message).match(/@([A-Za-z0-9_]{4,32})/) || [])[1];
      if (!asked) return { ok: true };
      return notifyAdmin(env, message, `مش لاقي <b>@${escapeHtml(asked)}</b> — اعملي رد على رسالة منه واكتب الأمر، أو ابعت الآيدي.`);
    }
    await rememberUser(env, { id: target.id, username: target.username, first_name: target.first_name }, 'cmd:warn');
    const res = await warnMember(env, chatId, target, settings);
    const reason = (raw.replace(/^(انذار|إنذار|تحذير)/, '').replace(/@[A-Za-z0-9_]{4,32}/, '').replace(/\d{5,15}/, '').trim()) || 'أمر من مشرف';
    const head = `⚠️ <b>إنذار — تحذير ${ar(res.warnings || settings.warn_limit || 3)} من ${ar(settings.warn_limit || 3)}</b> — السبب: ${escapeHtml(reason)}`;
    return sendTargetCard(env, chatId, target, res.hit ? res.text : head, res.hit ? head : '');
  }

  // 2026-12-29 · «كارت» بدون رد ⇒ كارت اللي كتب الأمر. على حد تاني ⇒ للمشرفين بس.
  if (raw === 'كارت' || raw === 'عضو') {
    if (message.reply_to_message && !admin) return sendMessage(env, chatId, V.notAdmin());
    const target = message.reply_to_message?.from || user;
    if (target.is_bot) return sendMessage(env, chatId, 'ده بوت مش عضو.');
    const warns = await warningsFor(env, chatId, target.id);
    const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
    // 2026-12-27 · الرتبة جنب النقط في كارت العضو (زي «نقاطي» بالظبط).
    const points = Number(row?.points || 0);
    const rank = rankOf(points);
    const toNext = rank.next ? ` · فاضل ${ar(rank.toNext)} على ${rank.next.emoji} ${rank.next.name}` : '';
    const detail = `⚠️ التحذيرات: ${ar(warns)} من ${ar(settings.warn_limit || 3)}\n🏆 النقط: ${ar(points)}\n${rank.emoji} ${rank.name}${toNext}`;
    return sendTargetCard(env, chatId, target, '👤 <b>كارت العضو</b>', detail);
  }

  // «خمّن الإيموجي» — بنقبل الشدّة والهمزة وعلامات الترقيم والزيادة بعد الكلمة
  if (/^(?:خمن|احزر|العب)\s*(?:لي\s*)?(?:الايموجي|ايموجي|الايموجى|ايموجى|الاموجي|الايموشن)(?:\s|$)/.test(cleanCmd(raw)) || cleanCmd(raw) === 'خمن') {
    return postEmojiGame(env, chatId);
  }

  if (raw === normalise('سؤال') || raw === 'فزورة') {
    const res = await postQuestion(env, chatId);
    if (!res) return sendMessage(env, chatId, 'مفيش فزايز جاهزة دلوقتي.');
    return res;
  }

  if ([normalise('السؤال التلقائي'), normalise('سؤال تلقائي')].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const on = await toggleAutoQuiz(env, chatId);
    return sendMessage(env, chatId, on ? '🧠 السؤال التلقائي شغال — سؤال كل ١٠ دقايق.' : '🧠 قفلت السؤال التلقائي.');
  }

  // اختصارات بيكتبها الناس في الجروب
  if (raw === 'توب عام' || raw === 'التوب العام') {
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش نقاط لسه — العبوا واتفاعلوا.');
    const lines = rows.map((r, i) => {
      const rank = rankOf(Number(r.points));
      return `${ar(i + 1)}. ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.points)} · ${rank.emoji} ${rank.name}`;
    });
    return sendMessage(env, chatId, `<b>توب النقط — من الأول</b>\n${lines.join('\n')}`);
  }

  // 2026-12-30 · «آخر الإضافات»: مين ضاف مين — للأدمن بس (بيانات أعضاء).
  if (['اخر الاضافات', 'آخر الإضافات', 'مين بيضيف', 'الاضافات'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const rows = await all(env, 'SELECT user_id, added_by, added_by_name, at FROM joins WHERE chat_id = ? ORDER BY at DESC LIMIT 10', [chatId]).catch(() => []);
    if (!rows.length) return sendMessage(env, chatId, 'مسجلش عندي أي إضافة لحد الآن.');
    const top = await all(env, "SELECT added_by_name, added_by, COUNT(*) AS n FROM joins WHERE chat_id = ? AND added_by IS NOT NULL GROUP BY added_by ORDER BY n DESC LIMIT 3", [chatId]).catch(() => []);
    const line = (r) => {
      const mins = Math.max(0, Math.round((Date.now() - new Date(r.at).getTime()) / 60000));
      const ago = mins < 60 ? `${ar(mins)} دقيقة` : mins < 1440 ? `${ar(Math.round(mins / 60))} ساعة` : `${ar(Math.round(mins / 1440))} يوم`;
      const by = r.added_by ? `<a href="tg://user?id=${Number(r.added_by)}">${escapeHtml(r.added_by_name || String(r.added_by))}</a>` : 'بلينك بنفسه';
      return `• <a href="tg://user?id=${Number(r.user_id)}">عضو</a> ← ${by} · قبل ${ago}`;
    };
    const topLine = top.length ? `\n\n<b>أكتر اللي بيضيفوا:</b> ${top.map((t) => `${escapeHtml(t.added_by_name || String(t.added_by))} (${ar(t.n)})`).join(' · ')}` : '';
    return sendMessage(env, chatId, `➕ <b>آخر ${ar(rows.length)} إضافة</b>\n${rows.map(line).join('\n')}${topLine}`);
  }

  // 2026-12-30 · «مين ضافني» — بنحفظ اللي ضاف العضو وقت دخوله.
  if (['مين ضافني', 'مين ضافنى', 'مين اللي ضافني', 'مين ضافني للجروب'].includes(raw)) {
    const row = await first(env, 'SELECT added_by, added_by_name, at FROM joins WHERE chat_id = ? AND user_id = ?', [chatId, user.id]).catch(() => null);
    if (!row) return sendMessage(env, chatId, 'معرفتش مين ضافك — يا إما دخلت بلينك، يا إما دخلت قبل ما أبدأ أسجّل.');
    if (!row.added_by) return sendMessage(env, chatId, 'إنت دخلت بلينك بنفسك — محدش ضافك.');
    const when = row.at ? new Date(row.at) : null;
    const mins = when ? Math.max(0, Math.round((Date.now() - when.getTime()) / 60000)) : null;
    const ago = mins == null ? '' : mins < 60 ? ` · قبل ${ar(mins)} دقيقة` : mins < 1440 ? ` · قبل ${ar(Math.round(mins / 60))} ساعة` : ` · قبل ${ar(Math.round(mins / 1440))} يوم`;
    return sendMessage(env, chatId, `➕ ضمّك للجروب: <a href="tg://user?id=${Number(row.added_by)}">${escapeHtml(row.added_by_name || String(row.added_by))}</a>${ago}`);
  }


  if (['التوب', 'توب', 'توب الاسبوع'].includes(raw)) {
    // 2026-12-27 · الافتراضي بقى الأسبوع: الترتيب العام بيموت لما حد يسبق بآلاف،
    // والعضو الجديد لازم يقدر ينافس. «توب عام» بيعرض الكلي.
    const week = await topMembersWeek(env, chatId, 10);
    if (!week.length) {
      return sendMessage(env, chatId, 'مفيش حد سجّل نقط الأسبوع ده لسه — أول لعبة أو سؤال صح واسمك يبقى فوق 👆');
    }
    // 2026-12-27 · بادج أول ٣ في الأسبوع — من غير جدول جديد، بيتحسب مع اللوحة.
    const medals = ['🥇', '🥈', '🥉'];
    const weekLines = week.map((r, i) => {
      const rank = rankOf(Number(r.points));
      return `${medals[i] || ar(i + 1) + '.'} ${rank.emoji} ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.points)} نقط`;
    });
    return sendMessage(env, chatId, `<b>توب الأسبوع</b>\n${weekLines.join('\n')}\n\n<i>الأسبوع بيبدأ السبت · «توب عام» لكل الوقت</i>`);
  }

  if (false) {
    // اللوحة بتقرا الرصيد الحالي (members.points) مش مجموع السجل — عشان اللي بيشتري
    // من المتجر يبان برصيده الفعلي، مش بنقطه القديمة قبل الخصم.
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش نقاط لسه — العبوا واتفاعلوا.');
    const withRanks = rows.map((r, i) => {
      const rank = rankOf(Number(r.points));
      return `${ar(i + 1)}. ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.points)} · ${rank.emoji} ${rank.name}`;
    });
    return sendMessage(env, chatId, `<b>توب النقط</b>\n${withRanks.join('\n')}`);
  }

  if (['المتجر', 'متجر'].includes(raw)) {
    const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    return sendCard(env, chatId, shopCard(row?.points || 0));
  }

  if (['الحمايه', 'حمايه', 'الحماية'].map(normalise).includes(raw)) {
    if (!admin) return sendMessage(env, chatId, '🛡 الحماية شغالة: روابط · سبام · شتيمة · تحذيرات. الأدمن بس يقدر يظبطها.');
    return openPanel(env, chatId, null, user.id);
  }

  if (['قوانين', 'القوانين', 'القانون'].includes(raw)) {
    return sendMessage(env, chatId, RULES_TEXT);
  }

  if (['السؤال التالي', 'سؤال تالي', 'سؤال تاني', 'سؤال جديد', 'سؤال اليوم', 'سؤال النهاردة'].map(normalise).includes(raw)) {
    return postQuestion(env, chatId);
  }

  if (['اسأل', 'اسال'].includes(raw)) {
    return sendMessage(env, chatId, 'اكتب «اسأل» وبعدها سؤالك في نفس الرسالة، أو ردّ على رسالتي واكتب سؤالك.');
  }

  if (await voiceSwitch(env, chatId, raw)) return true;

  if (await readAloud(env, message)) return true;

  // ------- دفعة المميزات الجديدة -------
  if (raw === 'توب الاسبوع' || raw === 'توب الأسبوع' || raw === 'توب الشهر') {
    // نفس لوحة الرصيد: رقم واحد في كل مكان، ومطابق لـmembers.points.
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش نقاط لسه.');
    const body = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.points)}`).join('\n');
    return sendMessage(env, chatId, `<b>توب النقط</b>\n${body}`);
  }

  if (raw === 'متجر') {
    const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    const shop = shopCard(row?.points || 0);
    return sendCard(env, chatId, shop);
  }

  if (raw === 'ذكر اليوم' || raw === 'ذكر') {
    return sendMessage(env, chatId, `🕌 <b>ذكر اليوم</b>\n${escapeHtml(zikrOf())}`);
  }

  // ملاحظة: normalise بيحوّل «ئ» لـ«ي»، فبنقارن بالشكل المطبَّع وإلا الأمر مبيتطابقش أبدًا
  if (['احصاءات', 'احصائيات'].some((w) => raw === normalise(w))) {
    return sendCard(env, chatId, statsCard(await groupStats(env, chatId)));
  }

  if (raw === 'تقرير') {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    return sendCard(env, chatId, await weeklyReport(env, chatId));
  }

  if (raw === 'اقتبس') {
    const quoted = message.reply_to_message;
    if (!quoted) return sendMessage(env, chatId, 'ردّ على الرسالة اللي عايز تقتبسها واكتب «اقتبس».');
    const text = messageText(quoted).trim();
    if (!text) return sendMessage(env, chatId, 'الرسالة دي مفيش فيها نص أقتبسه.');
    return sendMessage(env, chatId, quoteCard(quoted.from || user, text));
  }

  const remind = parseReminder(messageText(message));
  if (remind) {
    await addReminder(env, chatId, user.id, remind);
    return sendMessage(env, chatId, `⏰ تمام، هفكّرك بعد ${remind.label}.`);
  }

  const muteFor = parseMuteDuration(raw);
  if (muteFor) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const target = await adminTarget(env, message);
    if (!target) return sendMessage(env, chatId, 'مين العضو؟ ردّ على رسالته، أو اكتب @اليوزر، أو الآيدي.');
    if (!(await botCanRestrict(env, chatId))) return sendMessage(env, chatId, BOT_NOT_ADMIN);
    const res = await temporaryMute(env, chatId, target.id, muteFor.until);
    if (!res?.ok) return sendMessage(env, chatId, adminFail('كتم مؤقت', displayName(target), res));
    return sendTargetCard(env, chatId, target, '🔇 <b>كتم مؤقت</b>', `⏳ لمدة ${muteFor.label}`);
  }

  // الإعلان: كارت بصورة + النص + زرار واحد للتطبيق. لو الصورة اترفضت (البوت مش
  // أدمن أو الصورة مش مقبولة) ينزل نص بنفس الكابشن والزرار بدل ما الإعلان يضيع.
  const announce = raw.match(/^(?:اعلن|أعلن)\s+([\s\S]+)$/);
  if (announce) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    const caption = `📢 <b>إعلان</b>\n${escapeHtml(announce[1].trim().slice(0, 900))}`;
    const markup = { inline_keyboard: [[{ text: '🚀 افتح التطبيق', url: APP_URL }]] };
    const photo = await sendPhoto(env, chatId, bannerBytes('main'), caption, markup);
    const fallback = photo?.ok ? null : await sendMessage(env, chatId, caption, { reply_markup: markup });
    const mid = photo?.ok ? photo?.result?.message_id : fallback?.result?.message_id;
    if (mid) await pinMessage(env, chatId, mid);
    return { ok: true };
  }

  const titleSet = raw.match(/^لقبي\s+(.+)$/);
  if (titleSet) {
    const wanted = titleSet[1].trim().slice(0, 24);
    const bought = await buyItem(env, chatId, user.id, 'title');
    if (!bought.ok) return sendMessage(env, chatId, bought.text);
    await run(env, 'UPDATE members SET title = ? WHERE chat_id = ? AND user_id = ?', [wanted, chatId, user.id]);
    return sendMessage(env, chatId, `🎖 لقبك بقى «${escapeHtml(wanted)}».`);
  }

  // أوامر الإدارة بالمعنى: أي صيغة قريبة بتشتغل
  // القواعد الجاهزة: ٥ أنواع × ٨ قوانين، والأدمن بيعتمدها في ضغطة
  if (await handleRulesCommand(env, message, { raw, admin })) return true;

  // «الاوامر»: منيو بتسعة أقسام وزر «القسم اللي بعده ›»
  if (await handleOrdersCommand(env, message)) return true;

  const adminAction = strict?.action;
  // ٢٠٢٦-١٢-٢٨ · أمر إداري بصيغة مش مفهومة = رسالة توضيح، مش سكوت.
  if (!adminAction && admin) {
    const verb = adminVerbOf(stripWake(raw));
    if (verb && USAGE[verb]) {
      // «قفل» و«فتح» مالهمش أمر واحد: التوجيه بيقول الشكل العام مش اسم أمر تاني.
      const hint = verb === 'lock' || verb === 'unlock'
        ? `${verb === 'lock' ? 'قفل' : 'فتح'} + اسم الحاجة: الروابط · التوجيه · المعرفات · الكلام · الصور · الملصقات · التعديل`
        : USAGE[verb];
      return notifyAdmin(env, message, `الأمر مش واضح — اكتبه كده: <b>${escapeHtml(hint)}</b>`);
    }
  }
  // 2026-12-29 · محمد: «مسح انذاراته» — المشرف بيصفّر تحذيرات عضو، وبرد عليه لو مش متحدد.
  if (['مسح انذاراته', 'الغاء انذاراته', 'مسح تحذيراته', 'الغاء تحذيراته'].includes(raw)) {
    if (!admin) return notifyAdmin(env, message, V.notAdmin());
    const target = await adminTarget(env, message);
    if (!target) return notifyAdmin(env, message, 'اعملي رد على رسالة العضو واكتب «مسح انذاراته» — أو اكتب «مسح انذاراته @اليوزر».');
    const before = Number(await warningsFor(env, chatId, target.id).catch(() => 0)) || 0;
    await run(env, 'UPDATE members SET warnings = 0 WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
    await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
      chatId, user.id, 'clear_warnings', target.id, new Date().toISOString(),
    ]).catch(() => null);
    return sendMessage(env, chatId, `✅ مسحت إنذارات ${escapeHtml(displayName(target))} — كانت <b>${ar(before)}</b> وبقت <b>0</b>.`);
  }

  // 2026-12-29 · محمد: المشرفين اللي اترفعوا قبل كده أخدوا صلاحيات كاملة بالغلط.
  // «صلاحيات المشرفين» = عرض بس. «... الكل» أو «... @يوزر» = بيرجّعهم لل٤ صلاحيات.
  const RIGHTS_CMDS = ['صلاحيات المشرفين', 'ظبط المشرفين', 'مشرفين زيادة'];
  const rcmd = RIGHTS_CMDS.find((c) => raw === c || raw.startsWith(`${c} `));
  if (rcmd) {
    if (!isOwner(env, user.id)) return notifyAdmin(env, message, 'صلاحيات المشرفين لصاحب البوت بس.');
    if (!(await botCanRestrict(env, chatId, true))) {
      return notifyAdmin(env, message, 'محتاج أكون مشرف بصلاحية «إضافة مشرفين» عشان أظبط صلاحيات حد.');
    }
    const rest = raw.slice(rcmd.length).trim();
    const adminsRes = await call(env, 'getChatAdministrators', { chat_id: chatId }).catch(() => null);
    const adminList = Array.isArray(adminsRes?.result) ? adminsRes.result : [];
    // صلاحيات زيادة = أي حاجة غير الأربعة (حذف · تقييد · دعوة · تثبيت).
    const extraOf = (a) => Boolean(a.can_promote_members || a.can_change_info || a.can_manage_chat || a.can_manage_video_chats);
    const editable = adminList.filter((a) => a.status === 'administrator' && a.user && !a.user.is_bot && !isOwner(env, a.user.id));
    const over = editable.filter(extraOf);
    const ALL_WORDS = ['الكل', 'كلهم', 'جميعهم'];
    // الرد على رسالة المشرف كفاية لوحده — مش لازم يكتب @يوزر.
    if (!rest && !message.reply_to_message?.from) {
      if (!over.length) {
        return sendMessage(env, chatId, '✅ كل المشرفين صلاحياتهم على ال٤ بس: حذف رسائل · تقييد أعضاء · دعوة · تثبيت. مفيش حاجة تتظبط.');
      }
      const names = over.slice(0, 15).map((a) => escapeHtml(displayName(a.user))).join(' · ');
      const more = over.length > 15 ? ` (+${ar(over.length - 15)})` : '';
      return notifyAdmin(env, message, `⚠️ مشرفين صلاحياتهم زيادة عن ال٤: ${names}${more}\nعايز أرجّعهم لل٤؟ اكتب <b>«صلاحيات المشرفين الكل»</b> — أو <b>«صلاحيات المشرفين @اليوزر»</b> لو واحد بس.`);
    }
    let targets = [];
    if (ALL_WORDS.includes(rest)) {
      targets = over.map((a) => a.user);
      if (!targets.length) return sendMessage(env, chatId, '✅ كل المشرفين صلاحياتهم على ال٤ بس — مفيش حاجة اتغيّرت.');
    } else {
      const who = await adminTarget(env, message);
      if (!who) return notifyAdmin(env, message, 'مش لاقي العضو — رد على رسالته أو اكتب «صلاحيات المشرفين @اليوزر».');
      const isAdmin = editable.some((a) => String(a.user.id) === String(who.id));
      if (!isAdmin) return notifyAdmin(env, message, `${escapeHtml(displayName(who))} مش مشرف عادي أقدر أعدّله.`);
      targets = [who];
    }
    const fixed = [];
    const failed = [];
    for (const t of targets) {
      const res = await promoteMember(env, chatId, t.id, PROMOTE_RIGHTS);
      if (res?.ok) {
        fixed.push(displayName(t));
        await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
          chatId, user.id, 'fix_rights', t.id, new Date().toISOString(),
        ]).catch(() => {});
      } else {
        failed.push(`${displayName(t)} (${res?.description || 'رفض من تيليجرام'})`);
      }
    }
    const head = fixed.length
      ? `✅ ظبطت صلاحيات ${ar(fixed.length)} مشرف: ${fixed.map((x) => escapeHtml(x)).join(' · ')} — بقوا على ال٤ بس: حذف رسائل · تقييد أعضاء · دعوة · تثبيت.`
      : '⚠️ محصلش تغيير.';
    const tail = failed.length ? `\nوفشل مع: ${failed.map((x) => escapeHtml(x)).join(' · ')}` : '';
    return sendMessage(env, chatId, head + tail);
  }

  if (adminAction === 'warn') {
    if (!admin) return notifyAdmin(env, message, V.notAdmin());
    const who = message.reply_to_message?.from;
    if (!who) return { ok: true }; // مفيش هدف = سكوت
    const res = await warnMember(env, chatId, who, settings);
    return sendTargetCard(env, chatId, who, res.text, res.hit ? '' : `⚠️ التحذيرات: ${ar(res.warnings)} من ${ar(settings.warn_limit || 3)}`);
  }
  if (adminAction && ['mute', 'unmute', 'kick', 'ban', 'unban', 'promote', 'demote', 'pin', 'unpin'].includes(adminAction)) {
    if (!admin) return sendMessage(env, chatId, V.notAdmin());
    // 2026-12-29 · محمد: رفع وتنزيل المشرفين لصاحب البوت بس.
    if ((adminAction === 'promote' || adminAction === 'demote') && !isOwner(env, user.id)) {
      return notifyAdmin(env, message, 'رفع المشرفين وتنزيلهم لصاحب البوت بس.');
    }
    if (adminAction === 'pin' || adminAction === 'unpin') {
      const mid = message.reply_to_message?.message_id;
      // ٢٠٢٦-١٢-٢٨ · الأمر لوحده = سكوت (قرار محمد). أمر + كلمة زيادة من غير رد = توضيح.
      if (!mid) {
        const bare = /^(?:ثبت|تثبيت|شيل التثبيت|الغاء التثبيت|الغي التثبيت)$/.test(stripWake(raw).trim());
        if (bare) return { ok: true };
        return notifyAdmin(env, message, `التثبيت بالرد على الرسالة — اعملي رد على الرسالة واكتب <b>${adminAction === 'pin' ? 'ثبت' : 'شيل التثبيت'}</b>.`);
      }
      const res = adminAction === 'pin' ? await pinMessage(env, chatId, mid) : await unpinMessage(env, chatId, mid);
      // فشل التثبيت بيتبعت في الخاص لصاحب الأمر، مش في الجروب.
      if (!res?.ok) return notifyAdmin(env, message, adminFail(adminAction === 'pin' ? 'تثبيت' : 'شيل التثبيت', 'الرسالة', res));
      return sendMessage(env, chatId, adminAction === 'pin' ? '📌 ثبتّها.' : '📌 شلت التثبيت.');
    }
    const target = await adminTarget(env, message);
    if (!target) {
      const asked = (messageText(message).match(/@([A-Za-z0-9_]{4,32})/) || [])[1];
      // 2026-12-28 · لو مفيش هدف ولا يوزرنيم: سكوت تام (قرار محمد).
      if (!asked) return { ok: true };
      // لو فيه يوزرنيم صريح ومش لاقينه: بنقول لصاحب الأمر في الخاص بدل السكوت —
      // السكوت هنا بيخلي الأدمن يفتكر البوت باظ. الجروب نفسه مش بيشوف حاجة.
      return notifyAdmin(env, message, `مش لاقي <b>@${escapeHtml(asked)}</b> — اعملي رد على رسالة منه واكتب الأمر، أو ابعت الآيدي.`);
    }
    // 2026-12-31 · قرار main: ممنوع أي أمر تقييد على مشرف أو صاحب الجروب.
    // الصلاحية من تيليجرام وقت التنفيذ، والرفض بيتقال صريح بدل ما ينفّذ بصمت.
    if (['mute', 'kick', 'ban', 'demote'].includes(adminAction)) {
      const targetRole = await liveRole(env, chatId, target.id).catch(() => 'unknown');
      if (targetRole === 'creator' || targetRole === 'admin') {
        // أول قرار كتم/تقييد حقيقي في الجروب بيتسجل مرة واحدة — إثبات حي لما يحصل.
        run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING', [
          `mutelog:${chatId}`,
          JSON.stringify({ at: new Date().toISOString(), chat: chatId, target: target.id, role: targetRole, action: `refused_${adminAction}`, by: user.id }),
          new Date().toISOString(),
        ]).catch(() => null);
        const verb = { mute: 'كتم', kick: 'طرد', ban: 'حظر', demote: 'تنزيل' }[adminAction];
        const rank = targetRole === 'creator' ? 'صاحب الجروب' : 'مشرف';
        return sendMessage(env, chatId, `⛔ مفيش ${verb} على ${rank} — <b>${escapeHtml(displayName(target))}</b> ${rank} في «${escapeHtml(message.chat?.title || 'الجروب')}».\nلو لازم تنزّله من المشرفية، ده لصاحب البوت بس، وبعدها الأمر هينفّذ.`);
      }
    }
    if (!(await botCanRestrict(env, chatId, adminAction === 'promote' || adminAction === 'demote'))) {
      return notifyAdmin(env, message, BOT_NOT_ADMIN);
    }
    if (target.id === message.from?.id) return sendMessage(env, chatId, 'متقدرش تعمل كده في نفسك 🙂');
    if (target.is_bot && adminAction === 'promote') return sendMessage(env, chatId, 'البوتات مش بتترفع مشرف من هنا.');
    let res;
    if (adminAction === 'mute') res = await mute(env, chatId, target.id, 'delete');
    else if (adminAction === 'unmute') res = await unmute(env, chatId, target.id);
    else if (adminAction === 'kick') res = await kickMember(env, chatId, target.id);
    else if (adminAction === 'ban') res = await banMember(env, chatId, target.id);
    else if (adminAction === 'unban') res = await unbanMember(env, chatId, target.id);
    else if (adminAction === 'promote') {
      // 2026-12-30 · محمد: «هو عضو فيها أصلاً» — جدولنا مش دليل. بنسأل تيليجرام نفسه
      // قبل الترقية، ولو رد إنه مش مشارك بنبعت لينك دعوة بدل خطأ خام.
      const live = await call(env, 'getChatMember', { chat_id: chatId, user_id: Number(target.id) }).catch(() => null);
      const st = String(live?.result?.status || '');
      if (live && (!live.ok || ['left', 'kicked'].includes(st))) {
        const title = await chatTitleOf(env, chatId);
        const link = await inviteLinkFor(env, chatId);
        const reason = live.ok ? `حالة العضوية عند تيليجرام: ${st}` : `تيليجرام: ${live.error || 'مش لاقي العضو'}`;
        const tail = link ? `\n\nابعتله اللينك ده يدخل بيه، وبعدها ارفعه:\n${link}` : '\n\nومقدرتش أعملك لينك — اتأكد إني أدمن وعندي صلاحية «دعوة أعضاء».';
        return notifyAdmin(env, message, `❌ رفع مشرف فشل: ${escapeHtml(displayName(target))}\nالسبب: مش عضو${title ? ` في «${escapeHtml(title)}»` : ''} — ${reason}.${tail}`);
      }
      res = await promoteMember(env, chatId, target.id, PROMOTE_RIGHTS);
    }
    else res = await demoteMember(env, chatId, target.id);
    // ٢٠٢٦-١٢-٢٨ · السجل بيتكتب وقت التنفيذ كمان، عشان «الغاء كتم @يوزر» يلاقيه بعدين.
    await rememberUser(env, { id: target.id, username: target.username, first_name: target.first_name }, `cmd:${adminAction}`);
    const label = { mute: 'كتم', unmute: 'الغاء كتم', kick: 'طرد', ban: 'حظر', unban: 'الغاء حظر', promote: 'رفع مشرف', demote: 'تنزيل مشرف' }[adminAction];
    // فشل التنفيذ بيتبعت في الخاص لصاحب الأمر — الجروب مش مكانه.
    if (!res?.ok) {
      const title = await chatTitleOf(env, chatId);
      const needsInvite = /CHAT_ADMIN_INVITE_REQUIRED|USER_NOT_PARTICIPANT/i.test(String(res?.error || ''));
      if (needsInvite && adminAction === 'promote') {
        const link = await inviteLinkFor(env, chatId);
        const tail = link
          ? `\n\nابعتله اللينك ده يدخل بيه، وبعدها ارفعه:\n${link}`
          : '\n\nومقدرتش أعملك لينك — اتأكد إني أدمن وعندي صلاحية «دعوة أعضاء».';
        return notifyAdmin(env, message, adminFail(label, displayName(target), res, title) + tail);
      }
      return notifyAdmin(env, message, adminFail(label, displayName(target), res, title));
    }
    await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
      chatId, user.id, adminAction, target.id, new Date().toISOString(),
    ]).catch(() => {});
    // السبب اللي المشرف كتبه جنب الأمر — بيظهر في «برنت».
    if (strict?.reason) await recordReason(env, { chatId, actor: user.id, target: target.id, action: adminAction, reason: strict.reason }).catch(() => {});
    const detail = {
      mute: '🔇 حالته: مكتوم',
      unmute: '🔊 حالته: يقدر يتكلم',
      kick: '🚪 حالته: خرج من الجروب',
      ban: '⛔ حالته: محظور',
      unban: '✅ حالته: الحظر اتشال',
      promote: '🛡 حالته: مشرف',
      demote: '👤 حالته: عضو عادي',
    }[adminAction];
    // 2026-12-31 · قرار محمد: كل تقييد بيطلع بسطر واحد واضح في الجروب —
    // عمل إيه، على مين، مين طلبه، وكلمة التراجع. غلطة تبان وتترجع برسالة واحدة.
    const undo = {
      mute: 'الغاء كتم',
      unmute: 'كتم',
      ban: 'الغاء حظر',
      unban: 'حظر',
      kick: 'مفيش تراجع — محتاج لينك دعوة جديد',
      promote: 'تنزيل مشرف',
      demote: 'رفع مشرف',
    }[adminAction];
    const visible = `${detail}\n👤 طلبه: ${escapeHtml(displayName(user))}\n↩️ للتراجع: ${undo}`;
    return sendTargetCard(env, chatId, target, `✅ <b>${label}</b>`, visible);
  }

  // كلمة مزدوجة المعنى لوحدها («رفع»، «شيل»، «فك»…): بنسأل، ومفيش تنفيذ.
  const vague = ambiguousAdminWord(raw);
  if (vague) {
    if (!admin) return false;
    const who = message.reply_to_message?.from;
    const on = who ? ` على ${escapeHtml(displayName(who))}` : '';
    const opts = vague.options.map((o) => `«${o}»`).join(' ولا ');
    return sendMessage(env, chatId, `«${vague.word}» لوحدها مش واضحة${on} — ${opts}؟ اكتب الأمر كامل، ومفيش حاجة هتتنفّذ غير لما توضّح.`);
  }

  // 2026-12-30 · محمد: «منشن الكل» هو الاسم اللي الناس بتقوله.
  if (raw === 'تاك للكل' || raw === 'تاج للكل' || raw === '@all' || raw === 'تاك' || raw === 'منشن الكل' || raw === 'منشن للكل' || raw === 'منشن') {
    return tagAll(env, message, settings, admin);
  }

  // 2026-12-29 · محمد: «همس»/«همسة» لوحدها أمر معروف وردّه صفر رسايل في الجروب.
  // stripWake: «يا بوت همس» نفس الأمر، والنداء بيتشال الأول.
  if (/^(?:همس|همسه|اهمس|اهمسه)(?:\s|$)/.test(stripWake(raw))) {
    return startWhisper(env, message, settings);
  }

  // اختصارات حرف واحد: «ه» = همسة و«ص» = صارحني — بشرط إنها رد على رسالة عضو.
  // حرف لوحده في الكلام العادي مش أمر، وبيعدي عادي.
  const single = normalise(messageText(message)).replace(/\s+/g, '');
  if ((single === 'ه' || single === 'ص') && message.reply_to_message?.from) {
    const target = message.reply_to_message.from;
    if (target.is_bot) return false;
    if (single === 'ه') return whisperShortcut(env, message, settings);
    return startConfess(env, message, settings);
  }

  const mediaMatch = raw.match(/^(?:اغنيه|اغنية|أغنية|فيديو|بحث|اسم)\s+(.+)$/);
  if (mediaMatch) {
    const found = await findMedia(mediaMatch[1]);
    if (!found) return sendMessage(env, chatId, `معلش، مش لاقي حاجة اسمها «${escapeHtml(mediaMatch[1])}». جرّب تكتب الاسم صح أو بالإنجليزي.`);
    const mins = duration(found.ms);
    const caption =
      `${found.kind === 'song' ? '🎵' : '🎬'} <b>${escapeHtml(found.title)}</b>\n` +
      (found.artist ? `👤 ${escapeHtml(found.artist)}\n` : '') +
      (found.album ? `💿 ${escapeHtml(found.album)}\n` : '') +
      (mins ? `⏱ ${mins}\n` : '') +
      '\n<i>اللينك تحت — البوت مش بينزّل ملفات.</i>';
    const markup = found.url ? { inline_keyboard: [[{ text: '▶️ افتح اللينك', url: found.url }]] } : undefined;
    if (found.thumb) return sendPhoto(env, chatId, found.thumb, caption, markup);
    return sendMessage(env, chatId, caption, { reply_markup: markup });
  }

  // 2026-12-29 · محمد: «اسمي ايه» لوحدها في الجروب كانت بتسكت (كانت بترد بالمنشن بس).
  if (['اسمي ايه', 'اسمى ايه', 'اسمي ايه؟', 'مين انا'].includes(raw)) {
    const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    const pts = row ? ` · ${ar(row.points || 0)} نقطة` : '';
    return sendMessage(env, chatId, `اسمك <b>${escapeHtml(displayName(user))}</b>${pts}`);
  }

  // 2026-12-29 · محمد: «مستواي» كانت في السجل من غير معالج — بقت نفس «نقاطي».
  if (raw === 'نقاطي' || raw === 'مستواي') {
    const row = await first(env, 'SELECT points, reputation, title FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    const rank = rankLine(row?.points || 0);
    const title = row?.title ? `\n🎖 لقبك: ${escapeHtml(row.title)}` : '';
    return sendMessage(env, chatId, `${displayName(user)}: ${ar(row?.points || 0)} نقطة · سمعة ${ar(row?.reputation || 0)}\n${rank}${title}`);
  }

  // 2026-12-28 · طلب محمد: أي عضو يكتب «رتبتي» البوت يقوله رتبته في الجروب.
  if (cmd === 'رتبتي' || cmd === 'رتبتى' || cmd === 'rank' || cmd === 'my rank') {
    return sendMyRank(env, chatId, user);
  }

  // 2026-12-28 · طلب محمد: أدمن يكتب «مسح ١٠٠» يمسح آخر ١٠٠ رسالة على طول.
  const purgeText = toLatinDigits(cmdText).replace(/\s+/g, ' ');
  const purgeMatch = purgeText.match(/^(?:مسح|امسح|احذف) (?:رسايل |رسائل |الرسايل )?(\d{1,5})$/);
  if (purgeMatch) {
    if (!(await canPurge(env, chatId, user.id))) {
      return sendMessage(env, chatId, pick(PURGE_LINES.denied)(escapeHtml(displayName(user))));
    }
    const n = Number(purgeMatch[1]);
    if (!n) return sendMessage(env, chatId, 'اكتب رقم صحيح: مسح 100');
    if (n > MAX_PURGE) return sendMessage(env, chatId, `أكبر عدد في مرة واحدة ${ar(MAX_PURGE)} رسالة.`);
    if (n >= CONFIRM_FROM) {
      return sendMessage(env, chatId, `⚠️ هتمسح آخر <b>${ar(n)}</b> رسالة في الجروب، ومفيش رجوع.\nمتأكد؟`, {
        reply_markup: {
          inline_keyboard: [[
            { text: `✅ أيوه امسح ${ar(n)}`, callback_data: `purge:ok:${n}` },
            { text: '✖️ لا بلاش', callback_data: 'purge:no' },
          ]],
        },
      });
    }
    return runPurge(env, chatId, n, user);
  }

  // 2026-12-28 · «يوت <اسم أو لينك>» — شغال في الجروب وفي الخاص بنفس الكود.
  if (/^(?:يوت|yoot|song)(?:\s+\S|$)/.test(messageText(message).trim())) {
    return handleSongCommand(env, message, chatId, user, ctx);
  }

  if (raw === 'توب') {
    if (!settings.points?.enabled) return { ok: true };
    const rows = await topMembers(env, chatId, 10);
    if (!rows.length) return sendMessage(env, chatId, V.noPoints());
    const lines = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || r.username || 'لاعب')} : ${ar(r.points)}`);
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

  // ٢٠٢٦-١٢-٢٩ · أوامر الأعضاء (رسائلي · تفاعلي · احصائياتي · معلوماته · المجموعه · نشاط الجروب · سمعتي · الاختصارات)
  // ٢٠٢٦-١٢-٢٩ · ألعاب دارك السريعة: النرد · روليت · الخيل · الرياضيات · العكس · مفرد وجمع · المختلف · رتب · الذاكرة
  if (await handleFastGames(env, message, { raw })) return { ok: true };
  if (await handleCelebCommand(env, message, { raw })) return { ok: true };
  if (await handleRiddleCommand(env, message, { raw })) return { ok: true };
  if (await handleDeenCommand(env, message, { raw })) return { ok: true };
  if (await handleBoardGames(env, message, { raw })) return { ok: true };
  if (await handleInfoQuiz(env, message, { raw })) return { ok: true };
  if (await handleWordleCommand(env, message, { raw })) return { ok: true };
  if (await handleMillionCommand(env, message, { raw })) return { ok: true };
  if (await handleStudy(env, message, { raw })) return { ok: true };
  if (await handleKhatma(env, message, { raw })) return { ok: true };
  if (await handleTasbeeh(env, message, { raw })) return { ok: true };
  if (await handleRadio(env, message, { raw })) return { ok: true };
  // توب الجروبات: ترتيب الجروبات بمجموع نقاط أعضائها.
  if (['توب الجروبات', 'توب الجروبات العام', 'ترتيب الجروبات'].includes(raw)) return groupsTop(env, message);

  if (await handleMemberStats(env, message, { raw })) return { ok: true };

  if (raw === 'ايدي' || raw === 'معلوماتي') {
    const row = await first(env, 'SELECT points, reputation, warnings FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    const likes = await likeCount(env, chatId, user.id).catch(() => 0);
    return sendMessage(
      env,
      chatId,
      `<b>${escapeHtml(displayName(user))}</b>\nمعرف: <code>${user.id}</code>\nنقط: ${ar(row?.points || 0)}\nسمعة: ${ar(row?.reputation || 0)}\nإنذارات: ${ar(row?.warnings || 0)}\n❤️ لايكات: ${ar(likes)}`,
      { reply_markup: { inline_keyboard: [[{ text: '❤️ لايك', callback_data: `wl:${chatId}:${user.id}` }]] } },
    );
  }

  // أوامر الخاص اللي ملهاش معنى في الجروب: مفيش سكوت — بنقول للمستخدم يفتح الخاص.
  if (DM_ONLY.has(raw)) {
    return sendMessage(
      env,
      chatId,
      'الأمر ده في الخاص يا معلم — افتح البوت في الخاص وأنا أوريك كل حاجة 👇',
      { reply_markup: { inline_keyboard: [[{ text: 'افتح البوت في الخاص', url: 'https://t.me/HamyGroupBot?start=menu' }]] } },
    );
  }
  return null;
}

// ---------------- tag all ----------------

// 2026-12-30 · محمد: «منشن الكل» — ١٠٠ منشن في الرسالة (حد تيليجرام ٤٠٩٦ حرف)،
// وبمعدل آمن (١٥ رسالة في الدقيقة عبر الكرون) عشان الجروب مايتحظرش.
const TAG_PER_MESSAGE = 100;
const TAG_MAX_CHARS = 3800;
const TAG_PER_TICK = 15;
const TAG_START_RATE = 8;
const TAG_MIN_BURST = 4;
const TAG_PARALLEL = 8;
const TAG_MAX_RATE = 20;
const TAG_JOB_TTL_MS = 30 * 60 * 1000;

const tagJobKey = (chatId) => `tagjob:${chatId}`;

async function readTagJob(env, chatId) {
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [tagJobKey(chatId)]).catch(() => null);
  if (!row?.value) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

async function writeTagJob(env, chatId, job) {
  return run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    tagJobKey(chatId), JSON.stringify(job), new Date().toISOString(),
  ]).catch(() => null);
}

/** منشن حقيقي بالآيدي (مش @username) — أغلب الأعضاء من غير يوزرنيم. */
const mentionOf = (m) => `<a href="tg://user?id=${Number(m.user_id)}">${escapeHtml(String(m.first_name || 'عضو').slice(0, 32))}</a>`;

export async function tagAll(env, message, settings, admin) {
  const chatId = message.chat.id;
  if (!admin) return sendMessage(env, chatId, V.notAdmin());
  // مفيش تنفيذ تلقائي ومفيش تشغيلين ورا بعض: لو فيه منشن شغال، بنرفض.
  const running = await readTagJob(env, chatId);
  if (running && Date.now() - Number(running.started_at || 0) < TAG_JOB_TTL_MS) {
    return sendMessage(env, chatId, `فيه منشن شغال دلوقتي (${ar(running.sent || 0)} من ${ar(running.total || 0)}). استنى يخلص.`);
  }
  const members = await all(
    env,
    'SELECT user_id, first_name FROM members WHERE chat_id = ? AND user_id > 0 ORDER BY last_seen DESC LIMIT 5000',
    [chatId],
  ).catch(() => []);
  const list = (members || []).filter((m) => Number(m.user_id) > 0);
  if (!list.length) return sendMessage(env, chatId, V.tagNoMembers());
  const text = (messageText(message).split(/\s+/).slice(2).join(' ') || 'منشن للكل').trim().slice(0, 300);
  // بنقسّم على عدد المنشن وطول النص مع بعض — الرسالة لازم تفضل تحت ٤٠٩٦ حرف.
  // تيليجرام بيعدّ النص الظاهر بس (مش ماركب HTML)، فالميزانية بأطوال الأسماء.
  const chunks = [];
  let cur = [];
  let chars = escapeHtml(text).length + 2;
  for (const m of list) {
    const visible = String(m.first_name || 'عضو').slice(0, 32).length + 1;
    if (cur.length && (cur.length >= TAG_PER_MESSAGE || chars + visible > TAG_MAX_CHARS)) {
      chunks.push(cur);
      cur = [];
      chars = escapeHtml(text).length + 2;
    }
    cur.push(m);
    chars += visible;
  }
  if (cur.length) chunks.push(cur);
  await run(env, 'DELETE FROM tag_queue WHERE chat_id = ?', [chatId]).catch(() => null);
  for (const chunk of chunks) {
    await run(env, 'INSERT INTO tag_queue (chat_id, text, created_at) VALUES (?, ?, ?)', [
      chatId,
      `${escapeHtml(text)}\n${chunk.map(mentionOf).join(' ')}`,
      new Date().toISOString(),
    ]);
  }
  const progress = await sendMessage(env, chatId, `📣 اتعمل منشن لـ٠ من ${ar(list.length)}`).catch(() => null);
  await writeTagJob(env, chatId, {
    total: list.length,
    sent: 0,
    messages: chunks.length,
    done_messages: 0,
    progress_mid: progress?.result?.message_id || null,
    started_at: Date.now(),
  });
  return sendMessage(env, chatId, V.tagQueued(chunks.length, list.length));
}

/**
 * الكرون بينفّذ الدفعات: ١٥ رسالة في الدقيقة (تيليجرام بيسمح ~٢٠).
 * كل ٥ رسايل بيعدّل رسالة واحدة فيها التقدم — مش رسالة لكل دفعة.
 */
export async function drainTagQueue(env) {
  // 2026-12-30 · محمد: عايز المنشن في ثانية. بنبعت على دفعات متوازية (٨ في نفس اللحظة)،
  // ونزوّد الدفعة مع كل دورة نضيفة لحد ٢٠. أول 429 = نصّف الدفعة، استنى retry_after بالظبط،
  // وكمّل من نفس المكان (الطابور في D1 مش بيتمسح غير بعد نجاح الإرسال).
  const jobs = await all(env, "SELECT key, value FROM state WHERE key >= 'tagjob:' AND key < 'tagjob;' LIMIT 5", []).catch(() => []);
  const jobByChat = new Map();
  for (const j of jobs) {
    try { jobByChat.set(String(j.key).slice(7), JSON.parse(j.value)); } catch { /* سطر بايظ */ }
  }
  const now = Date.now();
  const ready = [...jobByChat.entries()].filter(([, j]) => !j.next_at || now >= Number(j.next_at));
  if (jobByChat.size && !ready.length) return 0;
  const burst = ready.length
    ? Math.max(TAG_MIN_BURST, Math.min(TAG_MAX_RATE, Math.max(...ready.map(([, j]) => Number(j.rate || TAG_START_RATE)))))
    : TAG_START_RATE;
  const rows = await all(env, 'SELECT id, chat_id, text FROM tag_queue ORDER BY id LIMIT ?', [burst]).catch(() => []);
  if (!rows.length) return 0;
  const byChat = new Map();
  let limited = false;
  for (let i = 0; i < rows.length; i += TAG_PARALLEL) {
    const slice = rows.slice(i, i + TAG_PARALLEL);
    const results = await Promise.all(slice.map((row) => sendMessage(env, row.chat_id, row.text, { disable_web_page_preview: true }).catch(() => null)));
    for (let k = 0; k < slice.length; k += 1) {
      const row = slice[k];
      const sent = results[k];
      if (sent?.code === 429 || sent?.retry_after) {
        const job = byChat.get(row.chat_id) || jobByChat.get(String(row.chat_id)) || (await readTagJob(env, row.chat_id));
        if (job) {
          job.rate = Math.max(TAG_MIN_BURST, Math.floor(Number(job.rate || TAG_START_RATE) / 2));
          job.next_at = Date.now() + Number(sent.retry_after || 30) * 1000;
          job.hits_429 = Number(job.hits_429 || 0) + 1;
          await writeTagJob(env, row.chat_id, job);
        }
        limited = true;
        break;
      }
      if (!sent?.ok) continue; // رسالة مرفوضة — منكملش ونكمل
      await run(env, 'DELETE FROM tag_queue WHERE id = ?', [row.id]).catch(() => null);
      const job = byChat.get(row.chat_id) || (await readTagJob(env, row.chat_id));
      if (!job) continue;
      const count = (String(row.text).match(/tg:\/\/user\?id=/g) || []).length;
      job.sent = Number(job.sent || 0) + count;
      job.done_messages = Number(job.done_messages || 0) + 1;
      job.rate = Math.min(TAG_MAX_RATE, Number(job.rate || TAG_START_RATE) + 4);
      job.next_at = 0;
      byChat.set(row.chat_id, job);
      if (job.progress_mid && job.done_messages % 5 === 0) {
        await editMessage(env, row.chat_id, job.progress_mid, `📣 اتعمل منشن لـ${ar(Math.min(job.sent, job.total))} من ${ar(job.total)}`).catch(() => null);
      }
      await writeTagJob(env, row.chat_id, job);
    }
    if (limited) break;
  }
  for (const [chatId, job] of byChat) {
    const left = await first(env, 'SELECT COUNT(*) AS n FROM tag_queue WHERE chat_id = ?', [chatId]).catch(() => null);
    if (!Number(left?.n || 0)) {
      if (job.progress_mid) {
        await editMessage(env, chatId, job.progress_mid, `✅ خلص: اتعمل منشن لـ${ar(job.total)} عضو في ${ar(job.done_messages)} رسالة.`).catch(() => null);
      }
      await run(env, 'DELETE FROM state WHERE key = ?', [tagJobKey(chatId)]).catch(() => null);
    }
  }
  return rows.length;
}

// ---------------- whispers ----------------

// رسالة حالة مقفولة: مش بتتكرر لنفس الجروب خلال دقيقة (منع ثلاث رسايل ورا بعض).
// الحارس في D1 مش في ذاكرة الـisolate — إعادة تشغيل أو isolate تاني ما بيعيدوش الرسالة.
const ONCE_TTL_MS = 60000;
async function sendOnce(env, chatId, key, text) {
  const k = `once:${chatId}:${key}`;
  if (await seenRecently(env, k, ONCE_TTL_MS)) return { ok: true, skipped: true };
  await markSeen(env, k).catch(() => {});
  return sendMessage(env, chatId, text);
}

const DRAFT = '';

const newWhisperId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** نص الهمسة اللي في نفس الرسالة (بعد كلمة التشغيل)، من غير أي حاجة من الرسالة المردود عليها. */
function inlineWhisperBody(message) {
  // 2026-12-29 · «يا بوت همس ازيك» لازم يبقى همسة — النداء بيتشال قبل التحليل.
  const raw = stripWake(messageText(message)).trim();
  const norm = normalise(raw).replace(/\s+/g, ' ').trim();
  // 2026-12-29 · «همس» لوحدها = مفيش نص ⇒ خانة كتابة، مش همسة اسمها «همس».
  if (['ه', 'همس', 'همسه', 'همسة', 'اهمس', 'اهمسه'].includes(norm)) return '';
  const rest = raw.match(/^(?:همس|همسة|همسه|اهمس|اهمسه)\s+([\s\S]+)$/);
  return rest ? rest[1].trim() : raw;
}


// ٢٠٢٦-١٢-٢٩ · طلب محمد: الهمسة توصل لصاحبها **لما تتبعت** (من غير ما يدوس زرار)،
// وصاحب البوت يشوف كل الهمسات. لو الخاص مقفول، بنرجع لكارت «افتح الهمسة» القديم.
const WHISPER_OWNER = 8368500979;

// 2026-12-29 · محمد: الهمسة بقت إعلان في الجروب — لازم تبقى خاصة فعليًا.
// الخاص للمستقبِل + نسخة لصاحب البوت، وصفر حاجة في الجروب.
async function deliverWhisper(env, row) {
  // 2026-12-29 · محمد: زي ويندا — رسالة في الجروب **من غير النص**، والنص ورا زرار.
  const fromName = String(row.from_name || row.from_id || 'حد');
  const msg = await sendMessage(
    env,
    row.chat_id,
    `🔒 <b>همسة لـ ${escapeHtml(row.to_name || 'العضو')}</b>\nمن ${escapeHtml(fromName)}`,
    { reply_markup: { inline_keyboard: [[{ text: '👁 رؤية الهمسة', callback_data: `wh:${row.id}` }]] } },
  ).catch(() => null);
  if (msg?.ok) await run(env, 'UPDATE whispers SET opened_at = ? WHERE id = ?', [new Date().toISOString(), row.id]).catch(() => null);
  return { ok: Boolean(msg?.ok) };
}


/**
 * بداية همسة من رسالة في الجروب: مفيش أي رسالة في الجروب خالص.
 * المرسل إليه هو صاحب الرسالة المردود عليها بس — والنص بييجي من رسالة المُرسل نفسه،
 * إما في نفس الرسالة بعد الكلمة، أو في الخاص لما البوت يسأله.
 */
/** رسالة للباعث: الخاص أولًا، ولو مقفول ⇒ رسالة في الجروب بتتشال بعد ٣٠ ثانية. */
async function dmOrTemp(env, chatId, userId, text) {
  const dm = await sendMessage(env, userId, text).catch(() => ({ ok: false }));
  if (dm?.ok) return dm;
  const msg = await sendMessage(env, chatId, text, { reply_markup: { inline_keyboard: [] } }).catch(() => null);
  if (msg?.ok && msg.result?.message_id) {
    await run(env, 'INSERT OR REPLACE INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
      `wdel:${chatId}:${msg.result.message_id}`, String(Date.now() + 30000), new Date().toISOString(),
    ]).catch(() => null);
  }
  return msg || { ok: false };
}

export async function beginWhisper(env, message, settings) {
  const chatId = message.chat.id;
  if (!settings.whisper?.enabled) return sendOnce(env, chatId, 'whisper-off', G.whisperOff());
  let target = message.reply_to_message?.from;
  // 2026-12-29 · محمد: «همس @username النص» كمان من غير رد.
  if (!target) {
    const uname = (String(messageText(message) || '').match(/@([A-Za-z0-9_]{4,32})/) || [])[1];
    if (uname) {
      const row = await first(env, 'SELECT user_id, first_name, username FROM known_users WHERE lower(username) = lower(?) LIMIT 1', [uname]).catch(() => null);
      if (row?.user_id) target = { id: row.user_id, first_name: row.first_name || uname, username: row.username || uname };
    }
  }
  // 2026-12-29 · محمد: «همس» لوحدها = صفر رسايل في الجروب. التعليمات في الخاص بس،
  // ولو الخاص مقفول بنسكت — مفيش رسالة مؤقتة في الجروب.
  // 2026-12-30 · طلب محمد: صاحب البوت وقارئ الهمسات بس، لو كتبوا «همسه» لوحدها،
  // بيوصلهم سطر واحد في الخاص يدلّهم على أمر القراءة. الجروب بيفضل ساكت زي ما هو.
  if (!target) {
    if (canReadWhispers(env, message.from.id)) {
      // 2026-12-30 · زرار ثابت في الجروب (مرة واحدة) + سطر في الخاص — الجروب مش بيتحوّل لساحة رسايل.
      const { ensureWhisperButton } = await import('./whisper-admin.js');
      await ensureWhisperButton(env, chatId, message.from.id).catch(() => null);
      return sendMessage(env, message.from.id, 'عايز همسات الجروب؟ دوس على زرار «📜 الهمسات» اللي في الجروب، أو اكتب: الهمسات').catch(() => ({ ok: true, silent: true }));
    }
    return sendMessage(env, message.from.id, 'رد على رسالة الشخص واكتب «همس النص»، أو اكتب «همس @اليوزر النص».').catch(() => ({ ok: true, silent: true }));
  }
  if (target.id === message.from.id) return dmOrTemp(env, chatId, message.from.id, 'بتحوّل همسة لنفسك؟ 😅');
  const inline = inlineWhisperBody(message);
  const name = displayName(target);
  // تيليجرام ممكن يبعت نفس التحديث مرتين — مسودة واحدة بس في النافذة دي.
  const recent = await first(
    env,
    'SELECT id FROM whispers WHERE from_id = ? AND chat_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1',
    [message.from.id, chatId, new Date(Date.now() - 15000).toISOString()],
  );
  if (recent) return { ok: true, duplicate: true };
  const id = newWhisperId();
  await run(
    env,
    'INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, chatId, message.from.id, target.id, inline || DRAFT, name, new Date().toISOString()],
  );
  if (!inline) {
    // 2026-12-29 · محمد: مفيش خانة كتابة في الجروب خالص — أي خانة = رسالة بتظهر للكل.
    // الحل: زرار URL بيفتح شات البوت في الخاص بتوكن قصير، والكتابة بتحصل في الخاص بس.
    const token = `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    const botUser = String(env.BOT_USERNAME || 'HamyGroupBot');
    const sentPrompt = await sendMessage(env, chatId, `🔒 <b>همسة لـ ${escapeHtml(name)}</b>`, {
      reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true },
      reply_markup: { inline_keyboard: [[{ text: '✍️ اهمس هنا', url: `https://t.me/${botUser}?start=whisper_${token}` }]] },
    }).catch(() => null);
    // بنخزّن آيدي رسالة الزرار كمان: بتتمسح أول ما العضو يدوس (الجروب يفضل نضيف).
    const payload = JSON.stringify({
      chat: chatId, from: message.from.id, to: target.id, to_name: name, id,
      mid: sentPrompt?.result?.message_id || null, exp: Date.now() + 10 * 60 * 1000,
    });
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [`wtok:${token}`, payload, new Date().toISOString()]).catch(() => null);
    return sentPrompt;
  }
  {
    const row = { id, chat_id: chatId, from_id: message.from.id, to_id: target.id, body: inline, to_name: name, from_name: displayName(message.from) };
    // 2026-12-31 · «همس النص» معناها إن النص مكتوب في الجروب نفسه — لو مااتمسحش، الجروب كله شافه
    // (عضو قال حرفيًا «يابني جميع الجروب شاف»). بنمسح رسالة المُرسل فورًا، ولو مقدرناش ننبهه في الخاص.
    const gone = await deleteMessage(env, chatId, message.message_id).catch(() => ({ ok: false }));
    if (!gone?.ok) {
      await sendMessage(
        env,
        message.from.id,
        '⚠️ النص اللي كتبته فضل ظاهر في الجروب — امسحه بنفسك. وفي المرة الجاية اكتب «همس» لوحدها من غير النص، وأنا هطلبه منك في الخاص.',
      ).catch(() => null);
    }
    return deliverWhisper(env, row);
  }
  // 2026-12-28 · بدل ما نبعته للخاص: force_reply في نفس الجروب — تليجرام بيفتح
  // له خانة كتابة فورًا، والرد بيوصل مربوط بالبرومبت.
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    `wpend:${chatId}:${message.from.id}`, id, new Date().toISOString(),
  ]).catch(() => {});
  return sendMessage(env, chatId, `✍️ <b>اكتب همستك</b>\n\nاكتبها في الخانة اللي فتحتلك تحت.`, {
    reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true },
    reply_markup: { force_reply: true, selective: true, input_field_placeholder: 'اكتب الهمسة…' },
  });
  return { ok: true };
}

/**
 * 2026-12-29 · محمد: «همس» مابتبعتش في الشات — الكتابة بتحصل في الخاص.
 * ١) /start whisper_<token> ⇒ البوت يطلب النص في الخاص.
 * ٢) النص في الخاص ⇒ كارت الهمسة في الجروب (من غير النص) + «تم ✓» في الخاص.
 */
export async function handleWhisperDm(env, message) {
  const uid = message?.from?.id;
  if (!uid) return false;
  const text = String(messageText(message) || '').trim();
  const started = text.match(/^\/start(?:@\w+)?\s+whisper_([A-Za-z0-9]+)/);
  if (started) {
    const token = started[1];
    const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`wtok:${token}`]).catch(() => null);
    const info = row?.value ? safeJson(row.value) : null;
    if (!info || Number(info.exp) < Date.now() || Number(info.from) !== Number(uid)) {
      await sendMessage(env, uid, 'الهمسة دي انتهت — اعمل همسة جديدة من الجروب.').catch(() => null);
      return true;
    }
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [`wtokpend:${uid}`, token, new Date().toISOString()]).catch(() => null);
    // أسرع رد أولًا (الخاص)، وبعده مسح رسالة الزرار من الجروب.
    await sendMessage(env, uid, `اكتب همستك لـ ${escapeHtml(info.to_name || 'العضو')}`).catch(() => null);
    if (info.mid) await deleteMessage(env, info.chat, info.mid).catch(() => null);
    return true;
  }
  const pend = await first(env, 'SELECT value FROM state WHERE key = ?', [`wtokpend:${uid}`]).catch(() => null);
  if (!pend?.value) return false;
  await run(env, 'DELETE FROM state WHERE key = ?', [`wtokpend:${uid}`]).catch(() => null);
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`wtok:${pend.value}`]).catch(() => null);
  const info = row?.value ? safeJson(row.value) : null;
  const body = text.slice(0, 1000);
  if (!info || !body || Number(info.exp) < Date.now() || Number(info.from) !== Number(uid)) {
    await run(env, 'DELETE FROM state WHERE key = ?', [`wtok:${pend.value}`]).catch(() => null);
    await sendMessage(env, uid, 'الهمسة دي انتهت — اعمل همسة جديدة من الجروب.').catch(() => null);
    return true;
  }
  await run(env, 'DELETE FROM state WHERE key = ?', [`wtok:${pend.value}`]).catch(() => null);
  await run(env, 'UPDATE whispers SET body = ? WHERE id = ?', [body, info.id]).catch(() => null);
  await deliverWhisper(env, { id: info.id, chat_id: info.chat, from_id: info.from, to_id: info.to, to_name: info.to_name, body, from_name: displayName(message.from) });
  await sendMessage(env, uid, 'تم ✓').catch(() => null);
  return true;
}

/**
 * 2026-12-29 · محمد: «الهمسات تشتغل عند المرسل والمستلم ويكتب في البوت بدون ما يشترك».
 * اللي ليه همسة (بيبعت أو بيستقبل) أو ليه توكن همسة معلّق، بيعدّي بوابة الاشتراك
 * في الخاص — الهمسة مش مكانها تتقفل.
 */
export async function whisperGateExempt(env, userId) {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return false;
  const pend = await first(env, 'SELECT value FROM state WHERE key = ?', [`wtokpend:${uid}`]).catch(() => null);
  if (pend?.value) return true;
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const row = await first(
    env,
    'SELECT 1 AS x FROM whispers WHERE (from_id = ? OR to_id = ?) AND created_at > ? LIMIT 1',
    [uid, uid, cutoff],
  ).catch(() => null);
  return Boolean(row);
}

/** JSON آمن — أي قيمة بايظة بترجع null بدل ما ترمي. */
function safeJson(v) {
  try { return JSON.parse(String(v)); } catch { return null; }
}

// 2026-12-29 · طلب محمد: برومبت الهمسة (force_reply) في الجروب بيتمسح بعد دقيقة.
// 2027-01-01 · الدالة كانت مش بتتنادى خالص (السطر اتشال من الكرون والكومنت فضل)،
// وبرومبت الهمسة نفسه (اللي بيتشال لما العضو يدوس الزرار) كان بيفضل في الجروب للأبد
// لو العضو مداسش. بقي الاتنين هنا: رسايل مؤقتة + برومبتات توكنها خلص.
export async function sweepWhisperPrompts(env, now = Date.now()) {
  const rows = await all(env, "SELECT key, value FROM state WHERE key >= 'wdel:' AND key < 'wdel;' LIMIT 50").catch(() => []);
  let removed = 0;
  for (const row of rows) {
    if (Number(row.value) > now) continue;
    const parts = String(row.key).split(':');
    const chatId = parts[1];
    const messageId = parts[2];
    const res = await deleteMessage(env, chatId, messageId).catch(() => ({ ok: false }));
    await run(env, 'DELETE FROM state WHERE key = ?', [row.key]).catch(() => null);
    if (res?.ok) removed += 1;
  }
  // برومبت الهمسة: التوكن بيخلص بعد ١٠ دقايق — لو العضو مداسش الزرار، الرسالة بتتشال هنا.
  let prompts = 0;
  const toks = await all(env, "SELECT key, value FROM state WHERE key >= 'wtok:' AND key < 'wtok;' LIMIT 50").catch(() => []);
  for (const row of toks) {
    const info = safeJson(row.value);
    if (!info) {
      await run(env, 'DELETE FROM state WHERE key = ?', [row.key]).catch(() => null);
      continue;
    }
    if (Number(info.exp) > now) continue;
    if (info.mid) {
      const gone = await deleteMessage(env, info.chat, info.mid).catch(() => ({ ok: false }));
      if (gone?.ok) prompts += 1;
    }
    await run(env, 'DELETE FROM state WHERE key = ?', [row.key]).catch(() => null);
  }
  return { tried: rows.length, removed, prompts };
}

export async function whisperShortcut(env, message, settings) {
  return beginWhisper(env, message, settings);
}

export async function startWhisper(env, message, settings) {
  return beginWhisper(env, message, settings);
}

export async function openWhisper(env, cb, id) {
  const row = await first(env, 'SELECT * FROM whispers WHERE id = ?', [id]);
  if (!row) {
    await answerCallback(env, cb.id, G.whisperMissing());
    return { ok: true };
  }
  // 2026-12-30 · محمد: قراء الهمسات بيفتحوا أي همسة زي صاحب البوت — نفس فحص canReadWhispers.
  const reader = canReadWhispers(env, cb.from.id);
  const isTarget = Number(cb.from.id) === Number(row.to_id);
  const isSender = Number(cb.from.id) === Number(row.from_id);
  if (!isTarget && !reader && !isSender) {
    await answerCallback(env, cb.id, 'الهمسة دي مش ليك');
    return { ok: true };
  }
  const body = String(row.body || '').trim();
  // 2026-12-31 · همسة بدأت وما اتكتبتش: العضو بيدوس «رؤية الهمسة» ومش بيلاقي حاجة («مش بتفتح»).
  if (!body) {
    await answerCallback(env, cb.id, 'الهمسة دي ما اتكتبتش — اللي بعتها بدأها ومسابها. قوله يبعتها تاني.', { show_alert: true });
    return { ok: true };
  }
  const fromName = String(row.from_name || row.from_id || 'حد');
  // 2026-12-29 · محمد: عدّاد القراءة بيتسجل لكل فتحة من المستهدف.
  if (isTarget) {
    const k = `wread:${id}`;
    const cur = await first(env, 'SELECT value FROM state WHERE key = ?', [k]).catch(() => null);
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [k, String(Number(cur?.value || 0) + 1), new Date().toISOString()]).catch(() => null);
  }
  // 2026-12-29 · محمد: البوب-أب في نص الشاشة (show_alert). تليجرام بيسمح بـ٢٠٠ حرف بس،
  // فالهمسة الطويلة بتتبعت كاملة في الخاص — ممنوع أي قص.
  const head = `💌 من ${fromName}:\n`;
  if (head.length + body.length <= 195) {
    await answerCallback(env, cb.id, `${head}${body}`, { show_alert: true });
    return { ok: true };
  }
  const dmTo = isTarget ? Number(row.to_id) : Number(cb.from.id);
  const dm = await sendMessage(env, dmTo, `💌 <b>همسة من ${escapeHtml(fromName)}</b>\n\n${escapeHtml(body)}`).catch(() => null);
  const note = dm?.ok
    ? 'الهمسة أطول من إنها تتعرض هنا — بعتهالك في الخاص ✓'
    : 'الهمسة طويلة ومقدرتش أبعتلك في الخاص — افتح البوت في الخاص الأول وجرب تاني.';
  await answerCallback(env, cb.id, note, { show_alert: true });
  return { ok: true };
}

// ---------------- welcome, gate, join requests ----------------

/** ترحيب العضو الجديد: كارت واحد بصورة وأزرار — وبمزاج مصري. */
export async function sendWelcome(env, chat, user, settings) {
  const name = escapeHtml(displayName(user));
  const group = escapeHtml(chat.title || 'الجروب');
  const uname = user.username ? '@' + escapeHtml(user.username) : 'من غير يوزر';
  const photoId = await userPhotoFileId(env, user.id).catch(() => null);
  const caption =
    `🌿 <b>نوّرت يا ${name}</b>\n` +
    `${group} بقى أحلى بيك.\n\n` +
    '<b>٣ حاجات تعملهم دلوقتي</b>\n' +
    '١. اكتب «نقاطي» تعرف مكانك، و«التوب» تشوف مين قاعد على القمة.\n' +
    '٢. اكتب «الالعاب» — إكس أو، مافيا، سلسلة، تخمين، وأكتر.\n' +
    '٣. اكتب «سؤال» أو «فزورة» وورّينا شطارتك.\n\n' +
    'ومحتاج تقرا حاجة؟ ردّ على أي رسالة واكتب «اقرا لي» وأنا أقراها بصوت.\n' +
    `<i>${uname}</i>`;
  const markup = {
    inline_keyboard: [
      [{ text: '📖 القرآن', callback_data: 'c:quran' }, { text: '🎮 الألعاب', callback_data: 'c:games' }],
      [{ text: '🏆 النقط', callback_data: 'c:points' }, { text: '📜 القوانين', callback_data: 'w:rules' }],
      [{ text: '🕌 مواقيت الصلاة', callback_data: 'c:salah' }],
    ],
  };
  const res = await sendPhoto(env, chat.id, photoId || bannerBytes('main'), caption, markup);
  if (!res?.ok) await sendMessage(env, chat.id, caption, { reply_markup: markup });
  return res;
}

// أوامر موجودة في الخاص بس — في الجروب بنقول للمستخدم يفتح الخاص بدل السكوت.
const DM_ONLY = new Set(
  ['جروباتي', 'لوحة التحكم', 'التحكم', 'الادارة', 'ضيفني', 'ضيفني لجروبك',
    'كل المميزات', 'المميزات', 'عن البوت', 'ازاي اشغله'].map(normalise),
);

export const RULES_TEXT =
  '📜 <b>قوانين الجروب في سطرين</b>\n' +
  '1. احترام متبادل — مفيش سب ولا تنمر.\n' +
  '2. مفيش لينك أو إعلان من غير إذن الأدمن.\n' +
  '3. الهمسة والصراحة موجودين لو محتاج تقول حاجة من غير اسم.\n' +
  '4. اللي يخالف هيتاخد إنذار، وبعدها كتم.';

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
      await sendWelcome(env, chat, user, settings);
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
  home: '🏠 القايمة',
  groups: '⚙️ جروباتي',
  add: '➕ ضيفني لجروبك',
  games: '🎮 الألعاب',
  whisper: '🤫 همسة',
  confess: '💌 صارحني',
  protect: '🛡 الحماية',
  points: '🏆 النقط',
  quran: '📖 القرآن',
  zakhrafa: '✨ الزخرفة',
  all: '✨ كل المميزات',
  ask: '🤖 اسأل',
  panel: '🛡 لوحة التحكم',
};

/** القايمة بقت إنلاين بس — بنمسح أي كيبورد تحت الشات لو كان متسجل عند حد. */
export function privateKeyboard() {
  return { remove_keyboard: true };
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
  add('رتبتي', 'rank');
  add(MENU.ask, 'ai');
  add('اسال', 'ai');
  add('اسأل', 'ai');
  add('ذكاء', 'ai');
  add('الذكاء الاصطناعي', 'ai');
  add('شات', 'ai');
  add(MENU.all, 'all');
  add('كل المميزات', 'all');
  add('المميزات', 'all');
  add('مساعده', 'all');
  add('help', 'all');
  add('ازاي اشغله', 'how');
  add('ازاي اشغله؟', 'how');
  add('عن البوت', 'about');
  add(MENU.quran, 'quran');
  add('القران', 'quran');
  add('قران', 'quran');
  add('سور', 'quran');
  add(MENU.zakhrafa, 'zakhrafa');
  add('زخرفه', 'zakhrafa');
  add('زخارف', 'zakhrafa');
  add('التوب', 'top');
  add('توب', 'top');
  return map;
}

const START_WORDS = new Set(['start', 'ابدا', 'القائمه', 'القايمه', 'قايمه الاوامر', 'قائمه الاوامر', 'منيو', 'menu', 'هاي', 'هلا']);
const GROUP_MENU_WORDS = new Set(['القائمه', 'القايمه', 'قائمه', 'قائمه', 'قايمه الاوامر', 'قائمه الاوامر', 'الرئيسيه', 'الرئيسية', 'start', 'ابدا', 'ابدأ', 'منيو', 'menu', 'home', 'هوم']);

/** جروبات العضو اللي البوت فيها وهو مشرف عليها. */
// جروبات الاختبار مش بتتحسب مع جروبات المستخدم الحقيقية.
const TEST_CHATS = new Set(['-5235880963']);

/** جروبات المستخدم الحقيقية: اللي شافها فعلًا (members) + اللي هو مشرف فيها. */
export async function groupsFor(env, userId) {
  const out = new Map();
  const mine = await all(
    env,
    `SELECT m.chat_id AS chat_id, COALESCE(g.title, CAST(m.chat_id AS TEXT)) AS title
       FROM members m
       LEFT JOIN groups g ON g.chat_id = m.chat_id
      WHERE m.user_id = ? AND m.chat_id < 0
      ORDER BY m.last_seen DESC
      LIMIT 20`,
    [userId],
  );
  for (const row of mine) out.set(String(row.chat_id), row);
  const bots = await all(env, 'SELECT chat_id, title FROM groups WHERE active = 1 ORDER BY created_at DESC LIMIT 20', []);
  for (const g of bots) {
    if (out.has(String(g.chat_id))) continue;
    const role = await roleOf(env, g.chat_id, userId);
    if (isAdminRole(role)) out.set(String(g.chat_id), g);
  }
  return [...out.values()].filter((r) => !TEST_CHATS.has(String(r.chat_id)));
}

export async function sendMainCard(env, userId) {
  // رسالة واحدة بس: الكارت الرئيسي بأزراره (ومن غير كيبورد قديم تحت الشات)
  const card = CARD.main();
  card.buttons = card.buttons || [];
  const res = await sendCard(env, userId, card);
  return res;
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
  // 2026-12-29 · محمد: كلام البوت في الجروبات مقفول — زرار «اسأل» في الجروب مايفضلش
  // يودّي على فراغ. بنقوله إن الذكاء في الخاص بس ونديله لينك مباشر للخاص.
  if (kind === 'ai' && cb.message?.chat?.type !== 'private' && !(await aiGroupsOn(env))) {
    const botUser = String(env.BOT_USERNAME || 'HamyGroupBot');
    await answerCallback(env, cb.id, '');
    return sendMessage(env, chatId, '🤖 الذكاء الصناعي بقى في الخاص بس — افتح البوت في الخاص واكتب سؤالك هناك.', {
      reply_markup: { inline_keyboard: [[{ text: 'افتح الخاص', url: `https://t.me/${botUser}?start=menu` }]] },
    });
  }
  // مواقيت الصلاة / أذكار / حديث اليوم من الأزرار
  if (kind === 'salah' || kind === 'athkar' || kind === 'hadith') {
    const { prayerTimes, athkarOfDay, hadithOfDay } = await import('./islamic.js');
    await answerCallback(env, cb.id, '');
    if (kind === 'salah') {
      const res = await prayerTimes('القاهرة');
      if (!res.ok) return sendMessage(env, chatId, 'مش قادر أجيب المواقيت دلوقتي، جرب بعد شوية.');
      return sendMessage(
        env,
        chatId,
        `🕌 <b>مواقيت الصلاة — ${escapeHtml(res.city)}</b>${res.hijri ? `\n<i>${escapeHtml(res.hijri)}</i>` : ''}\n\n${res.lines.join('\n')}\n\n<i>لمدينة تانية اكتب: مواقيت الصلاة الاسكندرية</i>`,
      );
    }
    if (kind === 'athkar') {
      const { athkarCardUrl } = await import('./islamic.js');
      const photo = await sendPhoto(env, chatId, athkarCardUrl('morning'), '🌿 <b>أذكار الصباح</b>');
      if (photo?.ok) return photo;
      return sendMessage(env, chatId, `🌿 <b>ذكر الصباح</b>\n${escapeHtml(athkarOfDay('morning'))}\n\n<i>اكتب «اذكار المساء» للباقي.</i>`);
    }
    const [text, src] = hadithOfDay();
    const { hadithCardUrl } = await import('./islamic.js');
    const photo = await sendPhoto(env, chatId, hadithCardUrl(), '📜 <b>حديث اليوم</b>');
    if (photo?.ok) return photo;
    return sendMessage(env, chatId, `📜 <b>حديث اليوم</b>\n«${escapeHtml(text)}»\n<i>${escapeHtml(src)}</i>`);
  }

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
  if (kind === 'quran') {
    await answerCallback(env, cb.id, '');
    return sendCard(env, user.id, { banner: 'quran', caption: menuText(0), buttons: surahKeyboard(0).inline_keyboard });
  }
  if (kind === 'top') {
    const rows = await all(env, 'SELECT first_name, SUM(points) AS points FROM members WHERE points > 0 GROUP BY user_id ORDER BY points DESC LIMIT 5', []);
    await answerCallback(env, cb.id, '');
    return sendMessage(env, user.id, themed({
      title: 'التوب',
      status: 'أول خمسة على البوت كله',
      body: rows.length ? rows.map((row, i) => `${ar(i + 1)}. ${escapeHtml(row.first_name || 'عضو')} — ${ar(row.points)} نقط`) : ['لسه مفيش نقط.'],
      foot: 'توب كل جروب لوحده بتحصل عليه لما تكتب «توب» جوه الجروب',
    }));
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

/** مواقيت الصلاة / أذكار / حديث اليوم — شغالة في الجروب والخاص. */
export async function islamicCommand(env, chatId, raw) {
  const text = String(raw || '').trim();
  const salah = text.match(/^(?:مواقيت الصلاه|مواقيت الصلاة|مواعيد الصلاه|مواعيد الصلاة|الصلاه|الصلاة)\s*(.*)$/);
  if (salah) {
    const city = (salah[1] || '').trim() || 'القاهرة';
    const { prayerTimes } = await import('./islamic.js');
    const res = await prayerTimes(city);
    if (!res.ok) {
      await sendMessage(env, chatId, 'مش قادر أجيب المواقيت دلوقتي، جرب بعد شوية.');
      return true;
    }
    await sendMessage(
      env,
      chatId,
      `🕌 <b>مواقيت الصلاة — ${escapeHtml(res.city)}</b>${res.hijri ? `\n<i>${escapeHtml(res.hijri)}</i>` : ''}\n\n${res.lines.join('\n')}\n\n<i>لمدينة تانية اكتب: مواقيت الصلاة الاسكندرية</i>`,
    );
    return true;
  }
  if (/^(اذكار|الاذكار)(\s+(الصباح|المساء))?$/.test(text)) {
    const { athkarOfDay, athkarCardUrl } = await import('./islamic.js');
    const evening = text.includes('المساء');
    const res = await sendPhoto(env, chatId, athkarCardUrl(evening ? 'evening' : 'morning'), `🌿 <b>أذكار ${evening ? 'المساء' : 'الصباح'}</b>`);
    if (res?.ok) return true;
    await sendMessage(env, chatId, `🌿 <b>ذكر ${evening ? 'المساء' : 'الصباح'}</b>\n${escapeHtml(athkarOfDay(evening ? 'evening' : 'morning'))}`);
    return true;
  }
  if (/^(حديث|حديث اليوم)$/.test(text)) {
    const { hadithOfDay, hadithCardUrl } = await import('./islamic.js');
    const [body, src] = hadithOfDay();
    const res = await sendPhoto(env, chatId, hadithCardUrl(), '📜 <b>حديث اليوم</b>');
    if (res?.ok) return true;
    await sendMessage(env, chatId, `📜 <b>حديث اليوم</b>\n«${escapeHtml(body)}»\n<i>${escapeHtml(src)}</i>`);
    return true;
  }
  return false;
}

/** «اقرا بصوت بنت» / «اقرا بصوت راجل» — بيحفظ اختيار الصوت. */
export async function voiceSwitch(env, chatId, raw) {
  const female = /^اقرا\s*بصوت\s*(بنت|ست|حريمي|حرمه|انثى|أنثى)/.test(raw) || /^صوت\s*(بنت|ست|حريمي)$/.test(raw);
  const male = /^اقرا\s*بصوت\s*(راجل|ولد|رجالي|ذكر)/.test(raw) || /^صوت\s*(راجل|ولد)$/.test(raw);
  if (!female && !male) return false;
  const settings = await getSettings(env, chatId);
  settings.voice = female ? 'female' : 'male';
  await saveSettings(env, chatId, settings);
  await sendMessage(env, chatId, female ? '🎙 تمام، من هنا ورايح هقرا بصوت بنت.' : '🎙 تمام، رجعت للصوت الرجالي.');
  return true;
}

/** «اقرا لي …» — نفس المعالجة في الخاص والجروب، وبكل أشكال الكتابة. */
const READ_PREFIX = /^\s*(?:اقرا|اقرأ|اقرالي|اقرأ لي|اقرا لي|اقراهالي|اقرأهالي|سمعني|سمعنيها)\s*(?:لي|هالي)?\s*[:\-–—،,]?\s*([\s\S]*)$/;

export async function readAloud(env, message) {
  const text = messageText(message) || '';
  const m = text.match(READ_PREFIX);
  if (!m) return false;
  const quoted = message.reply_to_message ? messageText(message.reply_to_message).trim() : '';
  const body = (m[1] || '').replace(/^[\s:\-–—،,.!?«»"']+/, '').trim() || quoted;
  const chatId = message.chat.id;
  if (!body) {
    await sendMessage(env, chatId, 'ابعت النص بعد الكلمة، أو ردّ على رسالة واكتب «اقرا لي».');
    return true;
  }
  const spoken = speakableText(body).slice(0, 400);
  if (!spoken) {
    await sendMessage(env, chatId, 'مفيش نص يتقري في الرسالة دي.');
    return true;
  }
  const settings = await getSettings(env, chatId).catch(() => null);
  const voice = settings?.voice === 'female' ? 'female' : 'male';
  const { sendVoiceText } = await import('./tts.js');
  const ok = await sendVoiceText(env, chatId, spoken, { voice }).catch(() => false);
  if (!ok) {
    await sendMessage(env, chatId, 'الصوت مش راضي يطلع دلوقتي — جرّب تاني بعد شوية.');
    return true;
  }
  return true;
}

/** أمر «يوت» — نفس المسار للجروب والخاص: بحث → خدمة سريعة → طابور GitHub. */
export async function handleSongCommand(env, message, chatId, user, ctx) {
  const q = String(messageText(message) || '').trim().replace(/^(?:يوت|yoot|song)\s+/i, '').trim().slice(0, 120);
  if (!q) return sendMessage(env, chatId, 'اكتب اسم الأغنية بعد «يوت» — مثال: يوت بهجت صابر');
  // 2026-12-31 · main: «يوت» لازم يطمّن العضو فورًا. البحث نفسه بياخد لحد ٦ ثواني
  // من الوركر، فالسطر بيتشال قبل البحث مش بعده، ولو مفيش نتيجة بنستبدله برسالة واضحة.
  const holder = await sendMessage(env, chatId, pick(AUDIO_LINES.fast)(escapeHtml(q))).catch(() => null);
  const holderId = holder?.result?.message_id || null;
  const found = await resolveVideo(q).catch(() => null);
  if (!found) {
    const miss = pick(AUDIO_LINES.notFound)(escapeHtml(q));
    if (holderId) return editMessage(env, chatId, holderId, miss).catch(() => sendMessage(env, chatId, miss));
    return sendMessage(env, chatId, miss);
  }
  if (env.AUDIO_SERVICE_URL) {
    const fast = serviceDownload(env, { query: q, url: found.url, chatId, replyToMessageId: message.message_id })
      .then(async (res) => {
        if (res && res.ok) return;
        const id = await newJob(env, { chatId, userId: user.id, query: q });
        const wrote = await writeRequest(env, id, { id, url: found.url, query: q, chat_id: chatId });
        if (!wrote) await sendMessage(env, chatId, pick(AUDIO_LINES.broken)());
      })
      .catch(() => null);
    if (ctx?.waitUntil) ctx.waitUntil(fast);
    else await fast;
    return { ok: true };
  }
  const id = await newJob(env, { chatId, userId: user.id, query: q });
  const wrote = await writeRequest(env, id, { id, url: found.url, query: q, chat_id: chatId });
  if (!wrote) return sendMessage(env, chatId, pick(AUDIO_LINES.broken)());
  return sendMessage(env, chatId, pick(AUDIO_LINES.queued)(escapeHtml(q)));
}

export async function handlePrivate(env, message) {
  const user = message.from;
  const userId = user.id;
  // علامة الترقيم في الآخر («السلام عليكم؟») مش بتكسر التحية في الخاص.
  const dmRaw = normalise(messageText(message)).replace(/[!؟?.,،؛;:…]+$/, '').trim();
  // 2026-12-31 · قرار main: التحية بتروح للموديل زي أي رسالة. مفيش سطر جاهز يرد بدله.
  if (await islamicCommand(env, userId, normalise(messageText(message)))) return { ok: true };
  if (await voiceSwitch(env, userId, normalise(messageText(message)))) return { ok: true };
  if (await readAloud(env, message)) return { ok: true };
  if (dmRaw === 'كت') return katPrivate(env, userId);
  // «يوت» في الخاص — كان بيروح للـAI ويرد «النت بيتنفس» بدل ما يجيب الأغنية.
  if (/^(?:يوت|yoot|song)(?:\s+\S|$)/.test(messageText(message).trim())) {
    return handleSongCommand(env, message, userId, user);
  }
  const dmCalc = calcReply(messageText(message));
  if (dmCalc) return sendMessage(env, userId, dmCalc);
  const dmSummary = await summarizeReply(env, message, user);
  if (dmSummary) return sendMessage(env, userId, dmSummary);
  // «سؤال اليوم» في الخاص — كان بيروح للموديل فيرد بإجابة سؤال قديم.
  if (['سؤال اليوم', 'سؤال النهاردة', 'السؤال التالي', 'سؤال تاني', 'سؤال جديد'].map(normalise).includes(dmRaw)) {
    return postQuestion(env, userId);
  }
  // الزخرفة في الخاص: الكارت بيقول «اكتب: زخرفه محمد» فلازم الأمر يشتغل هنا.
  const dmZakhrafa = messageText(message).trim().match(/^زخرف(?:ه|ة)?\s+([\s\S]+)$/);
  if (dmZakhrafa) return sendZakhrafa(env, userId, dmZakhrafa[1], userId);
  if (['زخرف', 'زخرفه', 'زخرفة', 'زخارف'].includes(dmRaw)) {
    return sendMessage(env, userId, ZAKHRAFA_HELP, { reply_markup: { inline_keyboard: [[btn('رجوع', 'c:main')]] } });
  }
  // ألعاب بالاسم في الخاص — نفس أسماء الجروب.
  if (['صح ولا غلط', 'صح وغلط', 'صح غلط'].includes(dmRaw)) return startTrueFalse(env, message, await getSettings(env, userId).catch(() => ({})));

  const key = menuKey(messageText(message));

  if (!key || START_WORDS.has(key)) return sendMainCard(env, userId);

  const route = menuRoutes().get(key);
  if (!route) {
    // مش أمر معروف؟ الـAI الأول، ولو مردش بنعرض الكارت الرئيسي (اللي فيه أزرار) مش شاشة فاضية
    if (await handleAiDm(env, message)) return { ok: true };
    return sendMainCard(env, userId);
  }
  if (route === 'home') return sendMainCard(env, userId);
  if (route === 'groups') return sendGroupsCard(env, userId, 'جروباتي');
  if (route === 'panel') return openDashboard(env, userId);
  if (route === 'add') return sendCard(env, userId, CARD.add());
  if (route === 'quran') {
    return sendCard(env, userId, { banner: 'quran', caption: menuText(0), buttons: surahKeyboard(0).inline_keyboard });
  }
  if (route === 'top') {
    const rows = await topMembersAll(env, 10);
    if (!rows.length) return sendMessage(env, userId, 'مفيش نقاط لسه — العب في الجروبات واجمع نقط.', { reply_markup: { inline_keyboard: [[{ text: '✨ كل المميزات', callback_data: 'c:all' }]] } });
    const body = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.points)}`).join('\n');
    return sendMessage(env, userId, `<b>توب البوت كله</b>\n${body}`, { reply_markup: { inline_keyboard: [[{ text: '🏆 نقاطي', callback_data: 'c:points' }, { text: '✨ كل المميزات', callback_data: 'c:all' }]] } });
  }
  const card = CARD[route];
  if (card) return sendCard(env, userId, card());
  return sendMainCard(env, userId);
}

/** بياخد نص الرد على برومبت الهمسة ويحطه في الهمسة وينشر الكارت. */
export async function fillWhisper(env, message, id) {
  const row = await first(env, 'SELECT * FROM whispers WHERE id = ?', [id]).catch(() => null);
  if (!row || Number(row.from_id) !== Number(message.from.id)) return false;
  const body = String(messageText(message) || '').trim().slice(0, 1000);
  if (!body) return false;
  await run(env, 'UPDATE whispers SET body = ? WHERE id = ?', [body, id]).catch(() => {});
  // 2026-12-29 · محمد: رسالة الخانة ورسالة العضو بيتشالوا **فورًا** بعد الكتابة.
  {
    const chatId = message.chat?.id;
    const key = `wprompt:${chatId}:${message.from.id}`;
    const pr = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
    if (pr?.value) await deleteMessage(env, chatId, pr.value).catch(() => null);
    await run(env, 'DELETE FROM state WHERE key = ?', [key]).catch(() => null);
    if (message.message_id) await deleteMessage(env, chatId, message.message_id).catch(() => null);
  }
  // ٢٠٢٦-١٢-٢٩ · الهمسة بتتبعت في الجروب نفسه، والمُرسِل بياخد تأكيد في نفس الجروب.
  await deliverWhisper(env, { ...row, body, from_name: message.from.first_name || String(message.from.id) });
  return true;
}
