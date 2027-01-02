// Cyborg — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { isMutedChat } from './mute.js';
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, sendPhoto, leaveChat, deleteMessage, answerCallback, editMessage } from './tg.js';
import { budget, first, all, getSettings, registerGroup, deactivateGroup, touchMember, rememberUser, addPoints, run, dbStatus, dbHealth, rowsToday, seenRecently, markSeen, cleanupState, noteHandlerError, bumpCommand, commandStats, autoPostPaused, setConfigAudited, AUTO_POST_ALLOW } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { displayName, escapeHtml, floodKey, messageText, normalise } from './text.js';
import { sendMainCard, sendWelcome } from './features.js';
import { matchAdminCommand } from './admin-words.js';
import { GROUP_WELCOME, sendCard } from './cards.js';
import { handleConfessionDm } from './games.js';
import { handleWordle } from './wordle.js';
import { handleFileMessage } from './files.js';
import { logMessage, pruneLog } from './purge.js';
import { pollAudioJobs, resolveVideo, newJob, writeRequest } from './audio.js';
import { handlePanelCallback, handlePanelText } from './panel.js';
import { runDaily } from './daily.js';
import { isChatAdmin } from './admins.js';
import { expireGames, expireGameLog } from './gamestate.js';
import { awardMessageXp, drainReminders } from './extra.js';
import { fillWhisper } from './features.js';
import { aiProvider, cleanupAiUsage, groupQuestion, handleAiGroup, handleMemoryCommand, handleReaction, probeModel, pruneMemory } from './ai.js';
import { autoVoice, handleVoiceRequest, warnVoice } from './tts.js';
import { aiGroupsOn } from './ai-switch.js';
import { handleGroupHumor } from './ai.js';
import { handleBotRequest } from './requests.js';
import { isQuizAnswer } from './autoquiz.js';
import { addGateChannelSmart, getGate, isSubscribed, looksLikeBotUse, markChannelSeen, recheckGate, sendGate } from './subgate.js';
import { openPage, openSurah, openSurahAudio, sendAyahOfDay, handleWhisperDm, whisperGateExempt } from './features.js';
import { MINI_HTML, handleAppApi } from './miniapp.js';
import { surahKeyboard, menuText, surahNumberOnPage } from './quran.js';
import { autoPromoteOwner } from './admins.js';
import { isOwner } from './owner.js';
import { channelGuard, extrasCallback, handleExtrasMessage, onEdit, pornGuard } from './winda.js';
import { challengeCallback } from './challenge.js';
import { rulesCallback } from './rules.js';
import { ordersCallback } from './orders.js';
import { cupAnswer, cupTick } from './cup.js';
import { kingsTick } from './kings.js';
import { titlesCallback, titlesTick } from './titles.js';
import { cardsTick, checkCardAnswer, starsCallback, startDrop, wikiPhoto } from './stars.js';
import { bankCallback } from './economy.js';
import { zakhrafaCallback } from './zakhrafa.js';
import { answerQuizText, handleArenaCallback, handleArenaMessage } from './arena.js';
import { commandAtStart, isCommandMessage } from './commands-registry.js';
import { fastGameCallback, handleFastGames, ringCallback } from './fastgames.js';
import { anyChatState } from './game-flag.js';
import { forgetState, prefetchMessage, stateValue } from './store.js';
import { boardCallback, handleBoardGames } from './board.js';
import { handleDeen, deenCallback } from './deen.js';
import { handleRiddle, riddleCallback } from './riddle.js';
import { handleCeleb, celebCallback } from './celeb.js';
import {
  drainTagQueue,
  handlePrivate,
  handleCallback,
  handleCommand,
  onJoinRequest,
  onNewMembers,
  sweepWhisperPrompts,
} from './features.js';

/** بيسجل كل عضو جديد واللي اتبعتله — عدّاد تشخيص عشان نعرف البوت رحّب بمين فعلًا. */
async function logJoins(env, message, settings) {
  const users = (message.chat?.new_chat_members || message.new_chat_members || []).filter((u) => u && !u.is_bot);
  if (!users.length) return;
  const kind = settings.gate?.enabled ? 'gate' : settings.welcome?.enabled ? 'welcome' : 'none';
  const at = new Date().toISOString();
  for (const user of users) {
    // بنسجل الحالتين: اللي اتبعتله، وهل كان مكتم في نفس اللحظة (بوابة أو قفل هجوم/أسماء).
    let restricted = settings.gate?.enabled ? 1 : 0;
    if (!restricted) {
      const info = await call(env, 'getChatMember', { chat_id: message.chat.id, user_id: user.id }).catch(() => null);
      if (info?.ok && info.result?.status === 'restricted') restricted = 1;
    }
    await run(env, 'INSERT INTO welcome_log (chat_id, user_id, kind, restricted, at) VALUES (?, ?, ?, ?, ?)', [message.chat.id, user.id, kind, restricted, at]).catch(() => {});
    // 2026-12-30 · مين ضاف العضو ده؟ بنحفظها وقت الدخول — تيليجرام مش بيقولها بعدين.
    const inviter = message.from && Number(message.from.id) !== Number(user.id) ? message.from : null;
    await run(env, 'INSERT OR REPLACE INTO joins (chat_id, user_id, added_by, added_by_name, at) VALUES (?, ?, ?, ?, ?)', [
      message.chat.id, user.id, inviter?.id || null, inviter ? String(inviter.first_name || inviter.id).slice(0, 60) : null, at,
    ]).catch(() => {});
  }
}

// أوامر إدارية بتتكتب بالكلام مش بالرد: لازم تشتغل واللعبة شغالة برضه.
const MOD_WORDS = ['انذار', 'تقرير', 'كارت', 'عضو', 'عدد الانذارات', 'قفل الجروب', 'فتح الجروب', 'افتح الجروب', 'اقفل الجروب', 'قفل الكل', 'فتح الكل', 'حمايه جاهزه', 'الاعدادات'];

function isModerationWord(raw) {
  const norm = normalise(String(raw || '').trim());
  if (!norm) return false;
  if (matchAdminCommand(norm)) return true;
  return MOD_WORDS.some((w) => norm === normalise(w) || norm.startsWith(normalise(w) + ' '));
}

const touched = new Map(); // chat:user -> timestamp, so a chatty group is not a D1 write per message
const TOUCH_TTL_MS = 10 * 60 * 1000;

// نقط التفاعل: اللي حد بيتفاعل مع رسالته بياخد نقطتين، بحد أقصى مرة كل ٥ دقايق للعضو
const REACT_TTL_MS = 5 * 60 * 1000;
const reacted = new Map();

async function onReaction(env, update) {
  const r = update.message_reaction;
  if (!r || !r.chat || r.chat.type === 'private') return { ok: true };
  const added = (r.new_reaction || []).length > (r.old_reaction || []).length;
  if (!added) return { ok: true };
  const author = r.message_id && r.author;
  if (!author || author.is_bot) return { ok: true };
  if (r.user && r.user.id === author.id) return { ok: true };
  const key = `${r.chat.id}:${author.id}`;
  if (Date.now() - (reacted.get(key) || 0) < REACT_TTL_MS) return { ok: true };
  // الذاكرة أسرع مسار، وD1 هي الأصل: من غيرها كان التفاعل الواحد بيتحسب مرتين بعد restart.
  if (await seenRecently(env, `react:${key}`, REACT_TTL_MS)) {
    reacted.set(key, Date.now());
    return { ok: true };
  }
  reacted.set(key, Date.now());
  if (reacted.size > 5000) reacted.clear();
  await markSeen(env, `react:${key}`).catch(() => {});
  await addPoints(env, r.chat.id, author.id, 2, displayName(author)).catch(() => {});
  return { ok: true };
}

// 2026-12-30 · محمد: «الأوامر بطيئة». الكتابات اللي الرد مش محتاج نتيجتها
// (سجل الرسايل · عدّاد الأوامر) بتمشي بعد ما الرد يتبعت، مش قبله.
// في الاختبارات مفيش ctx، فبترجع Promise عادي وبتتستنى زي الأول.
function after(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(promise.catch(() => {}));
    return null;
  }
  return promise;
}

function maybeTouch(env, chatId, user) {
  if (!user || user.is_bot) return;
  const key = `${chatId}:${user.id}`;
  const last = touched.get(key) || 0;
  if (Date.now() - last < TOUCH_TTL_MS) return;
  touched.set(key, Date.now());
  if (touched.size > 5000) touched.clear();
  // السجل الدائم بيتكتب مع أول رسالة — منه بيتحل اليوزرنيم لأي أمر إداري بعد كده.
  rememberUser(env, user, 'chat').catch(() => {});
  return touchMember(env, chatId, user);
}

async function botWasAdded(env, chatId, chatTitle, addedBy) {
  const res = await registerGroup(env, chatId, chatTitle, addedBy);
  if (!res.ok && res.reason === 'cap') {
    await sendMessage(
      env,
      chatId,
      `معلش يا جماعة، أنا وصلت لحدّي (${res.cap} جروب) ومش هعرف أخدم هنا صح، فمش هفضل معلّق في الجروب.`,
    );
    await leaveChat(env, chatId);
    return res;
  }
  await sendCard(env, chatId, GROUP_WELCOME(escapeHtml(chatTitle || 'الجروب')));
  return res;
}

// أوامر مسجّلة محتاجة وسيط — الرد لما تيجي لوحدها (بدل السكوت).
const BARE_USAGE = {
  'ابحث': 'اكتب: <code>ابحث &lt;الكلمة&gt;</code> — مثال: ابحث الصبر',
  'اسرق': 'اكتب: <code>اسرق &lt;مبلغ&gt;</code> — مثال: اسرق 100',
  'شرطة': 'اكتب: <code>شرطة &lt;مبلغ&gt;</code> — لحماية فلوسك من السرقة.',
  'شرطه': 'اكتب: <code>شرطه &lt;مبلغ&gt;</code> — لحماية فلوسك من السرقة.',
  'اذاعه القران': 'اكتب: <code>اذاعه القران &lt;اسم السورة&gt;</code>',
  'استفتاء': 'اكتب الاستفتاء كده: «تصويت السؤال؟ | خيار | خيار»',
  'القايمه': 'اكتب «الالعاب» تشوف كل الألعاب، أو «قايمه الاوامر» تشوف الأوامر.',
  'قايمه الاوامر': 'اكتب «الالعاب» تشوف الألعاب، أو «نقاطي» تشوف نقطك.',
  'المشنقه': 'اكتب: <code>المشنقه &lt;كلمة&gt;</code> — أو ارد على رسالة عضو بالكلمة.',
  'مشاهير': 'اكتب: <code>مشاهير &lt;اسم&gt;</code> — أو ارد على رسالة فيها الاسم.',
  'المربعات': 'اكتب: <code>المربعات &lt;كلمة&gt;</code>',
};

// الرسالة دي أمر مسجّل؟ (بتتقرا قبل مسار إجابة الكويز عشان الأوامر تسبق اللعبة)
function isCommandText(message) {
  const said = String(message.text || message.caption || '').trim();
  if (!said) return false;
  // isCommandMessage بتشمل أفعال الإدارة العامية («امسح» · «طرده») مش الأوامر المسجّلة بس.
  return isCommandMessage(said);
}

export async function handleUpdate(env, update, ctx = null) {
  if (!update) return { ok: true };
  // 2026-12-29 · عدّاد استعلامات D1 لكل رسالة (بيظهر في /health).
  const { dbCountReset, dbCountFinish } = await import('./store.js');
  dbCountReset();
  // 2027-01-02 · كل استعلام في الطلب ده بيتحسب في عدّاد قراءات D1، حتى اللي
  // بيتنادى على env.DB مباشرة (botlog، kings، purge).
  const { meterDb } = await import('./store.js');
  meterDb(env);
  // 2026-12-31 · المهام الخلفية (تلخيص الذاكرة) بتتم بعد الرد، مش في مساره.
  if (ctx && typeof ctx.waitUntil === 'function') env.__waitUntil = ctx.waitUntil.bind(ctx);
  try {
    return await handleUpdateInner(env, update, ctx);
  } finally {
    dbCountFinish();
  }
}

async function handleUpdateInner(env, update, ctx = null) {

  // 2026-12-29 · فلتر رخيص أول حاجة: رسالة من غير أي حرف/رقم (إيموجي أو علامات بس).
  // 2027-01-01 · لعبة «التشابه» إجابتها إيموجي — الفلتر ده كان بيبلعها قبل أي لعبة،
  // فاللعبة كانت مستحيل تتكسب في الجروب. بنسيب الإيموجي يعدّي بس لو فيه لعبة تشابه مفتوحة.
  {
    const m = update.message || update.edited_message;
    const txt = String(m?.text || m?.caption || '');
    const repliedToBot = Boolean(m?.reply_to_message?.from?.is_bot);
    const noLetters = Boolean(m && m.chat && m.chat.type !== 'private' && !repliedToBot && txt && !/[\u0621-\u064Aa-zA-Z0-9]/.test(txt));
    if (noLetters) {
      let emojiGame = false;
      try {
        const raw = await stateValue(env, `egame:${m.chat.id}`);
        const parsed = raw ? JSON.parse(raw) : null;
        emojiGame = Boolean(parsed && Number(parsed.exp) > Date.now());
      } catch { emojiGame = false; }
      if (!emojiGame) return { ok: true };
    }
  }

  // 2026-12-30 · نداء D1 واحد للرسالة كلها بيتعمل بدري، قبل فحص كتم الجروب —
  // كده مفتاح الكتم نفسه بييجي في نفس النداء بدل استعلام لوحده (٣٥ms لكل رسالة).
  {
    const early = update.message || update.edited_message;
    const earlyChat = early?.chat?.id ?? update.callback_query?.message?.chat?.id ?? null;
    const earlyUser = early?.from?.id ?? update.callback_query?.from?.id ?? null;
    if (earlyChat) {
      await prefetchMessage(env, {
        chatId: earlyChat,
        userId: earlyUser,
        keys: [
          `mute:${earlyChat}`,
          earlyUser ? `wpend:${earlyChat}:${earlyUser}` : null,
          earlyUser ? `wprompt:${earlyChat}:${earlyUser}` : null,
          `gameopen:${earlyChat}`,
        ],
      }).catch(() => {});
    }
  }

  // 2026-12-29 · جروب مكتوم = صفر ردود. بيتشيّك قبل أي معالجة خالص.
  const mutedChat = update.message?.chat?.id ?? update.edited_message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? null;
  if (mutedChat !== null && (await isMutedChat(env, mutedChat))) return { ok: true };

  // ترقية صاحب البوت تلقائيًا لما يدخل جروب البوت فيه أدمن.
  if (update.chat_member) {
    const cm = update.chat_member;
    const who = cm.new_chat_member?.user;
    const chatId = cm.chat?.id;
    const status = String(cm.new_chat_member?.status || '');
    // 2027-01-02 · ترقية أو تنزيل مشرف تتنفّذ على طول: كاش الرتبة بيتشال لحظة
    // ما تيليجرام يقول إن عضويته اتغيرت، مش بعد ٥ دقايق.
    if (chatId && who?.id && env.SETTINGS?.delete) {
      env.SETTINGS.delete(`role:${chatId}:${who.id}`).catch(() => null);
    }
    // 2026-12-28 · لو صاحب البوت اتحظر: نفك الحظر فورًا ونبعتله لينك دعوة في الخاص.
    // (تليجرام مش بيسمح للبوت يضيف عضو بنفسه — أقصى حاجة فك الحظر + لينك.)
    if (chatId && who && isOwner(env, who.id) && status === 'kicked') {
      await call(env, 'unbanChatMember', { chat_id: chatId, user_id: who.id, only_if_banned: true }).catch(() => null);
      const info = await call(env, 'getChat', { chat_id: chatId }).catch(() => null);
      const title = info?.result?.title || String(chatId);
      let link = info?.result?.invite_link || '';
      if (!link) {
        const inv = await call(env, 'exportChatInviteLink', { chat_id: chatId }).catch(() => null);
        if (inv?.ok) link = inv.result;
      }
      const by = cm.from?.id && cm.from.id !== who.id ? ` — اللي عمله: ${cm.from.first_name || cm.from.id}` : '';
      await sendMessage(env, who.id, `⚠️ اتحظرت من «${title}»${by}\nفكيت الحظر. لينك الرجوع: ${link || 'مش قادر أعملك لينك — اتأكد إني أدمن وعندي «دعوة أعضاء».'}`).catch(() => {});
      await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
        chatId, cm.from?.id || 0, 'owner_kicked', `${who.id}${by}`, new Date().toISOString(),
      ]).catch(() => {});
      return { ok: true };
    }
    if (chatId && who && isOwner(env, who.id) && ['member', 'administrator', 'creator'].includes(status)) {
      const res = await autoPromoteOwner(env, chatId, who).catch((e) => ({ ok: false, reason: String(e?.message || e) }));
      await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
        chatId, who.id, res.ok ? 'auto_promote' : 'auto_promote_failed', String(res.reason || '').slice(0, 180), new Date().toISOString(),
      ]).catch(() => {});
      if (res.ok) {
        await sendMessage(env, chatId, '👑 صاحب البوت بقى أدمن هنا — أوامري الإدارية كلها شغالة.').catch(() => {});
      } else {
        await sendMessage(env, who.id, `⚠️ مش قادر أرقّيك أدمن في الجروب ${chatId}: ${res.reason}`).catch(() => {});
      }
    }
    return { ok: true };
  }

  if (update.my_chat_member) {
    const m = update.my_chat_member;
    const chat = m.chat;
    if (chat.type === 'group' || chat.type === 'supergroup') {
      const status = m.new_chat_member?.status;
      if (status === 'member' || status === 'administrator') {
        return botWasAdded(env, chat.id, chat.title, m.from?.id);
      }
      if (status === 'left' || status === 'kicked') {
        await deactivateGroup(env, chat.id);
        return { ok: true };
      }
    }
    // قناة: بنعرف الآيدي الحقيقي وبنعرض على المالك يضيفها للاشتراك الإجباري.
    if (chat.type === 'channel') {
      const ownerId = Number(env.OWNER_ID || 0);
      const status = m.new_chat_member?.status;
      if (ownerId && ['administrator', 'member'].includes(status) && (await markChannelSeen(env, chat.id))) {
        const title = chat.title || String(chat.id);
        await sendMessage(env, ownerId, `📣 البوت بقى في قناة: <b>${escapeHtml(title)}</b>\n<code>${chat.id}</code>`, {
          reply_markup: { inline_keyboard: [[{ text: 'ضيفها للاشتراك الإجباري', callback_data: `sub:add:${chat.id}` }]] },
        });
      }
    }
    return { ok: true };
  }

  if (update.message_reaction) {
    return onReaction(env, update);
  }

  if (update.chat_join_request) {
    const settings = await getSettings(env, update.chat_join_request.chat.id);
    return onJoinRequest(env, update, settings);
  }

  if (update.callback_query) {
    const ownerId = Number(env.OWNER_ID || 0);
    const cq = update.callback_query;
    const data = String(cq.data || '');

    // فحص الاشتراك
    if (data === 'sub:check') {
      const res = await recheckGate(env, cq);
      if (res?.opened) {
        await sendMessage(env, cq.from.id, 'تم ✅');
        await sendMainCard(env, cq.from.id);
      }
      return { ok: true };
    }

    // إضافة قناة للاشتراك الإجباري (للمالك)
    if (data.startsWith('sub:add:')) {
      if (cq.from?.id !== ownerId) {
        await answerCallback(env, cq.id, 'ده للمالك بس');
        return { ok: true };
      }
      const id = data.slice(8);
      const res = await addGateChannelSmart(env, id);
      if (!res.added) {
        await answerCallback(env, cq.id, 'مضافة خلاص');
        return { ok: true };
      }
      await answerCallback(env, cq.id, '✅ تمت إضافة القناة');
      if (cq.message?.message_id) {
        await call(env, 'editMessageText', {
          chat_id: cq.message.chat.id,
          message_id: cq.message.message_id,
          text: `✅ تمت إضافة «${res.title}» للاشتراك الإجباري`,
          reply_markup: { inline_keyboard: [] },
        });
      }
      await sendMessage(env, ownerId, `الاشتراك الإجباري شغال على: ${res.channels.map((c) => c.title).join(' + ')}`);
      return { ok: true };
    }

    // لوحة التحكم
    if (data.startsWith('p:')) return handlePanelCallback(env, cq);

    // القرآن: بيرد على طول قبل أي بوابة
    if (data.startsWith('q:')) {
      const chatId = cq.message?.chat?.id;
      const parts = data.slice(2).split(':');
      if (parts[0] === 'p') {
        const page = Math.max(0, Number(parts[1] || 0));
        await answerCallback(env, cq.id, '');
        return editMessage(env, chatId, cq.message.message_id, menuText(page), { reply_markup: surahKeyboard(page) });
      }
      if (parts[0] === 'ayah') {
        await answerCallback(env, cq.id, '');
        return sendAyahOfDay(env, chatId);
      }
      if (parts[0] === 'pg') {
        await answerCallback(env, cq.id, '');
        return openPage(env, chatId, Number(parts[1]));
      }
      if (parts[0] === 'snd') {
        await answerCallback(env, cq.id, 'ثانية واحدة 🔊');
        return openSurahAudio(env, chatId, surahNumberOnPage(Number(parts[1])));
      }
      if (parts[0] === 'search') {
        await answerCallback(env, cq.id, '');
        return sendMessage(env, chatId, '🔎 اكتب: ابحث في القرآن <الكلمة> — مثال: ابحث في القرآن الصبر');
      }
      await answerCallback(env, cq.id, 'ثانية واحدة 📖');
      return openSurah(env, chatId, Number(parts[0]));
    }

    // بوابة الاشتراك لباقي الأزرار — في الخاص بس (الجروبات بتشتغل على طول).
    // 2026-12-29 · محمد: أزرار الهمسة (زي «رؤية الهمسة») لازم تشتغل للمستلم حتى لو مش مشترك.
    if (cq.from?.id !== ownerId && cq.message?.chat?.type === 'private' && !(await whisperGateExempt(env, cq.from.id))) {
      const sub = await isSubscribed(env, cq.from.id);
      if (sub.gate && !sub.ok) {
        await answerCallback(env, cq.id, 'اشترك في القناة الأول 🚪');
        await sendGate(env, cq.message?.chat?.id || cq.from.id, cq.from.id, sub);
        return { ok: true };
      }
    }

    if (await extrasCallback(env, cq)) return { ok: true };
    if (await challengeCallback(env, cq)) return { ok: true };

    // القواعد الجاهزة: أزرار rl:* (اعتماد البريسِت من الأدمن)
    if (String(cq.data || '').startsWith('rl:')) {
      const rlChat = cq.message?.chat?.id;
      const rlAdmin = Boolean(rlChat && cq.from?.id) &&
        (isOwner(env, cq.from.id) || (await isChatAdmin(env, rlChat, cq.from.id).catch(() => false)));
      if (await rulesCallback(env, cq, { isAdmin: rlAdmin })) return { ok: true };
    }
    if (await cupAnswer(env, cq)) return { ok: true };
    if (await titlesCallback(env, cq)) return { ok: true };
    if (await bankCallback(env, cq)) return { ok: true };
    if (await starsCallback(env, cq)) return { ok: true };
    if (await ordersCallback(env, cq)) return { ok: true };
    if (await zakhrafaCallback(env, cq)) return { ok: true };
    if (await celebCallback(env, cq)) return { ok: true };
    if (await riddleCallback(env, cq)) return { ok: true };
    if (await deenCallback(env, cq)) return { ok: true };
    if (await boardCallback(env, cq)) return { ok: true };
    if (await ringCallback(env, cq)) return { ok: true };
    if (await fastGameCallback(env, cq)) return { ok: true };
    if (await handleArenaCallback(env, cq)) return { ok: true };
    return handleCallback(env, cq, {});
  }

  if (update.edited_message) {
    const message = update.edited_message;
    if (message.chat.type === 'group' || message.chat.type === 'supergroup') {
      const settings = await getSettings(env, message.chat.id);
      if (settings.locks?.edited && message.from && !message.from.is_bot) {
        await deleteMessage(env, message.chat.id, message.message_id);
        await announce(env, message.chat.id, `✏️ ${displayName(message.from)}، عدّلت الرسالة؟ خلاص، مش شايفها.`);
      } else if (message.from && !message.from.is_bot) {
        // قفل التعديل المتقدم: تعديل نص لنص مسموح، وتعديل وسائط/لينك بيتحذف
        // وبيروح إشعار للمالك (زي ويندا).
        await onEdit(env, message, settings);
      }
    }
    return { ok: true };
  }

  const message = update.message;
  if (!message) return { ok: true };

  // الخاص: صراحة مستنية، أو قايمة الأزرار
  // 2026-12-31 · قرار main: «انت مين؟» و«مين عملك؟» بيتردوا محليًا في أي شات —
  // الهوية ميتعلّقش بالموديل. الاسم في الخاص بس، وفي الجروبات «صاحب البوت».
  {
    const ident = String(message.text || '').trim();
    if (ident && !message.from?.is_bot) {
      const { isIdentityQuestion, identityLine, isCapabilityQuestion, CAPABILITIES } = await import('./ai.js');
      if (isCapabilityQuestion(ident)) {
        const { noteAiPath } = await import('./ai.js');
        await noteAiPath(env, message.chat.id, 'identity').catch(() => null);
        await sendMessage(env, message.chat.id, CAPABILITIES);
        return { ok: true };
      }
      if (isIdentityQuestion(ident)) {
        const { noteAiPath } = await import('./ai.js');
        await noteAiPath(env, message.chat.id, 'identity').catch(() => null);
        await sendMessage(env, message.chat.id, identityLine(message.chat.type === 'private'));
        return { ok: true };
      }
    }
  }

  if (message.chat.type === 'private') {
    if (!message.from?.is_bot) {
      // 2026-12-29 · محمد: الهمسة لازم تكمل في الخاص حتى لو العضو مش مشترك في القناة.
      // مسار الهمسة بيتفحص قبل بوابة الاشتراك، وبيرجع false لأي رسالة تانية.
      if (await handleWhisperDm(env, message)) return { ok: true };
      // البوابة في الخاص بس: محدش يستخدم البوت في الخاص غير لما يخش القنوات —
      // ما عدا اللي ليه همسة (بيبعت أو بيستقبل) أو توكن همسة معلّق.
      if (message.from.id !== Number(env.OWNER_ID || 0) && !(await whisperGateExempt(env, message.from.id))) {
        const sub = await isSubscribed(env, message.from.id);
        if (sub.gate && !sub.ok) {
          await sendGate(env, message.chat.id, message.from.id, sub);
          return { ok: true };
        }
      }
      if (await handleArenaMessage(env, message)) return { ok: true };
      if (await handleConfessionDm(env, message)) return { ok: true };
      if (await handleFileMessage(env, message, { isPrivate: true })) return { ok: true };
      if (await handlePanelText(env, message)) return { ok: true };
      if (await handleReaction(env, message)) return { ok: true };
      await handlePrivate(env, message);
      return { ok: true };
    }
    return { ok: true };
  }

  if (message.chat.type !== 'group' && message.chat.type !== 'supergroup') return { ok: true };

  // رسالة من قناة (مش عضو): قفل القنوات بيتصرف قبل أي حاجة — القناة مش «عضو».
  if (message.sender_chat && message.sender_chat.id !== message.chat.id) {
    const channelSettings = await getSettings(env, message.chat.id);
    if (await channelGuard(env, message, channelSettings)) return { ok: true };
  }

  if (message.from?.is_bot) return { ok: true };

  const state = await budget(env);

  if (message.new_chat_members?.length) {
    const settings = await getSettings(env, message.chat.id);
    const res = await onNewMembers(env, message, settings);
    // جروب فيه بوابة: العضو بيشوف البوابة والترحيب مع بعض، عشان يعرف البوت بيعمل إيه.
    if (settings.gate?.enabled && settings.welcome?.enabled) {
      for (const user of message.new_chat_members) {
        if (!user || user.is_bot) continue;
        await sendWelcome(env, message.chat, user, settings).catch(() => {});
      }
    }
    await logJoins(env, message, settings);
    if (await aiGroupsOn(env)) await autoVoice(env, message, { newMember: true }).catch(() => {});
    return res;
  }

  const chatId = message.chat.id;
  const user = message.from;

  maybeTouch(env, chatId, user);
  // سجل آي دي الرسايل (من غير نص) — أساس أمر «مسح <رقم>».
  const logged = after(ctx, logMessage(env, chatId, message.message_id, user?.id, new Date().toISOString(), message.text || message.caption || ''));
  if (logged) await logged.catch(() => {});

  // 2026-12-30 · محمد: «الألعاب بطيئة» — كل استعلام D1 رحلة شبكة كاملة (الوركر في
  // منطقة والداتابيز في منطقة تانية)، فالاستعلامات المستقلة بتتنفذ مع بعض مش ورا بعض.
  // قبل كده: إعدادات ← كتم ← رد كويز ← حالة ألعاب ← برومبت همسة = ٥ رحلات متتالية.
  const wpendKey = user?.id ? `wpend:${chatId}:${user.id}` : null;
  // 2026-12-30 · محمد: كل استعلام رحلة شبكة — بنجيب مفاتيح state اللي الرسالة
  // محتاجاها في استعلام واحد بدل ما كل جزء يسأل لوحده.
  const [settings, muted, quizHit, anyState, whisperPend] = await Promise.all([
    getSettings(env, chatId),
    isMuted(env, chatId, user.id),
    // 2027-01-02 · أمر مسجّل (زي «امسح») مايتاكلش كإجابة كويز وهو شغال.
    isCommandText(message) ? Promise.resolve(false) : answerQuizText(env, message).catch(() => false),
    anyChatState(env, chatId),
    // برومبت الهمسة المعلّق — كان استعلام لوحده بعد كل ده؛ بقى في نفس الدفعة.
    wpendKey ? first(env, 'SELECT value FROM state WHERE key = ?', [wpendKey]).catch(() => null) : Promise.resolve(null),
  ]);
  // 2026-12-31 · صف كتم قديم على مشرف مينفعش يمسح رسايله — بنسأل تيليجرام قبل الحذف.
  if (muted && message.message_id && !isOwner(env, user?.id)) {
    const { liveRole, isAdminRole } = await import('./features.js');
    const mutedRole = await liveRole(env, chatId, user.id).catch(() => 'unknown');
    if (!isAdminRole(mutedRole)) {
      await deleteMessage(env, chatId, message.message_id);
      return { ok: true };
    }
  }

  // 2026-12-30 · محمد: في الجروب المقفول يمسح كل حاجة — الأعضاء والمشرفين ورسايل
  // وضع الإخفاء (بتروح من GroupAnonymousBot) — واللي يفضل بس رسايله هو بحسابه.
  if (settings.locked && message.message_id && !isOwner(env, user?.id)) {
    // 2026-12-31 · قرار main: القفل بيوقف غير المشرفين بس. المشرف وصاحب البوت بيكتبوا عادي،
    // والصلاحية بتتقرأ من تيليجرام وقت الرسالة نفسها — مش من كاش ولا من جدول عندنا.
    const { liveRole, isAdminRole } = await import('./features.js');
    const lockRole = await liveRole(env, chatId, user?.id).catch(() => 'unknown');
    // 2026-12-31 · تسجيل أول قرار قفل حقيقي في كل جروب (مرة واحدة) — إثبات حي من غير أدوات.
    run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING', [
      `locklog:${chatId}`,
      JSON.stringify({ at: new Date().toISOString(), chat: chatId, user: user?.id || null, role: lockRole, action: isAdminRole(lockRole) ? 'kept' : 'deleted' }),
      new Date().toISOString(),
    ]).catch(() => null);
    // 2027-01-02 · القفل بيمنع الكلام، مش الأوامر. قبل كده أي حد غير صاحب البوت
    // كان بيتوقف هنا: المشرف رسالته بتفضل بس أمره مبيتنفّذش، والعضو رسالته بتتمسح
    // وأمره بيضيع — فالأوامر كانت شغالة مع صاحب البوت بس.
    const { isCommandMessage } = await import('./commands-registry.js');
    const keepGoing = isAdminRole(lockRole) || isCommandMessage(messageText(message));
    if (!keepGoing) await deleteMessage(env, chatId, message.message_id);
    // عدّاد بسيط: كام رسالة اتمسحت في وضع القفل.
    if (!keepGoing) {
      run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at', [
        `lockdel:${chatId}`, '1', new Date().toISOString(),
      ]).catch(() => {});
      return { ok: true };
    }
  }

  // مانع الإباحي: صور بس، وبيشتغل لو مفعّل وعنده Workers AI.
  if (await pornGuard(env, message, settings)) return { ok: true };

  const floodCfg = settings.flood || {};
  let flooding = false;
  if (settings.locks?.flood) {
    flooding = isFlooding(floodKey(message), Date.now(), {
      max: Number(floodCfg.max) || 8,
      windowMs: (Number(floodCfg.window) || 10) * 1000,
    });
    // إجابة كويز مش سبام: لو العدّاد اشتعل، بنبص الأول هل دي إجابة سؤال شغال.
    if (flooding) {
      const quizAnswer = await isQuizAnswer(env, chatId, messageText(message)).catch(() => false);
      if (quizAnswer) flooding = false; // الكويز مش سبام — ولا عدّاد ولا عقوبة
    }
  }
  const violations = violationsFor(message, settings, { flood: flooding });
  if (violations.length) {
    // 2027-01-01 · شكوى محمد في «Out of Office»: رسالته اتمسحت. القفل فوق بيستثني
    // صاحب البوت والمشرفين، لكن **العقوبة** (كلمة ممنوعة · لينك · تكرار · ميديا)
    // مكانتش بتستثني حد — فبتنمسح رسالته زي أي عضو. القاعدة بقت: العقوبة متاخدش
    // صاحب البوت أبدًا، ولا المشرف (نفس قاعدة القفل).
    const owner = isOwner(env, user?.id);
    let adminHere = false;
    if (!owner) {
      const { liveRole, isAdminRole } = await import('./features.js');
      adminHere = isAdminRole(await liveRole(env, chatId, user?.id).catch(() => 'unknown'));
    }
    if (owner || adminHere) {
      // بنسجّل الاستثناء عشان يبان في التشخيص إن العقوبة اتخطّت ومين اتخطّت له.
      run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
        `pardon:${chatId}`,
        JSON.stringify({ at: new Date().toISOString(), user: user?.id || null, owner, admin: adminHere, type: violations[0].type }),
        new Date().toISOString(),
      ]).catch(() => null);
    } else {
      const violation = violations[0];
      // عقوبة التكرار من الإعدادات، والباقي على penalty العام.
      const effective = violation.type === 'flood' && floodCfg.action ? { ...settings, penalty: floodCfg.action } : settings;
      const steps = await punish(env, message, effective, violation, { actor: user.id });
      await announce(env, chatId, violationNote(violation, user, settings));
      if (steps && ['mute', 'kick', 'ban'].includes(String(steps.kind || steps.action || ''))) {
        await warnVoice(env, chatId).catch(() => {});
      }
      return { ok: true, steps };
    }
  }

  if (state.degraded) {
    // Degraded: protection and welcome keep working, everything playful stops.
    const raw = normalise(messageText(message));
    if (['توب', 'نقاطي', 'همسه', 'اهمس', 'تاك للكل', 'تاج للكل', '@all'].includes(raw)) {
      await announce(env, chatId, 'مشغول شوية دلوقتي يا جماعة، الألعاب والنقط راجعة بعد شوية.');
      return { ok: true };
    }
  }

  // رد على برومبت الهمسة (force_reply): النص ده هو الهمسة نفسها.
  if (message.from && !message.from.is_bot && message.text) {
    const pendKey = wpendKey;
    const pend = whisperPend;
    // 2026-12-29 · الخانة مربوطة برسالة البرومبت: أي كلام تاني العضو يكتبه في الجروب
    // مش همسة. لازم تكون الرسالة رد على البرومبت نفسه.
    const promptValue = pend?.value ? await stateValue(env, `wprompt:${chatId}:${message.from.id}`).catch(() => null) : null;
    const repliesToPrompt = !promptValue || Number(message.reply_to_message?.message_id || 0) === Number(promptValue);
    if (pend?.value && repliesToPrompt) {
      await run(env, 'DELETE FROM state WHERE key = ?', [pendKey]).catch(() => {});
      const filled = await fillWhisper(env, message, pend.value).catch(() => false);
      if (filled) return { ok: true };
    }
  }

  // إجابة كويز بالكتابة بدل الزرار — اتنفذت فوق مع البارallel.
  if (quizHit) return { ok: true };

  // الاشتراك الإجباري: الأدمن بيكمل عادي، والباقي بيتقفل عليه استخدام البوت.
  // قاعدة محمد: الجروبات بتشتغل على طول. البوابة في الخاص بس — فمفيش أي فحص
  // اشتراك ولا رسالة اشتراك بسبب طلب جاي من جروب. (البوابة القديمة كانت هنا.)

  // لعبة شغالة ما تمنعش الأوامر الإدارية: الأدمن لازم يقدر يقفل الروابط أو ينذر وهو في نص لعبة.
  // الأوامر الإدارية لازم تعدّي حتى لو فيه لعبة شغالة — الأدمن بيمسك الجروب في أي وقت.
  const adminWhileGame =
    Boolean(message.from) &&
    !message.from.is_bot &&
    isModerationWord(messageText(message)) &&
    (await isChatAdmin(env, chatId, message.from.id));
  // 2026-12-27 · أوامر القراءة بتعدّي حتى في نص لعبة (توب/نقاطي/توب عام/جروباتي).
  // المنع بيتسيب للأوامر اللي بتفتح لعبة جديدة.
  const READ_ONLY_WHILE_GAME = ['التوب', 'توب', 'توب عام', 'التوب العام', 'توب الاسبوع', 'نقاطي', 'نقطي', 'معلوماتي', 'جروباتي'];
  // 2026-12-31 · أي أمر مسجّل (غير أوامر الألعاب) بيعدّي وقت اللعبة: «كلمه اليوم» اتقرأ
  // كإجابة على فزورة مفتوحة وطلع «غلط — الإجابة الصح: الكتاب».
  // 2027-01-01 · كان بياخد أول كلمتين بس، فأوامر الـ٣ كلمات («صح ولا غلط»، «تحدي المعلومات»،
  // «توب الفلوس») مكانتش بتتعرف وقت لعبة مفتوحة وبتتحسب إجابة غلط. بقيت ٣.
  const { commandAtStart } = await import('./commands-registry.js');
  const cmdHit = commandAtStart(normalise(messageText(message)).trim().split(/\s+/).slice(0, 3));
  // 2026-12-31 · نداء البوت بالاسم بياخد الأولوية على إجابات الألعاب: «يا سايبورغ ...»
  // كانت بتتحسب إجابة على لعبة مفتوحة.
  const { groupQuestion } = await import('./ai.js');
  const called = Boolean(groupQuestion(env, message));
  // 2027-01-02 · وأوامر الإدارة العامية كمان («امسح» · «طرده») — كانت بتتاكل كإجابة
  // على فزورة مفتوحة لأنها مش في السجل بالحرف.
  const readOnly = READ_ONLY_WHILE_GAME.includes(normalise(messageText(message)).trim())
    || Boolean(cmdHit)
    || isCommandMessage(messageText(message));
  // لعبة «دين»: الإجابة بتتكتب نص عادي — لازم نتشيك قبل الألعاب والـAI.
  // 2026-12-29 · استعلام واحد بدل أربعة (اتنفذ فوق بالتوازي مع الباقي).
  if (anyState) {
    // 2026-12-31 · أمر مسجّل وقت لعبة مفتوحة مش إجابة — الأوامر بتتنفذ واللعبة تفضل زي ما هي.
    if (!adminWhileGame && !readOnly && !called && (await handleCeleb(env, message))) return { ok: true };
    if (!adminWhileGame && !readOnly && !called && (await handleRiddle(env, message))) return { ok: true };
    if (!adminWhileGame && !readOnly && !called && (await handleDeen(env, message))) return { ok: true };
  }
  if (await handleFileMessage(env, message, { settings })) return { ok: true };
  // كارت نجم نازل؟ أول واحد يكتب اسمه ياخده — قبل الأوامر وقبل الـAI.
  if (anyState && (await checkCardAnswer(env, message))) return { ok: true };


  // عدّاد الأوامر: بنقيس الاستخدام والفشل لكل أمر عشان نعرف فين الوجع الحقيقي.
  const cmdKey = normalise(messageText(message))
    .replace(/^\//, '')
    .replace(/^[«»"'\[\]()]+/, '')
    .replace(/[!؟?.,،؛;:…]+$/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(' ')
    .slice(0, 40);
  // 2026-12-28 · طلب موجّه للبوت («قولي نكتة»، «مين انت») قبل مسار الأوامر.
  // 2026-12-31 · محمد/main: في الجروبات البوت مبيتكلمش خالص — أمر أو لعبة أو إجراء إشراف بس.
  // الردود الثابتة (سلام · تعريف · نكتة · حكاية · «قول يا معلم») بقت جوّه نفس مفتاح الجروبات.
  if (message.chat?.type === 'private' || (await aiGroupsOn(env))) {
    if (await handleBotRequest(env, message)) return { ok: true };
  }

  // ردود الأعضاء والردود المميزة والانلاين ومنعه: قبل الأوامر وقبل الـAI.
  if (await handleExtrasMessage(env, message, settings)) return { ok: true };

  let handled = false;
  try {
    handled = await handleCommand(env, message, { state, settings, waitUntil: ctx?.waitUntil ? (p) => ctx.waitUntil(p) : null });
  } catch (e) {
    if (cmdKey) {
      const p = after(ctx, bumpCommand(env, cmdKey, false));
      if (p) await p.catch(() => {});
    }
    throw e;
  }
  if (handled && cmdKey) {
    const p = after(ctx, bumpCommand(env, cmdKey, true));
    if (p) await p.catch(() => {});
  }
  // 2027-01-02 · تشخيص شكوى «البوت بيرد على محمد بس»: كل رسالة في الجروب شكلها أمر
  // بتتسجّل — مين بعتها، شكلها إيه، واتنفّذت ولا لأ. مفيش تغيير في السلوك، والقراءة
  // من /diag?cmdlog=<chat>. آخر ٦٠ رسالة بس عشان التكلفة تفضل صفر تقريبًا.
  if (message.chat?.type !== 'private') {
    try {
      const saidNow = String(message.text || message.caption || '');
      const { looksLikeCommand, logCmd } = await import('./cmdlog.js');
      if (looksLikeCommand(saidNow)) {
        const p = logCmd(env, chatId, { u: user?.id || 0, t: saidNow.slice(0, 60), h: Boolean(handled) });
        if (ctx?.waitUntil) ctx.waitUntil(p); else await p.catch(() => {});
      }
    } catch {
      /* التسجيل مايوقفش الرسالة أبدًا */
    }
  }
  // 2027-01-02 · أمر مسجّل من غير وسيط = سطر بيقول شكله الصح بدل السكوت التام.
  // العضو اللي بيكتب أمر حقيقي ومالقاش رد بيحسب البوت ميّت.
  if (!handled) {
    const { commandAtStart } = await import('./commands-registry.js');
    const said = String(message.text || message.caption || '');
    const tokens = said.replace(/^[/@]+/, '').replace(/@[A-Za-z0-9_]*bot\b/gi, ' ').split(/\s+/).filter(Boolean).slice(0, 3);
    const hit = commandAtStart(tokens);
    if (hit && hit.kind !== 'silent' && BARE_USAGE[hit.text]) {
      return sendMessage(env, chatId, BARE_USAGE[hit.text]);
    }
  }
  if (handled) return { ok: true };

  // ٢٠٢٦-١٢-٢٩ · الأوامر الأول وبعدها ردود اللعبة: قبل كده كانت ألعاب الأرينا بتاكل
  // «القايمة» و«المربعات» وأي أمر نصي وهي شغالة، وترد «دوس على الأزرار».
  // كلمه اليوم قبل ردود اللعبة: المحاولة نص عادي 5 حروف، ومينفعش الارينا ياكله.
  // 2026-12-29 · توفير استعلامات D1 في الجروبات الكبيرة: رسالة مش موجهة للبوت،
  // مش أمر معروف، ومش شكلها إجابة قصيرة ⇒ مفيش داعي نسأل كل لعبة عن حالتها.
  {
    const said = String(message.text || message.caption || '');
    // 2026-12-31 · «سايبورغ» لوحدها كانت مش «موجهة للبوت» (الشرط كان عايز كلمة بعدها)
    // فالمسار كان بيرجع بدري من غير رد.
    const addressed = /@[A-Za-z0-9_]*bot\b/i.test(said) || Boolean(message.reply_to_message?.from?.is_bot)
      || /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+\S/i.test(said)
      || /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s*[!؟?.…]*\s*$/i.test(said);
    const { isKnownCommand } = await import('./features.js');
    const { looksLikeGuess, groupMessageMatters } = await import('./group-gate.js');
    const asks = /^\s*(?:\/)?\s*(?:اسال|اسأل|اشرح|اشرحلي|فسر|يعني ايه|ايه معنى)/i.test(said);
    // TODO(2026-12-29): نستخدم game-flag هنا بعد ما نربط markGameOpen بكل بدايات الألعاب.
    // 2027-01-02 · كان الشرط بيقبل «إجابة» قصيرة (٣ كلمات أو أقل) بس، فأي إجابة
    // أطول في لعبة مفتوحة كانت بتضيع في السكات: مفيش هاندلر بيشوفها. دلوقتي وجود
    // لعبة مفتوحة كفاية — و`anyChatState` مجانية لأن صفّها في دفعة الرسالة أصلًا.
    const anyGame = (await import('./game-flag.js').then((m) => m.anyChatState(env, chatId)).catch(() => 0)) > 0;
    const matters = groupMessageMatters({
      said, addressed, asks, isKnownCommand: isKnownCommand(said), gameOpen: anyGame, guess: looksLikeGuess(said),
    });
    if (!matters) {
      awardMessageXp(env, chatId, user, settings).catch(() => {});
      return { ok: true };
    }
  }
  if (await handleWordle(env, message)) return { ok: true };
  if (!adminWhileGame && !readOnly && !called && (await handleArenaMessage(env, message))) return { ok: true };

  // رسالة عادية (مش أمر): نقط XP بسقف يومي وكولداون، وإشعار ترقية مرة واحدة.
  awardMessageXp(env, chatId, user, settings)
    .then(async (res) => {
      if (!res?.leveled) return;
      const key = `lvl:${chatId}:${user.id}`;
      const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
      if (row?.value === res.rank.name) return;
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, res.rank.name, new Date().toISOString()]).catch(() => {});
      await announce(env, chatId, `🎉 ${displayName(user)} وصل ${res.rank.emoji} ${res.rank.name}`).catch(() => {});
    })
    .catch(() => {});

  // 2026-12-29 · محمد: البوت ميتكلمش في الجروبات خالص — الأوامر بس.
  // كل حاجة تحت السطر ده كلام (ذكاء صناعي · هزار · صوت)، والافتراضي مقفول.
  const talk = await aiGroupsOn(env);
  if (talk) {
    if (await handleVoiceRequest(env, message)) return { ok: true };
    if (await handleGroupHumor(env, message)) return { ok: true };
    await autoVoice(env, message).catch(() => {});
  }
  if (await handleMemoryCommand(env, message)) return { ok: true };
  // 2026-12-31 · قرار محمد: الذكاء شغال في الجروبات لما حد ينادي البوت بالاسم بس
  // (سايبورغ · cyborg · يا بوت). النداء نفسه هو البوابة، مش مفتاح كلام الجروبات.
  if (await handleAiGroup(env, message, { state })) return { ok: true };
  return { ok: true };
}

// الاحتفاظ: الهمسات 7 أيام، سجل الإدارة 30 يوم، الطابور يوم، العدادات 30 يوم.
export async function cleanup(env) {
  const day = 24 * 60 * 60 * 1000;
  const iso = (ms) => new Date(Date.now() - ms).toISOString();
  await run(env, 'DELETE FROM whispers WHERE created_at < ?', [iso(7 * day)]);
  await run(env, 'DELETE FROM admin_log WHERE at < ?', [iso(30 * day)]);
  await run(env, 'DELETE FROM tag_queue WHERE created_at < ?', [iso(day)]);
  // سجل الصوت وفحوص الاشتراك كانوا بيعلى للأبد: الصوت سطر لكل طلب، والفحص سطر لكل
  // عضو×قناة. مفيش حاجة بتقرا القديم منهم — آخر سطر بس هو اللي بيفرق.
  await run(env, 'DELETE FROM voice_log WHERE at < ?', [iso(30 * day)]);
  await run(env, 'DELETE FROM sub_checks WHERE at < ?', [iso(7 * day)]);
  await run(env, 'DELETE FROM counters WHERE day < ?', [new Date(Date.now() - 30 * day).toISOString().slice(0, 10)]);
  // عدّاد الأوامر سطر لكل (يوم × أمر × نجاح/فشل) — بيكبر كل يوم للأبد. الجدول اللي
  // بنقراه بيغطي آخر ٧ أيام بس، فـ٩٠ يوم احتياطي واسع وبيسقّف النمو.
  await run(env, 'DELETE FROM cmd_stats WHERE day < ?', [new Date(Date.now() - 90 * day).toISOString().slice(0, 10)]);
  await cleanupState(env).catch(() => {});
  return true;
}

// نتيجة كل مهمة كرون على حدة. الدورة نفسها بتشتغل، بس المهمة اللي جواها ممكن
// تفشل كل دورة في صمت (catch فاضي) — فبنسجّل آخر نتيجة لكل مهمة في D1،
// و/health بيقراها ويحذّر باسم المهمة اللي واقعة.
const cronResult = async (env, name, ok, err) => {
  try {
    const body = { ok, at: new Date().toISOString() };
    if (!ok) body.error = String(err?.message || err || 'unknown').slice(0, 200);
    await run(env, 'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
      `cron:task:${name}`,
      JSON.stringify(body),
    ]);
  } catch {
    // لو الداتابيز نفسها واقعة، مفيش مكان نسجّل فيه — النبض والفحص هما اللي هيبينوا.
  }
};

const cronTask = (env, name, p) => p.then(() => cronResult(env, name, true)).catch((e) => cronResult(env, name, false, e));

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // الواجهة (Mini App): صفحة واحدة، والبيانات بتيجي من /app/api بعد التحقق من تيليجرام.
    if (url.pathname === '/app' || url.pathname === '/app/') {
      return new Response(MINI_HTML, {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname === '/app/api' && request.method === 'POST') {
      return handleAppApi(env, request);
    }

    if (url.pathname === '/health') {
      const me = await getMe(env);
      // 2027-01-02 · الفحص ده كان بيقول «سليم» والبوت ميّت: كل قراءة فاشلة هنا
      // بترجع null أو [] بهدوء، فالكرون بيبان `ok:null` (مش false)، والطابور بيبان
      // أصفار، والحالة العامة true. في ١ يناير الداتابيز رفضت القراءة ساعات والفحص
      // كان تمام. من هنا: أي فشل قراءة أثناء الفحص نفسه بيتحسب ويطلع في warn
      // وبيخلي ok=false — «مش قادر أقرا» ≠ «كله تمام».
      const errsAtStart = dbHealth.errors;
      let rowsLive = null;
      const { dbPerMessage } = await import('./store.js');
      const dbPerMessageStats = { last: dbPerMessage.samples.at(-1) ?? 0, avg: dbPerMessage.avg, max: dbPerMessage.max };
      // صحة الداتابيز: عدد العمليات، وعدد الأخطاء، وآخر خطأ في الأيزوليت ده،
      // وآخر خطأ اتسجل في D1 نفسها عشان يبان من أي isolate تاني.
      let stored = null;
      const row = await first(env, "SELECT value FROM config WHERE key = 'db_last_error'");
      try { stored = row?.value ? JSON.parse(row.value) : null; } catch { stored = null; }
      // 2027-01-01 · استهلاك قراءات D1 النهاردة — عشان الحد يبان قبل ما نوصل له.
      const rows = await rowsToday(env).catch(() => null);
      if (rows) {
        rowsLive = rows;
      }
      // نبض الكرون: الـscheduled بيسجّل وقته في D1، وهنا بنقيسه. لو التريجر اتشال
      // أو الكرون وقف، البوت كان بيقول "سليم" وهو مش بيشتغل خالص.
      const beat = await first(env, "SELECT value FROM config WHERE key = 'cron:last'");
      const beatAt = beat?.value || null;
      const beatMs = beatAt ? Date.parse(beatAt) : NaN;
      const cronAge = Number.isFinite(beatMs) ? Math.max(0, Math.round((Date.now() - beatMs) / 1000)) : null;
      const cron = { last_at: beatAt, age_seconds: cronAge, ok: cronAge === null ? null : cronAge <= 1800 };
      // المهام اللي جوه الدورة: كل واحدة ليها آخر نتيجة، والفاشلة بتفضل باينة لحد ما تنجح.
      let tasks = {};
      try {
        const rows = await all(env, "SELECT key, value FROM config WHERE key >= 'cron:task:' AND key < 'cron:task;'");
        for (const r of rows || []) {
          const name = String(r.key).slice('cron:task:'.length);
          try {
            tasks[name] = JSON.parse(r.value);
          } catch {
            tasks[name] = { ok: null };
          }
        }
      } catch {
        tasks = {};
      }
      cron.tasks = tasks;
      // الـwebhook: getMe بيقول إن التوكن شغال، بس مش بيقول إن تيليجرام لسه بيوصّل
      // التحديثات على العنوان ده. لو اتمسح أو اتحوّل، البوت بيسكت و/health بيقول تمام.
      const hook = await getWebhookInfo(env);
      const info = hook && typeof hook.result === 'object' ? hook.result : null;
      const webhook = {
        ok: Boolean(hook?.ok) && Boolean(info),
        url: info?.url || null,
        matches: info ? info.url === `${url.origin}/` : null,
        pending: info?.pending_update_count ?? null,
        last_error: info?.last_error_message || null,
        last_error_at: info?.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
      };
      // استثناءات معالجة التحديثات: العدّاد وآخر خطأ، من D1.
      let handlers = { errors: 0, last_error: null, last_error_at: null };
      try {
        const countRow = await first(env, "SELECT value FROM config WHERE key = 'handler_error_count'");
        const lastRow = await first(env, "SELECT value FROM config WHERE key = 'handler_last_error'");
        const last = lastRow?.value ? JSON.parse(lastRow.value) : null;
        handlers = {
          errors: Number(countRow?.value || 0),
          last_error: last ? `${last.where}: ${last.error}` : null,
          last_error_at: last?.at || null,
        };
      } catch {
        handlers = { errors: 0, last_error: null, last_error_at: null };
      }
      const recentHandlerError = handlers.last_error_at && Date.now() - Date.parse(handlers.last_error_at) < 3600_000;
      // طابور النشر: صفوف معادها عدّى ولسه ما اتبعتتش = وقفة صامتة. في ٢٨ ديسمبر
      // القناة وقفت يومين و/health كان بيقول تمام، لأن الإيقاف مكانش بيبان في أي رقم.
      let posts = { due: 0, oldest: null, paused: null, failed: 0, next: null };
      try {
        const q = await first(env, 'SELECT COUNT(*) AS n, MIN(due_at) AS oldest FROM posts WHERE sent_at IS NULL AND error IS NULL AND due_at <= ?', [new Date().toISOString()]);
        const pausedRow = await first(env, "SELECT value FROM config WHERE key = 'autopost:paused'");
        // بوست فشل ٣ مرات واتقفل: القناة ناقصة بوست ومحدش عارف — الرقم ده بيظهر في /health.
        // 2027-01-02 · بس اللي فات وقته بالعمد (late) مش «فشل»: لو خلطناه بفشل حقيقي،
        // التحذير بيفضل شغال على طول والناس تتعود تتجاهله.
        const failedRow = await first(env, "SELECT COUNT(*) AS n FROM posts WHERE error IS NOT NULL AND sent_at IS NULL AND error NOT LIKE 'late:%'");
        const skippedRow = await first(env, "SELECT COUNT(*) AS n FROM posts WHERE error IS NOT NULL AND sent_at IS NULL AND error LIKE 'late:%'");
        // 2026-12-31 · إمتى البوست الجاي؟ رقم واحد بيقول إن القناة لسه شغالة.
        const nextRow = await first(env, 'SELECT MIN(due_at) AS next FROM posts WHERE sent_at IS NULL AND error IS NULL AND due_at > ?', [new Date().toISOString()]);
        // 2027-01-02 · رقم «بوستات فاشلة: ١» من غير سبب مش بيفيد حد. آخر واحد بسببه.
        const failRow = await first(env, "SELECT id, due_at, error FROM posts WHERE error IS NOT NULL AND sent_at IS NULL AND error NOT LIKE 'late:%' ORDER BY id DESC LIMIT 1");
        const skipRow = await first(env, "SELECT id, due_at, error FROM posts WHERE error IS NOT NULL AND sent_at IS NULL AND error LIKE 'late:%' ORDER BY id DESC LIMIT 1");
        posts = { due: Number(q?.n || 0), oldest: q?.oldest || null, paused: pausedRow ? String(pausedRow.value) === '1' : null, failed: Number(failedRow?.n || 0), skipped: Number(skippedRow?.n || 0), next: nextRow?.next || null, last_failed: failRow ? { id: failRow.id, due_at: failRow.due_at, error: failRow.error } : null, last_skipped: skipRow ? { id: skipRow.id, due_at: skipRow.due_at, error: skipRow.error } : null };
      } catch {
        posts = { due: 0, oldest: null, paused: null, failed: 0, skipped: 0, last_failed: null, last_skipped: null };
      }
      // 2026-12-31 · عدّادات مسار الرد في الخاص: موديل / هوية / بديل — تبان من غير استعلام.
      let aiPaths = { model: 0, identity: 0, fallback: 0 };
      try {
        const rows = await all(env, "SELECT key, value FROM state WHERE key IN ('aipath:model','aipath:identity','aipath:fallback')").catch(() => []);
        for (const r of rows) aiPaths[String(r.key).replace('aipath:', '')] = Number(r.value || 0);
      } catch {
        aiPaths = { model: 0, identity: 0, fallback: 0 };
      }
      // 2027-01-02 · اللقطة بتاخد بعد القرايات كلها، مش قبلها. قبل كده كانت بتتاخد
      // بعد أول قراية بس، فـerrors كان دايمًا ٠ حتى لو باقي الفحص كله فشل.
      const db = dbStatus();
      db.read_errors = Math.max(0, dbHealth.errors - errsAtStart);
      if (rowsLive) {
        db.rows_today = rowsLive.live;
        db.rows_limit = rowsLive.limit;
        db.rows_pct = Math.round((rowsLive.live / rowsLive.limit) * 1000) / 10;
      }
      const warn = [];
      // الداتابيز رفضت قراية أثناء الفحص: النبض والطابور والأرقام كلها مش معروفة،
      // و«مش معروف» مش «تمام». التحذير ده بيطلع الأول عشان يفسّر الباقي.
      if (db.read_errors > 0) warn.push('db_read');
      // 2027-01-02 · تحذير بدري قبل حد القراءات. ١ يناير وصلنا ٥.٨ مليون صف
      // ومحدش عرف غير لما القراية اتقفلت خالص. من ٩٠٪ بتبان في نفس الـwarn
      // اللي بيتشاف كل دورة، مش في رقم بيتفسّر.
      if (Number(db.rows_pct) >= 90) warn.push(`rows_pct:${db.rows_pct}`);
      if (!me.ok) warn.push('telegram');
      if (recentHandlerError) warn.push('handler_error');
      if (webhook.matches === false) warn.push('webhook_url');
      if (webhook.last_error) warn.push('webhook_error');
      if (cron.ok === false) warn.push('cron_stale');
      for (const [name, res] of Object.entries(tasks)) {
        if (res && res.ok === false) warn.push(`cron_task:${name}`);
      }
      if (posts.due > 0) warn.push(`posts_due:${posts.due}`);
      if (posts.failed > 0) warn.push(`posts_failed:${posts.failed}`);      return Response.json({
        ok: Boolean(me.ok) && db.read_errors === 0,
        bot: me.result?.username || null,
        storage: Boolean(env.DB),
        ai: aiProvider(env) || 'off',
        db: { ...db, last_error_stored: stored, per_message: dbPerMessageStats },
        cron,
        webhook,
        handlers,
        posts,
        ai_paths: aiPaths,
        warn,
      });
    }

    // فحص للقراءة بس: البوت شايف نفسه إيه في الجروب (مشرف ولا لأ) — بمفتاح، ومفيش أي رسالة بتطلع.
    if (url.pathname === '/status') {
      if (!env.STATUS_KEY || url.searchParams.get('key') !== env.STATUS_KEY) {
        return new Response('forbidden', { status: 403 });
      }
      const me = await getMe(env);
      const chat = url.searchParams.get('chat');
      let member = null;
      if (chat && me.ok) {
        const res = await call(env, 'getChatMember', { chat_id: chat, user_id: me.result.id });
        member = res.ok ? res.result : { error: res.error || 'failed' };
      }
      // عدّاد الأوامر: أكتر ١٠ استخدامًا وأعلى ٥ في الفشل (آخر ٧ أيام).
      let stats = null;
      try {
        const rows = await commandStats(env, 7);
        stats = {
          top_used: rows.slice(0, 10).map((r) => ({ name: r.name, ok: Number(r.ok_count), fail: Number(r.fail_count) })),
          top_failed: [...rows]
            .filter((r) => Number(r.fail_count) > 0)
            .sort((a, b) => Number(b.fail_count) - Number(a.fail_count))
            .slice(0, 5)
            .map((r) => ({ name: r.name, ok: Number(r.ok_count), fail: Number(r.fail_count) })),
        };
      } catch {
        stats = null;
      }
      return Response.json({ bot: me.result?.username || null, id: me.result?.id || null, member, stats });
    }

    // فحص تشخيصي للقراءة بس: البوت شايف نفسه إيه في قناة/جروب، والويب هوك مسجل ولا لأ.
    // المفتاح في config (مش في الكود) عشان الراوت ميبقاش مفتوح لأي حد، ومفيش أي رسالة بتطلع منه.
    // 2026-12-29 · راوت اختبار مؤقت (بقرار main): POST بس · مفتاح من الداتابيز · جروب
    // الاختبار من config · سقف ١٥٠٠/يوم · بيرجّع نص الموديل ومش بيبعت تيليجرام.
    if (url.pathname === '/ai-probe') {
      if (request.method !== 'POST') return new Response('post only', { status: 405 });
      const saved = await first(env, "SELECT value FROM config WHERE key = 'diag:key'").catch(() => null);
      const key = String(saved?.value || '');
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      if (!key || String(body.key || '') !== key) return new Response('forbidden', { status: 403 });
      const allowed = await first(env, "SELECT value FROM config WHERE key = 'probe:chat'").catch(() => null);
      const testChat = String(allowed?.value || '');
      if (!testChat || String(body.chat_id || testChat) !== testChat) return new Response('forbidden', { status: 403 });
      const dayKey = `aiprobe:${new Date().toISOString().slice(0, 10)}`;
      const usedRow = await first(env, 'SELECT value FROM state WHERE key = ?', [dayKey]).catch(() => null);
      const used = Number(usedRow?.value || 0);
      if (used >= 1500) return new Response(JSON.stringify({ ok: false, error: 'cap' }), { status: 429, headers: { 'content-type': 'application/json' } });
      await run(env, `INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, [dayKey, String(used + 1), new Date().toISOString()]).catch(() => {});
      // ٢٠٢٦-١٢-٢٩ · provider في البودي = نجرّب مزوّد واحد بس (تشخيص: مين شغال فعلًا).
      // 2026-12-30 · mode=gen: كتابة أسئلة «كت» بالموديل (برومبت الكاتب مش برومبت البوت).
      const mode = String(body.mode || '');
      const aiMod = await import('./ai.js');
      const out = mode === 'gen'
        ? await aiMod.generateBatch(env, { seed: String(body.text || '').slice(0, 600) })
        : mode === 'review'
          ? await aiMod.reviewBatch(env, { seed: String(body.text || '').slice(0, 3000) })
          : await probeModel(env, { text: String(body.text || '').slice(0, 400), provider: String(body.provider || ''), model: String(body.model || ''), meta: String(body.meta || '') });
      return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
    }

    if (url.pathname === '/diag') {
      const saved = await first(env, "SELECT value FROM config WHERE key = 'diag:key'").catch(() => null);
      const key = String(saved?.value || '');
      if (!key || url.searchParams.get('key') !== key) return new Response('forbidden', { status: 403 });

      // ٢٠٢٦-١٢-٢٩ · شيل كيبورد قديم عالق في جروب (زي «زر1 | زر2» من تجربة).
      // ٢٠٢٦-١٢-٢٩ · طلب محمد: مسح الكيبورد الثابت من كل الجروبات اللي اتحددت فيه.
      if (url.searchParams.get('rmkb_all')) {
        const rows = await all(env, 'SELECT chat_id FROM groups').catch(() => []);
        const out = [];
        for (const r of rows || []) {
          const sent = await sendMessage(env, r.chat_id, '⌨️', { reply_markup: { remove_keyboard: true } }).catch(() => null);
          const mid = sent?.result?.message_id;
          if (mid) await deleteMessage(env, r.chat_id, mid).catch(() => null);
          out.push({ chat_id: r.chat_id, ok: Boolean(sent?.ok) });
        }
        return new Response(JSON.stringify({ total: out.length, done: out.filter((x) => x.ok).length, out }), { headers: { 'content-type': 'application/json' } });
      }
      if (url.searchParams.get('rmkb')) {
        const chatId = Number(url.searchParams.get('rmkb'));
        const out = await sendMessage(env, chatId, '⌨️ شلت الكيبورد القديم.', { reply_markup: { remove_keyboard: true } }).catch(() => null);
        return new Response(JSON.stringify({ chat_id: chatId, ok: Boolean(out?.ok) }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · سجل تغييرات مفاتيح التشغيل: ?audit=autopost
      if (url.searchParams.get('audit')) {
        const raw = String(url.searchParams.get('audit'));
        const key = raw === '1' || raw === 'autopost' ? 'autopost:paused' : raw;
        const rows = await all(env, 'SELECT old_value, new_value, actor, at FROM config_audit WHERE key = ? ORDER BY id DESC LIMIT 20', [key]).catch(() => []);
        const blocked = await first(env, "SELECT value FROM state WHERE key = 'autopost:blocked:last'").catch(() => null);
        return new Response(JSON.stringify({ key, count: rows.length, rows, blocked: blocked ? JSON.parse(String(blocked.value)) : null }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · بروفة ستريم: بترجّع نص خطأ جوجل كامل عشان نعرف سبب 429.
      if (url.searchParams.get('streamtest')) {
        const { streamProbe } = await import('./ai.js');
        const out = await streamProbe(env, String(url.searchParams.get('streamtest')));
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · تشخيص الذاكرة الطويلة: بيلخّص من الأرشيف ويرجّع النتيجة الحرفية.
      if (url.searchParams.get('memsum')) {
        const userId = Number(url.searchParams.get('memsum'));
        const chatId = Number(url.searchParams.get('chat') || -1005903404886);
        const { summarizeArchive, memoryOf, factsOf } = await import('./ai.js');
        const t0 = Date.now();
        const res = await summarizeArchive(env, chatId, userId, { force: true }).catch((e) => ({ error: String(e).slice(0, 200) }));
        const mem = await memoryOf(env, chatId, userId).catch(() => ({}));
        const facts = await factsOf(env, userId).catch(() => '');
        return new Response(JSON.stringify({ ms: Date.now() - t0, res, summary: String(mem?.summary || '').slice(0, 200), facts }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · عدّاد المزوّدين: مين رد، كام مرة، متوسط الزمن — ?aistats=24
      if (url.searchParams.get('aistats')) {
        const hours = Number(url.searchParams.get('aistats')) || 24;
        const { aiStats } = await import('./ai.js');
        const rows = await aiStats(env, hours);
        return new Response(JSON.stringify({ hours, count: rows.length, rows }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · تشخيص Groq: الحالة والنص الحرفي من /v1/models لكل مفتاح (من غير المفتاح نفسه).
      if (url.searchParams.get('groq')) {
        const keys = [
          ['groq:1', env.GROQ_API_KEY],
          ['groq:2', env.GROQ_API_KEY_2],
          ['groq:3', env.GROQ_API_KEY_3],
          ['groq:4', env.GROQ_API_KEY_4],
          ['groq:5', env.GROQ_API_KEY_5],
        ].filter(([, k]) => Boolean(k));
        const out = [];
        for (const [id, key] of keys) {
          const res = await fetch('https://api.groq.com/openai/v1/models', {
            headers: { authorization: `Bearer ${key}` },
          }).catch((e) => ({ ok: false, status: 0, text: async () => String(e), headers: { get: () => null } }));
          const body = await res.text().catch(() => '');
          out.push({
            id,
            status: res.status,
            ok: Boolean(res.ok),
            cf_ray: res.headers?.get?.('cf-ray') || null,
            body: String(body).slice(0, 600),
          });
        }
        return new Response(JSON.stringify({ keys: keys.length, out }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · ويكيبيديا من جوّه الـWorker: الحالة والنص اللي راجع فعلًا.
      if (url.searchParams.get('wiki')) {
        const name = String(url.searchParams.get('wiki'));
        const r = await fetch(`https://ar.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`, {
          headers: { accept: 'application/json', 'user-agent': 'CyborgBot/1.0 (https://t.me/HamyGroupBot)' },
        }).catch((e) => ({ status: 'ERR', text: async () => String(e) }));
        const txt = await r.text().catch(() => '');
        return new Response(JSON.stringify({ name, status: r.status, body: txt.slice(0, 300) }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · بروفة أوامر في جروب الاختبار: نبعت الأمر ونقرا رد البوت الحرفي.
      // مقفول على جروب الاختبار بس — مفيش إرسال لأي جروب تاني من هنا.
      if (url.searchParams.get('say')) {
        const TEST_CHAT = '-1005903404886';
        const chat = String(url.searchParams.get('chat') || TEST_CHAT);
        if (chat !== TEST_CHAT) return new Response(JSON.stringify({ ok: false, error: 'only_test_chat' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const text = String(url.searchParams.get('say')).slice(0, 200);
        const { handleUpdate } = await import('./index.js');
        // ?reply=<user_id> بتحاكي «الرسالة دي رد على عضو» — عشان نجرّب مسار الهمسة الحقيقي.
        const replyParam = String(url.searchParams.get('reply') || '');
        const replyUid = Number(replyParam || 0);
        const replyTo = replyParam === 'bot'
          ? { reply_to_message: { message_id: Math.floor(Date.now() / 1000) - 1, from: { id: 1, first_name: 'Cyborg', is_bot: true }, text: String(url.searchParams.get('replytext') || 'كلمه اليوم'), chat: { id: Number(chat), type: 'supergroup' } } }
          : replyUid
            ? { reply_to_message: { message_id: Math.floor(Date.now() / 1000) - 1, from: { id: replyUid, first_name: 'عضو' + replyUid, is_bot: false }, text: 'رسالة العضو', chat: { id: Number(chat), type: 'supergroup' } } }
            : {};
        const t0 = Date.now();
        env.__t0 = t0;
        env.__tSend = 0;
        env.__tPre = 0;
        // 2026-12-30 · نفس ظرف الإنتاج: الكتابات المؤجلة بتمشي بعد الرد، فالقياس يبقى حقيقي.
        env.__waits = [];
        const diagCtx = { waitUntil: (pr) => { env.__waits.push(pr); } };
        const { dbCountReset: resetCount, dbCountFinish: finishCount } = await import('./store.js');
        resetCount();
        let out;
        try {
          out = await handleUpdateInner(env, { update_id: Date.now(), message: { message_id: Math.floor(Date.now() / 1000), date: Math.floor(Date.now() / 1000), chat: { id: Number(chat), type: 'supergroup', title: 'اختبار Cyborg' }, from: { id: Number(url.searchParams.get('as') || 1), first_name: 'Mohamed', is_bot: false }, text, ...replyTo } }, diagCtx).catch((e) => ({ error: String(e).slice(0, 120) }));
        } finally {
          finishCount(); // عدّاد /health per_message بيتحدّث من مسار التشخيص كمان
        }
        // 2026-12-30 · قياس زمن المعالجة جوه الوركر (من غير شبكة) — محمد بيقول الألعاب بطيئة.
        // ms = كل شغل الوركر · ms_to_send = لحد ما الرد اتبعت لتيليجرام (اللي المستخدم بيحسه)
        const msToSend = env.__tSend ? env.__tSend - t0 : null;
        const msPre = env.__tPre ? env.__tPre - t0 : null;
        // 2026-12-30 · تفصيل التكلفة: كام نداء D1 (وزمنهم) وكام نداء تيليجرام (وزنهم).
        // ده اللي بيقولنا السرعة رايحة فين بدل التخمين.
        // 2026-12-31 · ?awaitbg=1: بنستنى شغل الخلفية (تلخيص/ذاكرة) بدل ما نعدّه بس،
        // عشان نقدر نتحقق إن الذاكرة الطويلة بتتكتب فعلًا. بسقف ٢٠ ثانية.
        if (url.searchParams.get('awaitbg') && (env.__waits || []).length) {
          await Promise.race([
            Promise.allSettled(env.__waits),
            new Promise((r) => setTimeout(r, 20000)),
          ]);
        }
        const waits = (env.__waits || []).length;
        const db = { n: env.__dbN || 0, ms: env.__dbMs || 0, sql: env.__dbSql || [] };
        const tg = { n: env.__tgN || 0, ms: env.__tgMs || 0 };
        delete env.__t0;
        delete env.__tSend;
        delete env.__tPre;
        delete env.__dbN;
        delete env.__dbMs;
        delete env.__tgN;
        delete env.__tgMs;
        delete env.__dbSql;
        delete env.__waits;
        return new Response(JSON.stringify({ ok: true, text, ms: Date.now() - t0, ms_pre_send: msPre, ms_to_send: msToSend, db, tg, deferred: waits, out }), { headers: { 'content-type': 'application/json' } });
      }
      // 2026-12-29 · تشخيص: إيه اللي بيرجع من handleCommand مباشرة للأمر ده.
      if (url.searchParams.get('why')) {
        const TEST_CHAT = '-1005903404886';
        const chat = String(url.searchParams.get('chat') || TEST_CHAT);
        const text = String(url.searchParams.get('why')).slice(0, 60);
        const as = Number(url.searchParams.get('as') || 1);
        const { handleCommand } = await import('./features.js');
        const res = await handleCommand(env, {
          message_id: Math.floor(Date.now() / 1000), date: Math.floor(Date.now() / 1000),
          chat: { id: Number(chat), type: 'supergroup', title: 'اختبار Cyborg' },
          from: { id: as, first_name: 'diag', is_bot: false }, text,
        }, {}).catch((e) => ({ error: String(e).slice(0, 160) }));
        return new Response(JSON.stringify({ text, as, res: res === undefined ? 'undefined' : (res === false ? 'false' : res) }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · بروفة أزرار في جروب الاختبار: بنضغط الـcallback كأن مستخدم ضغطه.
      if (url.searchParams.get('cb')) {
        const TEST_CHAT = '-1005903404886';
        const chat = String(url.searchParams.get('chat') || TEST_CHAT);
        if (chat !== TEST_CHAT) return new Response(JSON.stringify({ ok: false, error: 'only_test_chat' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const { handleCallback } = await import('./features.js');
        const data = String(url.searchParams.get('cb')).slice(0, 64);
        const as = Number(url.searchParams.get('as') || 1);
        const out = await handleCallback(env, {
          id: `diag-${Date.now()}`,
          data,
          from: { id: as, first_name: 'diag', is_bot: false },
          message: { message_id: url.searchParams.get('nomsg') ? undefined : Math.floor(Date.now() / 1000), chat: { id: Number(chat), type: 'supergroup', title: 'اختبار Cyborg' } },
        }).catch((e) => ({ error: String(e).slice(0, 120) }));
        return new Response(JSON.stringify({ ok: true, data, as, out }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · بروفة دوسة زرار همسات في أي جروب (الشاشة المفروض تروح خاص القارئ).
      if (url.searchParams.get('wacb')) {
        const chat = String(url.searchParams.get('wacb'));
        const as = Number(url.searchParams.get('as') || 0);
        const data = String(url.searchParams.get('data') || 'wa:0');
        const { handleCallback } = await import('./features.js');
        const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM state').first().catch(() => null);
        const out = await handleCallback(env, {
          id: `diagw-${Date.now()}`, data,
          from: { id: as, first_name: 'diag', is_bot: false },
          message: { message_id: Math.floor(Date.now() / 1000), chat: { id: Number(chat), type: 'supergroup', title: 'diag' } },
        }).catch((e) => ({ error: String(e).slice(0, 120) }));
        return new Response(JSON.stringify({ chat, as, data, out, state_before: before?.n ?? null }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · كارت نجم في جروب واحد (لإعادة المحاولة بعد فشل).
      if (url.searchParams.get('dropchat')) {
        const chat = Number(url.searchParams.get('dropchat'));
        const { startDrop } = await import('./stars.js');
        const res = await startDrop(env, chat, { cardId: url.searchParams.get('card') || null }).catch((e) => ({ error: String(e).slice(0, 160) }));
        if (res?.messageId) {
          await env.DB.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
            .bind(`card:next:${chat}`, new Date(Date.now() + 12 * 3600 * 1000).toISOString()).run().catch(() => null);
        }
        return new Response(JSON.stringify({ chat, card: res?.card?.name || null, message_id: res?.messageId || null, error: res?.error || null }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · نزّل كارت النجم في كل الجروبات النشطة (ما عدا المستثنى) وابدأ عدّاد ١٢ ساعة.
      if (url.searchParams.get('dropall')) {
        const skip = new Set(String(url.searchParams.get('skip') || '-1004316047539').split(',').map((x) => x.trim()).filter(Boolean));
        const { startDrop } = await import('./stars.js');
        const rows = await env.DB.prepare('SELECT chat_id, title FROM groups WHERE active = 1 ORDER BY chat_id').all().catch(() => ({ results: [] }));
        const out = [];
        for (const row of rows.results || []) {
          const chatId = String(row.chat_id);
          if (skip.has(chatId)) { out.push({ chat: chatId, title: row.title, skipped: 'excluded' }); continue; }
          const res = await startDrop(env, Number(chatId)).catch((e) => ({ error: String(e).slice(0, 120) }));
          await env.DB.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
            .bind(`card:next:${chatId}`, new Date(Date.now() + 12 * 3600 * 1000).toISOString()).run().catch(() => null);
          out.push({ chat: chatId, title: row.title, card: res?.card?.name || null, message_id: res?.messageId || null, error: res?.error || null, ok: Boolean(res?.messageId) });
        }
        return new Response(JSON.stringify({ results: out }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · رد تيليجرام الحرفي عن عضو في جروب: member=<chat>:<user>
      if (url.searchParams.get('member')) {
        const [chat, user] = String(url.searchParams.get('member')).split(':');
        const res = await call(env, 'getChatMember', { chat_id: chat, user_id: Number(user) }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
        const r = res?.result || {};
        return new Response(JSON.stringify({
          chat, user: Number(user), ok: Boolean(res?.ok), error: res?.error || res?.description || null,
          status: r.status || null,
          user_obj: r.user ? { id: r.user.id, first_name: r.user.first_name, username: r.user.username || null } : null,
          can_pin: r.can_pin_messages ?? null, is_member: r.is_member ?? null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · نص رسالة الفشل زي ما الكود المنشور بيكتبها (قراءة بس، مفيش إرسال).
      if (url.searchParams.get('fail')) {
        const { adminFailText } = await import('./features.js');
        const chat = String(url.searchParams.get('chat') || '');
        const titleRow = chat ? await env.DB.prepare('SELECT title FROM groups WHERE chat_id = ?').bind(chat).first().catch(() => null) : null;
        return new Response(JSON.stringify({
          error: String(url.searchParams.get('fail')),
          action: String(url.searchParams.get('action') || 'رفع مشرف'),
          text: adminFailText(String(url.searchParams.get('action') || 'رفع مشرف'), String(url.searchParams.get('name') || 'عضو'), String(url.searchParams.get('fail')), titleRow?.title || ''),
          chat_title: titleRow?.title || null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · إيه الرسالة المثبّتة حالياً في الجروب؟ (للتأكد إن الزرار اتثبت)
      if (url.searchParams.get('pinned')) {
        const chat = String(url.searchParams.get('pinned'));
        const res = await call(env, 'getChat', { chat_id: chat }).catch((e) => ({ ok: false, error: String(e).slice(0, 80) }));
        const p = res?.result?.pinned_message || null;
        return new Response(JSON.stringify({
          chat, ok: Boolean(res?.ok), pinned: Boolean(p),
          message_id: p?.message_id || null, text: p?.text ? String(p.text).slice(0, 160) : null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · هل البوت أدمن في الجروب (قبل ما نبعت زرار بيتثبت)؟
      if (url.searchParams.get('adminof')) {
        const chat = String(url.searchParams.get('adminof'));
        const me = await getMe(env).catch(() => null);
        const botId = me?.result?.id;
        const res = botId ? await call(env, 'getChatMember', { chat_id: chat, user_id: botId }).catch(() => null) : null;
        const r = res?.result || {};
        return new Response(JSON.stringify({
          chat, bot: botId || null, ok: Boolean(res?.ok), status: r.status || null,
          can_pin: r.can_pin_messages ?? null, can_delete: r.can_delete_messages ?? null, error: res?.error || null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · بعت زرار «الهمسات» الثابت في جروب (مرة واحدة، وبيتثبت لو البوت أدمن).
      if (url.searchParams.get('whisperbtn')) {
        const chat = String(url.searchParams.get('whisperbtn'));
        const as = Number(url.searchParams.get('as') || 0);
        const { ensureWhisperButton } = await import('./whisper-admin.js');
        const before = await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind(`whisperbtn:${chat}`).first().catch(() => null);
        const sent = await ensureWhisperButton(env, chat, as).catch((e) => ({ error: String(e).slice(0, 120) }));
        const after = await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind(`whisperbtn:${chat}`).first().catch(() => null);
        return new Response(JSON.stringify({ chat, as, sent, message_id: after?.value || null, already: Boolean(before), at: after ? 'set' : 'none' }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · تشخيص قراءة الهمسات: بيرجّع نتيجة الفحص على الكود المنشور نفسه.
      // قراءة بس — مفيش أي رسالة بتتبعت.
      if (url.searchParams.get('whoread')) {
        const { canReadWhispers, isOwner } = await import('./owner.js');
        const id = Number(url.searchParams.get('whoread'));
        return new Response(JSON.stringify({
          id,
          owner: isOwner(env, id),
          whisperReader: canReadWhispers(env, id),
          build: 'whisper-reader-2',
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · نوع الشات الحرفي (private/group/supergroup/channel).
      if (url.searchParams.get('chatinfo')) {
        const ids = String(url.searchParams.get('chatinfo')).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6);
        const out = [];
        for (const id of ids) {
          const res = await call(env, 'getChat', { chat_id: id }).catch((e) => ({ ok: false, error: String(e).slice(0, 80) }));
          const r = res?.result || {};
          out.push({ id, ok: Boolean(res?.ok), type: r.type || null, is_forum: r.is_forum ?? null, title: r.title || null, username: r.username || null, error: res?.error || null });
        }
        return new Response(JSON.stringify({ chats: out }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · محمد: البوت بطيء — فين الوركر بينفذ وفين الداتابيز بترد؟
      if (url.searchParams.get('where')) {
        const cf = request.cf || {};
        const t0 = Date.now();
        const probe = await env.DB.prepare('SELECT 1 AS x').first().catch(() => null);
        const d1ms = Date.now() - t0;
        const t1 = Date.now();
        await env.DB.prepare('SELECT key FROM state LIMIT 1').first().catch(() => null);
        const d1ms2 = Date.now() - t1;
        return new Response(JSON.stringify({
          worker: { colo: cf.colo || null, city: cf.city || null, country: cf.country || null, asn: cf.asn || null },
          d1: { probe_ok: Boolean(probe), ms1: d1ms, ms2: d1ms2 },
          placement: env.PLACEMENT_MODE || null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · قراءة بوست في قناة: بنعيد توجيهه لجروب الاختبار ونقرا نصه من رد
      // تيليجرام (البوت مش عنده وسيلة تانية يقرا بيها تاريخ قناة). الوجهة جروب الاختبار بس.
      if (url.searchParams.get('fwd')) {
        const TEST_CHAT = '-1005903404886';
        const [srcArg, midArg] = String(url.searchParams.get('fwd')).split(':');
        const res = await call(env, 'forwardMessage', { chat_id: Number(TEST_CHAT), from_chat_id: Number(srcArg), message_id: Number(midArg) }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
        const msg = res?.result || {};
        return new Response(JSON.stringify({
          from: srcArg,
          message_id: Number(midArg),
          ok: Boolean(res?.ok),
          error: res?.error || null,
          date: msg.date ? new Date(msg.date * 1000).toISOString() : null,
          forward_date: msg.forward_date ? new Date(msg.forward_date * 1000).toISOString() : null,
          origin: msg.forward_origin || null,
          new_id: msg.message_id || null,
          text: msg.text || msg.caption || null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · محمد: «في طريقة نمسح أقدم من ٤٨ ساعة؟» — بنجرّب على جروب الاختبار
      // ونسجّل رد تيليجرام الحرفي. مقفول على جروب الاختبار بس.
      if (url.searchParams.get('del')) {
        const TEST_CHAT = '-1005903404886';
        const [chatArg, midArg] = String(url.searchParams.get('del')).split(':');
        if (String(chatArg) !== TEST_CHAT) return new Response(JSON.stringify({ ok: false, error: 'only_test_chat' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const res = await call(env, 'deleteMessage', { chat_id: Number(chatArg), message_id: Number(midArg) }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
        return new Response(JSON.stringify({ chat: chatArg, message_id: Number(midArg), api: res }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · أدوات تحقق مقفولة على جروب الاختبار بس (key مطلوب زي أي diag):
      //   sendt=<text>              — البوت يبعت رسالة في جروب الاختبار ويرجّع message id
      //   exists=<mid>              — هل الرسالة لسه موجودة؟ (editMessageText: نجاح = موجودة)
      if (url.searchParams.get('sendt') || url.searchParams.get('exists')) {
        const TEST = '-1005903404886';
        if (url.searchParams.get('sendt')) {
          const res = await call(env, 'sendMessage', { chat_id: TEST, text: String(url.searchParams.get('sendt')).slice(0, 400) }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
          return new Response(JSON.stringify({ ok: Boolean(res.ok), message_id: res.result?.message_id || null, error: res.description || res.error || null }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.searchParams.get('exists')) {
          const mid = Number(url.searchParams.get('exists'));
          const res = await call(env, 'editMessageText', { chat_id: TEST, message_id: mid, text: 'موجودة' }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
          return new Response(JSON.stringify({ message_id: mid, exists: Boolean(res.ok), api: res.description || res.error || 'ok' }), { headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({ ok: false, error: 'sim_disabled' }), { status: 400, headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · فك كتم حقيقي: بيمسح صف الكتم ويرجّع صلاحيات العضو في تيليجرام.
      if (url.searchParams.get('unmute')) {
        const [chat, user] = String(url.searchParams.get('unmute')).split(':');
        const { unmute } = await import('./protect.js');
        const res = await unmute(env, chat, Number(user)).catch((e) => ({ ok: false, error: String(e).slice(0, 160) }));
        const after = await call(env, 'getChatMember', { chat_id: chat, user_id: Number(user) }).catch(() => null);
        return new Response(JSON.stringify({
          chat, user: Number(user), ok: Boolean(res?.ok), error: res?.error || null,
          status: after?.result?.status || null, can_send: after?.result?.can_send_messages ?? null,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · مسح بوست من قناة «حبر على ورق» بالـid (مقفول على القناة بس).
      if (url.searchParams.get('delc')) {
        const ALLOWED = new Set(['-1005890976345', '-1005903404886']);
        const [chatArg, midArg] = String(url.searchParams.get('delc')).split(':');
        if (!ALLOWED.has(String(chatArg))) return new Response(JSON.stringify({ ok: false, error: 'only_channel' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const res = await call(env, 'deleteMessage', { chat_id: Number(chatArg), message_id: Number(midArg) }).catch((e) => ({ ok: false, error: String(e).slice(0, 160) }));
        return new Response(JSON.stringify({ chat: chatArg, message_id: Number(midArg), api: res }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · اختبار إن الـfile_id لسه شغال بعد مسح الرسالة المخزّنة:
      // sendfid=<id> بيبعت الفيديو المخزّن على جروب الاختبار ويرجّع message id.
      if (url.searchParams.get('sendfid')) {
        const STAGE = '-1005903404886';
        const id = Number(url.searchParams.get('sendfid'));
        const row = await env.DB.prepare('SELECT id, file_id, caption FROM posts WHERE id = ?').bind(id).first().catch(() => null);
        if (!row?.file_id) return new Response(JSON.stringify({ ok: false, error: 'no_file_id', id }), { status: 404, headers: { 'content-type': 'application/json' } });
        const res = await call(env, 'sendVideo', { chat_id: STAGE, video: row.file_id, ...(row.caption ? { caption: row.caption } : {}), supports_streaming: true }).catch((e) => ({ ok: false, description: String(e).slice(0, 160) }));
        return new Response(JSON.stringify({ id, ok: Boolean(res.ok), message_id: res.result?.message_id || null, description: res.description || null }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · تخزين الفيديو مرة واحدة عند تيليجرام: تنزيل + رفع على جروب الاختبار،
      // ونسجّل file_id على صف البوست. وقت النشر بنبعت الـfile_id — مفيش نت ولا لينك يقع.
      if (url.searchParams.get('stagepost')) {
        const STAGE = '-1005903404886';
        const id = Number(url.searchParams.get('stagepost'));
        const row = await env.DB.prepare('SELECT id, video_url, caption, file_id FROM posts WHERE id = ?').bind(id).first().catch(() => null);
        if (!row) return new Response(JSON.stringify({ ok: false, error: 'no_row', id }), { status: 404, headers: { 'content-type': 'application/json' } });
        if (!row.video_url) return new Response(JSON.stringify({ ok: false, error: 'no_video_url', id }), { status: 400, headers: { 'content-type': 'application/json' } });
        const { uploadVideo } = await import('./video.js');
        const up = await uploadVideo(env, STAGE, row.video_url, { caption: row.caption || '' });
        if (up.ok && up.file_id) {
          await env.DB.prepare('UPDATE posts SET file_id = ?, stage_msg = ? WHERE id = ?').bind(up.file_id, up.message_id || null, id).run().catch(() => null);
        }
        return new Response(JSON.stringify({ id, ...up, buf: undefined }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-30 · ارفع فيديو من لينك مباشر على القناة (رفع multipart حقيقي، مش إرسال بلينك).
      // vidurl=<chat>:<url مشفّر>&caption=..&expect=<بايت> — مقفول على قناة «حبر على ورق» بس.
      if (url.searchParams.get('vidurl')) {
        const CHANNEL = '-1005890976345';
        const raw = String(url.searchParams.get('vidurl'));
        const sep = raw.indexOf(':');
        const chatArg = raw.slice(0, sep);
        const target = decodeURIComponent(raw.slice(sep + 1));
        if (chatArg !== CHANNEL) return new Response(JSON.stringify({ ok: false, error: 'only_channel' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const { uploadVideo } = await import('./video.js');
        const out = await uploadVideo(env, chatArg, target, {
          caption: String(url.searchParams.get('caption') || '').slice(0, 200),
          expect: Number(url.searchParams.get('expect') || 0),
        });
        return new Response(JSON.stringify({ ...out, buf: undefined }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · تشخيص: نبدأ علم دولة محددة في جروب الاختبار (اختبار الإجابات بالظبط).
      if (url.searchParams.get('flag')) {
        const TEST_CHAT = '-1005903404886';
        const name = String(url.searchParams.get('flag')).slice(0, 40);
        const { startFlagNamed } = await import('./arena.js');
        const res = await startFlagNamed(env, { chat: { id: Number(TEST_CHAT), type: 'supergroup' }, from: { id: 1 } }, name).catch((e) => ({ ok: false, error: String(e).slice(0, 100) }));
        return new Response(JSON.stringify(res), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · قياس إنتاجي حقيقي: كام استعلام D1 بيروح على رسالة واحدة؟
      // ?pm=1&text=... — بيشغّل نفس مسار handleUpdate في نفس الـisolate ويرجّع الفرق.
      if (url.searchParams.get('pm')) {
        const TEST_CHAT = '-1005903404886';
        const text = String(url.searchParams.get('text') || 'كلام عادي خالص مش امر').slice(0, 200);
        const { dbHealth } = await import('./store.js');
        const before = dbHealth.ops;
        await handleUpdate(env, {
          update_id: Date.now(),
          message: { message_id: Math.floor(Date.now() / 1000), date: Math.floor(Date.now() / 1000), chat: { id: Number(TEST_CHAT), type: 'supergroup', title: 'اختبار Cyborg' }, from: { id: 999, first_name: 'قياس', is_bot: false }, text },
        }).catch((e) => ({ error: String(e).slice(0, 120) }));
        return new Response(JSON.stringify({ text, ops: dbHealth.ops - before }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · محادثة خاصة تجريبية من غير ما تتبعت أي رسالة لحد:
      // ?pchat=<نص>&as=<id> — بيمشي مسار الخاص الحقيقي، وبيلقط الردود بدل ما يبعتها.
      if (url.searchParams.get('pchat')) {
        const text = String(url.searchParams.get('pchat')).slice(0, 400);
        const as = Number(url.searchParams.get('as') || 777777);
        const realFetch = globalThis.fetch;
        const out = [];
        globalThis.fetch = async (input, init) => {
          const u = typeof input === 'string' ? input : String(input?.url || '');
          if (u.includes('api.telegram.org')) {
            const method = u.split('/').pop().split('?')[0];
            let body = null;
            try { body = init?.body ? JSON.parse(String(init.body)) : null; } catch { body = null; }
            out.push({ method, text: body?.text || body?.caption || null, chat_id: body?.chat_id ?? null });
            return new Response(JSON.stringify({ ok: true, result: { message_id: 900000 + out.length, date: Math.floor(Date.now() / 1000) } }), { headers: { 'content-type': 'application/json' } });
          }
          return realFetch(input, init);
        };
        let err = null;
        // علامة التشخيص: منع تسجيل الرسايل المزيفة في جداول الإنتاج.
        env.__diag = true;
        try {
          await handleUpdate(env, {
            update_id: Date.now(),
            message: { message_id: Math.floor(Date.now() / 1000), date: Math.floor(Date.now() / 1000), chat: { id: as, type: 'private', first_name: 'تجربة' }, from: { id: as, first_name: 'محمد', is_bot: false }, text },
          });
        } catch (e) { err = String(e).slice(0, 200); }
        delete env.__diag;
        globalThis.fetch = realFetch;
        return new Response(JSON.stringify({ text, error: err, replies: out.filter((x) => x.method === 'sendMessage' || x.method === 'sendPhoto').map((x) => x.text) }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · اختبار حقيقي في جروب الاختبار بس: ?pgrp=<نص>&as=<id>&mid=<id>&rtmid=<id>&rtuid=<id>
      // بيمشي مسار الجروب الحقيقي، وبيرجّع كل نداءات تيليجرام ونتيجتها (من غير ما يبعت لأي جروب حقيقي).
      if (url.searchParams.get('pgrp')) {
        const TEST_CHAT = '-1005903404886';
        const chat = String(url.searchParams.get('chat') || TEST_CHAT);
        if (chat !== TEST_CHAT) return new Response(JSON.stringify({ ok: false, error: 'only_test_chat' }), { status: 403, headers: { 'content-type': 'application/json' } });
        const text = String(url.searchParams.get('pgrp')).slice(0, 400);
        const as = Number(url.searchParams.get('as') || 8368500979);
        const mid = Number(url.searchParams.get('mid') || Math.floor(Date.now() / 1000));
        const rtmid = Number(url.searchParams.get('rtmid') || 0);
        const rtuid = Number(url.searchParams.get('rtuid') || 0);
        const realFetch = globalThis.fetch;
        const out = [];
        const t0 = Date.now();
        globalThis.fetch = async (input, init) => {
          const u = typeof input === 'string' ? input : String(input?.url || '');
          const res = await realFetch(input, init);
          if (u.includes('api.telegram.org')) {
            const method = u.split('/').pop().split('?')[0];
            let body = null;
            try { body = init?.body ? JSON.parse(String(init.body)) : null; } catch { body = null; }
            const copy = res.clone();
            let payload = null;
            try { payload = await copy.json(); } catch { payload = null; }
            out.push({ at_ms: Date.now() - t0, method, chat_id: body?.chat_id ?? null, message_id: body?.message_id ?? null, text: body?.text || body?.caption || null, ok: Boolean(payload?.ok), description: payload?.description || null, result_id: payload?.result?.message_id ?? null });
          }
          return res;
        };
        let err = null;
        env.__diag = true;
        try {
          await handleUpdate(env, {
            update_id: Date.now(),
            message: {
              message_id: mid,
              date: Math.floor(Date.now() / 1000),
              chat: { id: Number(chat), type: 'supergroup', title: 'اختبار Cyborg' },
              from: { id: as, first_name: 'محمد', is_bot: false },
              text,
              ...(rtmid && rtuid ? { reply_to_message: { message_id: rtmid, from: { id: rtuid, first_name: 'سارة', is_bot: false }, text: 'رسالة قديمة' } } : {}),
            },
          });
        } catch (e) { err = String(e).slice(0, 200); }
        delete env.__diag;
        globalThis.fetch = realFetch;
        return new Response(JSON.stringify({ text, chat, mid, error: err, total_ms: Date.now() - t0, calls: out }), { headers: { 'content-type': 'application/json' } });
      }

      // 2027-01-02 · قراءة سجل الأوامر التشخيصي: ?cmdlog=<chat_id>&limit=40
      if (url.searchParams.get('cmdlog')) {
        const chat = String(url.searchParams.get('cmdlog'));
        const limit = Math.min(60, Number(url.searchParams.get('limit') || 40) || 40);
        const { readCmdLog } = await import('./cmdlog.js');
        const rows = await readCmdLog(env, chat, limit);
        return new Response(JSON.stringify({ chat, count: rows.length, rows }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-29 · قراءة مفاتيح state ببادئة (تشخيص): ?st=wtok:
      if (url.searchParams.get('st')) {
        const prefix = String(url.searchParams.get('st')).slice(0, 40);
        const rows = await all(env, 'SELECT key, value FROM state WHERE key LIKE ? LIMIT 5', [`${prefix}%`]).catch(() => []);
        return new Response(JSON.stringify({ prefix, count: rows.length, rows: rows.map((r) => ({ key: r.key, value: String(r.value).slice(0, 200) })) }), { headers: { 'content-type': 'application/json' } });
      }

      if (url.searchParams.get('botmsgs')) {
        const chat = String(url.searchParams.get('botmsgs'));
        const { botMessages } = await import('./botlog.js');
        const list = await botMessages(env, chat, Number(url.searchParams.get('hours') || 1));
        return new Response(JSON.stringify({ count: list.length, msgs: list.slice(-20).map((m) => m.t) }), { headers: { 'content-type': 'application/json' } });
      }

      // 2026-12-31 · تشخيص «يوت»: البحث + خدمة Railway بنفس مسار الأمر، وبيرجع نص الرد
      // الحرفي وزمنه. مقفول على جروب الاختبار — مفيش رسالة بتوصل لجروب حقيقي من هنا.
      if (url.searchParams.get('audiotest')) {
        const q = String(url.searchParams.get('audiotest')).slice(0, 120);
        const { serviceDownload } = await import('./audio.js');
        const t0 = Date.now();
        const found = await resolveVideo(q).catch((e) => ({ error: String(e).slice(0, 160) }));
        const tResolve = Date.now() - t0;
        let service = null;
        if (found && found.url) {
          const t1 = Date.now();
          service = await serviceDownload(env, { query: q, url: found.url, chatId: '-1005903404886', replyToMessageId: null, attempts: 1 })
            .catch((e) => ({ ok: false, error: 'throw:' + String(e).slice(0, 160) }));
          service = { ...service, ms: Date.now() - t1 };
        }
        return new Response(JSON.stringify({
          query: q,
          service_url: String(env.AUDIO_SERVICE_URL || ''),
          found,
          resolve_ms: tResolve,
          service,
          total_ms: Date.now() - t0,
        }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · تشخيص صورة اللاعب: اللينك اللي طلع من ويكيبيديا، ورد تيليجرام عليه.
      if (url.searchParams.get('psend')) {
        const name = String(url.searchParams.get('psend'));
        const photo = await wikiPhoto(env, name).catch((e) => 'ERR:' + String(e).slice(0, 80));
        let sent = null;
        if (photo && !String(photo).startsWith('ERR:')) {
          const chat = Number(url.searchParams.get('chat') || 0);
          sent = await sendPhoto(env, chat, photo, 'اختبار صورة').catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
        }
        return new Response(JSON.stringify({ name, photo, sent: sent && { ok: sent.ok, error: sent.error } }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · مفتاح البوستات التلقائية: ?autopost=off | on | status
      if (url.searchParams.get('autopost')) {
        const v = String(url.searchParams.get('autopost'));
        let change = null;
        if (v === 'off' || v === 'on') {
          // 2026-12-31 · كل تغيير بيتسجل: مين (by) ومن أي IP، والقيمة القديمة والجديدة.
          const actor = `diag:${url.searchParams.get('by') || 'unknown'}@${request.headers.get('cf-connecting-ip') || 'no-ip'}`;
          change = await setConfigAudited(env, 'autopost:paused', v === 'off' ? '1' : '0', actor).catch(() => null);
        }
        const pausedNow = await autoPostPaused(env).catch(() => true);
        const lastChange = await first(env, 'SELECT old_value, new_value, actor, at FROM config_audit WHERE key = ? ORDER BY id DESC LIMIT 1', ['autopost:paused']).catch(() => null);
        return new Response(JSON.stringify({ paused: pausedNow, change, last_change: lastChange || null }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · زرار «افتح التطبيق» في بروفايل البوت (OPEN APP) — من غير BotFather.
      // setChatMenuButton متاحة للبوت نفسه، فمش محتاجين حساب محمد.
      if (url.searchParams.get('menubtn')) {
        const action = String(url.searchParams.get('menubtn'));
        if (action === 'get') {
          const out = await call(env, 'getChatMenuButton', {}).catch(() => null);
          return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
        }
        const out = await call(env, 'setChatMenuButton', {
          menu_button: { type: 'web_app', text: 'افتح سايبرج', web_app: { url: 'https://hamy-group-bot.moffr77.workers.dev/app' } },
        }).catch(() => null);
        const after = await call(env, 'getChatMenuButton', {}).catch(() => null);
        return new Response(JSON.stringify({ set: out, after }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · تجربة لعبة سريعة في جروب الاختبار: ?fg=روليت&chat=-100...
      if (url.searchParams.get('fg')) {
        const chatId = Number(url.searchParams.get('chat') || 0);
        const raw = String(url.searchParams.get('fg'));
        const fake = { chat: { id: chatId, type: 'supergroup' }, from: { id: 1, first_name: 'اختبار' } };
        const fast = await handleFastGames(env, fake, { raw }).catch((e) => 'ERR:' + String(e).slice(0, 100));
        const board = fast ? true : await handleBoardGames(env, fake, { raw }).catch((e) => 'ERR:' + String(e).slice(0, 100));
        const handled = fast || board;
        return new Response(JSON.stringify({ chat_id: chatId, raw, handled }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · تنزيل كارت نجم في جروب الاختبار للتأكد إنه بينزل بصورة وأزرار.
      if (url.searchParams.get('drop')) {
        const chatId = Number(url.searchParams.get('drop'));
        const cardId = url.searchParams.get('card') || null;
        const started = await startDrop(env, chatId, { cardId }).catch((e) => ({ error: String(e).slice(0, 120) }));
        return new Response(JSON.stringify({ chat_id: chatId, started }), { headers: { 'content-type': 'application/json' } });
      }

      // ٢٠٢٦-١٢-٢٩ · تجربة موديل واحد وبودي واحد، وبنرجّع رد جوجل الحرفي (status + body).
      if (url.searchParams.get('try')) {
        const k = env.GEMINI_API_KEY_8 || env.GEMINI_API_KEY_7 || env.GEMINI_API_KEY_6 || env.GEMINI_API_KEY_5;
        const m = url.searchParams.get('try');
        const mode = url.searchParams.get('mode') || 'plain';
        const contents = [{ role: 'user', parts: [{ text: 'قول تمام' }] }];
        const body =
          mode === 'system'
            ? { systemInstruction: { parts: [{ text: 'انت بوت مصري' }] }, contents }
            : mode === 'think'
              ? { contents, generationConfig: { temperature: 0.65, maxOutputTokens: 700, thinkingConfig: { thinkingBudget: 0 } } }
              : { contents };
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${k}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const txt = await r.text();
        return new Response(JSON.stringify({ model: m, mode, status: r.status, body: txt.slice(0, 700) }), {
          headers: { 'content-type': 'application/json' },
        });
      }

      // ٢٠٢٦-١٢-٢٩ · قايمة الموديلات المتاحة فعلاً على حساب محمد (بمفتاح diag).
      if (url.searchParams.get('models') === '1') {
        const k = env.GEMINI_API_KEY_8 || env.GEMINI_API_KEY_7 || env.GEMINI_API_KEY_6 || env.GEMINI_API_KEY_5;
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${k}`);
        const j = await r.json().catch(() => ({}));
        const names = (j.models || []).map((m) => String(m.name || '').replace('models/', ''));
        return new Response(JSON.stringify({ status: r.status, count: names.length, models: names }), {
          headers: { 'content-type': 'application/json' },
        });
      }

      // ٢٠٢٦-١٢-٢٩ · لينك دعوة للجروب (بمفتاح diag) — للتأكيد من غير متصفح.
      if (url.searchParams.get('tg') === 'invite') {
        const c = url.searchParams.get('chat') || '';
        if (!c) return Response.json({ ok: false, error: 'chat مطلوب' }, { status: 400 });
        const r = await call(env, 'exportChatInviteLink', { chat_id: c });
        return Response.json({ ok: Boolean(r.ok), link: r.ok ? r.result : null, error: r.error || null });
      }
      const me = await getMe(env);
      const chat = url.searchParams.get('chat');
      let member = null;
      if (chat && me.ok) {
        const res = await call(env, 'getChatMember', { chat_id: chat, user_id: me.result.id });
        member = res.ok
          ? {
              status: res.result.status,
              can_post_messages: res.result.can_post_messages ?? null,
              can_manage_chat: res.result.can_manage_chat ?? null,
              can_send_messages: res.result.can_send_messages ?? null,
            }
          : { error: res.error || 'failed' };
      }
      const info = await getWebhookInfo(env);
      return Response.json({
        bot: me.result?.username || null,
        id: me.result?.id || null,
        member,
        webhook: info.ok
          ? {
              url_set: Boolean(info.result?.url),
              pending_updates: info.result?.pending_update_count ?? null,
              last_error: info.result?.last_error_message ?? null,
              allowed_updates: info.result?.allowed_updates ?? null,
            }
          : { error: info.error || 'failed' },
      });
    }

    if (url.pathname === '/setup') {
      if (!env.SETUP_KEY || url.searchParams.get('key') !== env.SETUP_KEY) {
        return new Response('forbidden', { status: 403 });
      }
      const hook = await setWebhook(env, `${url.origin}/`, env.WEBHOOK_SECRET);
      const info = await getWebhookInfo(env);
      return Response.json({ hook, info: info.result, secret_set: true });
    }


    if (request.method !== 'POST') return new Response('hamy');

    const got = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
    if (!env.WEBHOOK_SECRET || got !== env.WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });

    let update = null;
    try {
      update = await request.json();
    } catch {
      return new Response('ok');
    }
    // أي استثناء هنا كان بيتبلع في صمت: العضو بياخد سكوت ومفيش أثر في أي مكان.
    ctx.waitUntil(handleUpdate(env, update, ctx).catch((e) => noteHandlerError(env, 'update', e)));
    return new Response('ok');
  },

  async scheduled(event, env, ctx) {
    const when = new Date(event.scheduledTime || Date.now());
    // نفس عدّاد القراءات في دورات الكرون.
    const { meterDb } = await import('./store.js');
    meterDb(env);
    // نبض الكرون في D1 — /health بيقراه ويعرف منه إن الدورات لسه بتيجي.
    ctx.waitUntil(
      run(env, "INSERT INTO config (key, value) VALUES ('cron:last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [
        when.toISOString(),
      ]).catch(() => {}),
    );
    // كرون الدقيقة الواحدة للنشر المجدول بس — باقي المهام كل ١٠ دقايق.
    // من غير الفصل ده، كل مهمة كانت بتتنفذ مرتين في الدقيقة اللي بتوافق الاتنين
    // (زي السؤال التلقائي اللي نزل مرتين في نفس الدقيقة).
    if (event.cron === '* * * * *') {
      const paused = await autoPostPaused(env).catch(() => true);
      // 2026-12-31 · النشر متوقف وفيه بوستات فات معادها؟ بنسجلها — عشان الوقفة
      // تبان في رقم بدل ما نكتشفها بعد يومين إن القناة ساكتة.
      if (paused) {
        const dueRow = await first(env, "SELECT COUNT(*) AS n, MIN(due_at) AS oldest FROM posts WHERE sent_at IS NULL AND error IS NULL AND due_at <= ?", [new Date().toISOString()]).catch(() => null);
        if (Number(dueRow?.n || 0) > 0) {
          ctx.waitUntil(run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', ['autopost:blocked:last', JSON.stringify({ at: new Date().toISOString(), due: Number(dueRow.n), oldest: dueRow.oldest || null }), new Date().toISOString()]).catch(() => null));
        }
      }
      // وقت الإيقاف: بنقفل الألعاب/الأسئلة المنتهية بس، ومفيش أي بوست جديد.
      ctx.waitUntil(cronTask(env, 'quiz_timeout', import('./autoquiz.js').then((m) => m.closeExpiredCards(env))));
      ctx.waitUntil(cronTask(env, 'game_timeout', import('./gamestate.js').then((m) => m.gameTimeout(env))));
      // المليون حالته في جدولها، فمحتاجة مسحها الخاص كل دقيقة.
      ctx.waitUntil(cronTask(env, 'million_timeout', import('./million.js').then((m) => m.sweepMillion(env))));
      // جلسات المذاكرة: البوت بينادي لما الوقت يخلص.
      ctx.waitUntil(cronTask(env, 'study', import('./study.js').then((m) => m.studyTick(env))));
      // إذاعة القرآن: دفعة آيات كل دقيقة.
      ctx.waitUntil(cronTask(env, 'radio', import('./radio.js').then((m) => m.radioTick(env))));
      ctx.waitUntil(cronTask(env, 'audio', pollAudioJobs(env)));
      // 2026-12-29 · مسح برومبتات الهمسة من الجروبات بعد دقيقة.
      // 2027-01-01 · الدالة كانت موجودة ومفيش حد بيناديها — السطر اتشال من الكرون
      // والكومنت فضل، فبرومبت «🔒 همسة لـ …» كان بيفضل في الجروب للأبد.
      ctx.waitUntil(cronTask(env, 'whisper_prompt', sweepWhisperPrompts(env)));

      // 2026-12-30 · «منشن الكل» بقى في كرون الدقيقة: ١٠ رسايل/دقيقة في الأول وبيزيد
      // لحد ٢٠ — على كرون الـ١٠ دقايق كان ١٥٧٣ عضو هياخدوا ~٢٠ دقيقة.
      ctx.waitUntil(cronTask(env, 'tags', drainTagQueue(env)));
      if (!paused) {
        ctx.waitUntil(cronTask(env, 'posts', import('./publish.js').then((m) => m.sendDue(env))));
        ctx.waitUntil(cronTask(env, 'feed', import('./publish.js').then((m) => m.feedTask(env))));
        ctx.waitUntil(cronTask(env, 'cards', cardsTick(env)));
      } else {
        // مقفول: الكروت بتنزل في جروب الاختبار بس (عشان نقدر نجرّب).
        ctx.waitUntil(cronTask(env, 'cards', cardsTick(env, { only: AUTO_POST_ALLOW })));
      }
      return;
    }
    // النشر المجدول مش هنا: كرون الدقيقة الواحدة هو المسؤول عنه، والاستدعاء التاني
    // في نفس الدقيقة كان ممكن يبعت نفس البوست مرتين.
    ctx.waitUntil(cronTask(env, 'feed', import('./publish.js').then((m) => m.feedTask(env))));
    ctx.waitUntil(cronTask(env, 'reminders', drainReminders(env)));
    ctx.waitUntil(cronTask(env, 'ai_usage', cleanupAiUsage(env)));
    ctx.waitUntil(cronTask(env, 'cleanup', cleanup(env)));
    // سجل الرسايل بيتنضف من اللي عدّى ٤٨ ساعة — تيليجرام مش بيسمح بمسحه بعد كده أصلًا.
    ctx.waitUntil(cronTask(env, 'msg_log', pruneLog(env)));
    ctx.waitUntil(cronTask(env, 'chat_memory', pruneMemory(env)));
    ctx.waitUntil(cronTask(env, 'downloads', import('./download.js').then((m) => m.cleanupDownloads(env))));
    const paused5 = await autoPostPaused(env).catch(() => true);
    if (!paused5) {
      ctx.waitUntil(cronTask(env, 'daily', runDaily(env)));
        ctx.waitUntil(cronTask(env, 'cup', cupTick(env)));
      ctx.waitUntil(cronTask(env, 'kings', kingsTick(env)));
      ctx.waitUntil(cronTask(env, 'titles', titlesTick(env)));
      ctx.waitUntil(cronTask(env, 'challenge', import('./challenge.js').then((m) => m.challengeTick(env))));
      if (when.getUTCMinutes() % 10 === 0) {
        ctx.waitUntil(cronTask(env, 'autoquiz', import('./autoquiz.js').then((m) => m.runAutoQuiz(env))));
      }
    }
    // 2027-01-01 · البلوك ده كان متكرر حرفيًا تحت (cup/kings/titles/challenge/autoquiz)،
    // فكل مهمة كانت بتتنفذ مرتين في نفس الدقيقة — والسؤال التلقائي كان بينزل سؤالين
    // في نفس الثانية في الجروب. اتشال التكرار، والمرة الواحدة بس هي اللي باقية.
    ctx.waitUntil(cronTask(env, 'games', expireGames(env)));
    ctx.waitUntil(cronTask(env, 'game_log', expireGameLog(env)));
    // 2026-12-29: all auto-posting is gated behind the same pause switch.
    // تذكير الصلاة مش بوست تلقائي: مقفول لكل جروب افتراضيًا، وبس الأدمن بيشغّله لجروبه.
    ctx.waitUntil(cronTask(env, 'salah', import('./salah-reminder.js').then((m) => m.runSalahReminder(env))));
  },
};
