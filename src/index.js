// Cyborg — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, leaveChat, deleteMessage, answerCallback, editMessage } from './tg.js';
import { budget, first, all, getSettings, registerGroup, deactivateGroup, touchMember, addPoints, run, dbStatus, seenRecently, markSeen, cleanupState, noteHandlerError, bumpCommand, commandStats } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { displayName, escapeHtml, floodKey, messageText, normalise } from './text.js';
import { sendMainCard, sendWelcome } from './features.js';
import { matchAdminCommand } from './admin-words.js';
import { GROUP_WELCOME, sendCard } from './cards.js';
import { handleConfessionDm } from './games.js';
import { handleFileMessage } from './files.js';
import { logMessage, pruneLog } from './purge.js';
import { pollAudioJobs, resolveVideo, newJob, writeRequest } from './audio.js';
import { handlePanelCallback, handlePanelText } from './panel.js';
import { runDaily } from './daily.js';
import { isChatAdmin } from './admins.js';
import { expireGames, expireGameLog } from './gamestate.js';
import { awardMessageXp, drainReminders } from './extra.js';
import { fillWhisper } from './features.js';
import { aiProvider, cleanupAiUsage, groupQuestion, handleAiGroup, handleMemoryCommand, handleReaction } from './ai.js';
import { autoVoice, handleVoiceRequest, warnVoice } from './tts.js';
import { handleGroupHumor } from './ai.js';
import { isQuizAnswer } from './autoquiz.js';
import { addGateChannelSmart, getGate, isSubscribed, looksLikeBotUse, markChannelSeen, recheckGate, sendGate } from './subgate.js';
import { openPage, openSurah, openSurahAudio, sendAyahOfDay, handleWhisperDm } from './features.js';
import { MINI_HTML, handleAppApi } from './miniapp.js';
import { surahKeyboard, menuText, surahNumberOnPage } from './quran.js';
import { autoPromoteOwner } from './admins.js';
import { isOwner } from './owner.js';
import { answerQuizText, handleArenaCallback, handleArenaMessage } from './arena.js';
import {
  drainTagQueue,
  handlePrivate,
  handleCallback,
  handleCommand,
  onJoinRequest,
  onNewMembers,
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

function maybeTouch(env, chatId, user) {
  if (!user || user.is_bot) return;
  const key = `${chatId}:${user.id}`;
  const last = touched.get(key) || 0;
  if (Date.now() - last < TOUCH_TTL_MS) return;
  touched.set(key, Date.now());
  if (touched.size > 5000) touched.clear();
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

export async function handleUpdate(env, update) {
  if (!update) return { ok: true };

  // ترقية صاحب البوت تلقائيًا لما يدخل جروب البوت فيه أدمن.
  if (update.chat_member) {
    const cm = update.chat_member;
    const who = cm.new_chat_member?.user;
    const chatId = cm.chat?.id;
    const status = String(cm.new_chat_member?.status || '');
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
    if (cq.from?.id !== ownerId && cq.message?.chat?.type === 'private') {
      const sub = await isSubscribed(env, cq.from.id);
      if (sub.gate && !sub.ok) {
        await answerCallback(env, cq.id, 'اشترك في القناة الأول 🚪');
        await sendGate(env, cq.message?.chat?.id || cq.from.id, cq.from.id, sub);
        return { ok: true };
      }
    }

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
      }
    }
    return { ok: true };
  }

  const message = update.message;
  if (!message) return { ok: true };

  // الخاص: صراحة مستنية، أو قايمة الأزرار
  if (message.chat.type === 'private') {
    if (!message.from?.is_bot) {
      // البوابة في الخاص بس: محدش يستخدم البوت في الخاص غير لما يخش القنوات.
      if (message.from.id !== Number(env.OWNER_ID || 0)) {
        const sub = await isSubscribed(env, message.from.id);
        if (sub.gate && !sub.ok) {
          await sendGate(env, message.chat.id, message.from.id, sub);
          return { ok: true };
        }
      }
      if (await handleArenaMessage(env, message)) return { ok: true };
      if (await handleWhisperDm(env, message)) return { ok: true };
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
    await autoVoice(env, message, { newMember: true }).catch(() => {});
    return res;
  }

  const settings = await getSettings(env, message.chat.id);
  const chatId = message.chat.id;
  const user = message.from;

  maybeTouch(env, chatId, user);
  // سجل آي دي الرسايل (من غير نص) — أساس أمر «مسح <رقم>».
  await logMessage(env, chatId, message.message_id, user?.id).catch(() => {});

  const muted = await isMuted(env, chatId, user.id);
  if (muted && message.message_id) {
    await deleteMessage(env, chatId, message.message_id);
    return { ok: true };
  }

  if (settings.locked && message.message_id && !(await isChatAdmin(env, chatId, user?.id))) {
    await deleteMessage(env, chatId, message.message_id);
    // عدّاد بسيط: كام رسالة اتمسحت في وضع القفل.
    run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at', [
      `lockdel:${chatId}`, '1', new Date().toISOString(),
    ]).catch(() => {});
    return { ok: true };
  }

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
    const pendKey = `wpend:${chatId}:${message.from.id}`;
    const pend = await first(env, 'SELECT value FROM state WHERE key = ?', [pendKey]).catch(() => null);
    if (pend?.value) {
      await run(env, 'DELETE FROM state WHERE key = ?', [pendKey]).catch(() => {});
      const filled = await fillWhisper(env, message, pend.value).catch(() => false);
      if (filled) return { ok: true };
    }
  }

  // إجابة كويز بالكتابة بدل الزرار — قبل أي معالجة تانية.
  if (await answerQuizText(env, message).catch(() => false)) return { ok: true };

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
  const readOnly = READ_ONLY_WHILE_GAME.includes(normalise(messageText(message)).trim());
  if (!adminWhileGame && !readOnly && (await handleArenaMessage(env, message))) return { ok: true };
  if (await handleFileMessage(env, message, { settings })) return { ok: true };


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
  let handled = false;
  try {
    handled = await handleCommand(env, message, { state, settings });
  } catch (e) {
    if (cmdKey) await bumpCommand(env, cmdKey, false).catch(() => {});
    throw e;
  }
  if (handled && cmdKey) await bumpCommand(env, cmdKey, true).catch(() => {});
  if (handled) return { ok: true };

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

  if (await handleVoiceRequest(env, message)) return { ok: true };
  if (await handleGroupHumor(env, message)) return { ok: true };
  await autoVoice(env, message).catch(() => {});
  if (await handleMemoryCommand(env, message)) return { ok: true };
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
      // صحة الداتابيز: عدد العمليات، وعدد الأخطاء، وآخر خطأ في الأيزوليت ده،
      // وآخر خطأ اتسجل في D1 نفسها عشان يبان من أي isolate تاني.
      let stored = null;
      const row = await first(env, "SELECT value FROM config WHERE key = 'db_last_error'");
      try { stored = row?.value ? JSON.parse(row.value) : null; } catch { stored = null; }
      const db = dbStatus();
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
        const rows = await all(env, "SELECT key, value FROM config WHERE key LIKE 'cron:task:%'");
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
      const warn = [];
      if (!me.ok) warn.push('telegram');
      if (recentHandlerError) warn.push('handler_error');
      if (webhook.matches === false) warn.push('webhook_url');
      if (webhook.last_error) warn.push('webhook_error');
      if (cron.ok === false) warn.push('cron_stale');
      for (const [name, res] of Object.entries(tasks)) {
        if (res && res.ok === false) warn.push(`cron_task:${name}`);
      }
      return Response.json({
        ok: Boolean(me.ok),
        bot: me.result?.username || null,
        storage: Boolean(env.DB),
        ai: aiProvider(env) || 'off',
        db: { ...db, last_error_stored: stored },
        cron,
        webhook,
        handlers,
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
    if (url.pathname === '/diag') {
      const saved = await first(env, "SELECT value FROM config WHERE key = 'diag:key'").catch(() => null);
      const key = String(saved?.value || '');
      if (!key || url.searchParams.get('key') !== key) return new Response('forbidden', { status: 403 });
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

    // فحص مؤقت: هل يوتيوب بيرد على الوركر نفسه (IP كلاودفلير)؟
    // قراءة بس — مفيش أي إرسال ولا تعديل.
    if (url.pathname === '/yt') {
      const saved = await first(env, "SELECT value FROM config WHERE key = 'diag:key'").catch(() => null);
      const key = String(saved?.value || '');
      if (!key || url.searchParams.get('key') !== key) return new Response('forbidden', { status: 403 });
      const vid = String(url.searchParams.get('v') || 'EgmXTmj62ic');
      const K = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
      const clients = {
        ANDROID: { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'ar' },
        IOS: { clientName: 'IOS', clientVersion: '19.09.3', deviceModel: 'iPhone14,3', hl: 'ar' },
        TV: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'ar' },
        MWEB: { clientName: 'MWEB', clientVersion: '2.20240304.08.00', hl: 'ar' },
      };
      const out = {};
      for (const [name, client] of Object.entries(clients)) {
        const res = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${K}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0' },
          body: JSON.stringify({ videoId: vid, context: { client } }),
          signal: AbortSignal.timeout(12000),
        }).catch((e) => ({ status: 0, text: async () => String(e) }));
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        const audio = (body?.streamingData?.adaptiveFormats || []).filter((f) => String(f.mimeType || '').startsWith('audio'));
        out[name] = { http: res.status, status: body?.playabilityStatus?.status || null, audio: audio.length, has_url: audio.some((f) => f.url) };
      }
      // محاولة تانية: صفحة المشاهدة واستخراج ytInitialPlayerResponse
      const page = await fetch(`https://www.youtube.com/watch?v=${vid}&hl=ar`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) }).catch(() => null);
      const html = page ? await page.text().catch(() => '') : '';
      const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
      let pageInfo = { http: page?.status || 0, has_response: Boolean(m), audio: 0 };
      if (m) {
        try {
          const pr = JSON.parse(m[1]);
          const audio = (pr?.streamingData?.adaptiveFormats || []).filter((f) => String(f.mimeType || '').startsWith('audio'));
          pageInfo = { http: page.status, has_response: true, status: pr?.playabilityStatus?.status || null, audio: audio.length, has_url: audio.some((f) => f.url) };
        } catch {
          pageInfo.has_response = false;
        }
      }
      return Response.json({ vid, clients: out, page: pageInfo });
    }

    // فحص حقيقي على تيليجرام بجروب الاختبار بس: بيرجّع رد تيليجرام نفسه (message_id ونص).
    // المفتاح من config زي /diag، والجروب مثبّت في الكود — مش ممكن يبعت لحتة تانية.
    if (url.pathname === '/probe') {
      const saved = await first(env, "SELECT value FROM config WHERE key = 'diag:key'").catch(() => null);
      const key = String(saved?.value || '');
      if (!key || url.searchParams.get('key') !== key) return new Response('forbidden', { status: 403 });
      // جروب الاختبار بس: القيمة من config (probe:chat) وإلا الآيدي القديم.
      const cfgChat = await first(env, "SELECT value FROM config WHERE key = 'probe:chat'").catch(() => null);
      const CHAT = Number(cfgChat?.value || -5235880963);
      const action = String(url.searchParams.get('action') || '');
      const { logMessage: logIt, purgeMessages } = await import('./purge.js');
      const { sendMyRank } = await import('./features.js');
      const who = { id: Number(url.searchParams.get('user') || 0), first_name: String(url.searchParams.get('name') || 'عضو') };
      if (action === 'rank') {
        const res = await sendMyRank(env, CHAT, who);
        return Response.json({ action, ok: res?.ok ?? false, message_id: res?.result?.message_id ?? null, text: res?.result?.text ?? null, error: res?.error ?? null });
      }
      if (action === 'seed') {
        const n = Math.min(Number(url.searchParams.get('n') || 20), 200);
        const ids = [];
        for (let i = 0; i < n; i += 1) {
          const res = await sendMessage(env, CHAT, `🧪 رسالة اختبار ${i + 1} من ${n} — هتتمسح.`);
          if (res?.ok && res.result?.message_id) {
            ids.push(res.result.message_id);
            await logIt(env, CHAT, res.result.message_id, 0);
          }
        }
        return Response.json({ action, asked: n, seeded: ids.length, first: ids[0] ?? null, last: ids[ids.length - 1] ?? null });
      }
      if (action === 'purge') {
        const n = Number(url.searchParams.get('n') || 0);
        const res = await purgeMessages(env, CHAT, n);
        return Response.json({ action, ...res });
      }
      if (action === 'msg') {
        // رسالة حقيقية في جروب الاختبار: بنشغّل نفس المسار وبنرجّع ردود تيليجرام الفعلية.
        const text = String(url.searchParams.get('text') || '');
        const uid = Number(url.searchParams.get('user') || 0);
        const replyTo = Number(url.searchParams.get('reply') || 0);
        const mid = Number(url.searchParams.get('mid') || 0) || Math.floor(Math.random() * 900000) + 100000;
        const update = {
          update_id: Date.now(),
          message: {
            message_id: mid,
            date: Math.floor(Date.now() / 1000),
            chat: { id: CHAT, type: 'supergroup', title: 'اختبار Cyborg' },
            from: { id: uid, first_name: 'probe' + uid },
            text,
            ...(replyTo ? { reply_to_message: { message_id: replyTo, from: { id: 8222029829, first_name: 'member' } } } : {}),
          },
        };
        const orig = globalThis.fetch;
        const seen = [];
        globalThis.fetch = async (u, init = {}) => {
          const res = await orig(u, init);
          try {
            const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
            seen.push({ method: String(u).split('/').pop(), body });
          } catch {
            seen.push({ method: String(u).split('/').pop(), body: {} });
          }
          return res;
        };
        try {
          await handleUpdate(env, update);
        } finally {
          globalThis.fetch = orig;
        }
        const keep = ['sendMessage', 'sendPhoto', 'restrictChatMember', 'banChatMember', 'unbanChatMember', 'promoteChatMember', 'demoteChatMember', 'deleteMessage', 'deleteMessages', 'pinChatMessage', 'unpinChatMessage'];
        const st = await getSettings(env, CHAT).catch(() => null);
        return Response.json({
          action,
          text,
          locked: Boolean(st?.locked),
          calls: seen.filter((x) => keep.includes(x.method)).map((x) => ({ method: x.method, text: x.body.text || null, to: x.body.chat_id || null })),
        });
      }
      if (action === 'audio') {
        const q = String(url.searchParams.get('q') || '').trim();
        const found = await resolveVideo(q);
        if (!found) return Response.json({ action, q, found: false });
        const id = await newJob(env, { chatId: CHAT, userId: 0, query: q });
        const wrote = await writeRequest(env, id, { id, url: found.url, query: q, chat_id: CHAT });
        return Response.json({ action, q, found, via: found.via, url: found.url, id, wrote });
      }
      if (action === 'audiocheck') {
        const res = await pollAudioJobs(env);
        return Response.json({ action, res });
      }
      if (action === 'raw') {
        // فحص حد تيليجرام نفسه: بنبعت النداء زي ما هو وبنجيب رد تيليجرام.
        const ids = String(url.searchParams.get('ids') || '').split(',').map((x) => Number(x)).filter(Boolean);
        const res = await call(env, 'deleteMessages', { chat_id: CHAT, message_ids: ids });
        return Response.json({ action, sent: ids.length, ok: Boolean(res?.ok), error: res?.ok ? null : String(res?.error || '') });
      }
      if (action === 'exists') {
        const ids = String(url.searchParams.get('ids') || '').split(',').map((x) => Number(x)).filter(Boolean);
        const out = [];
        for (const id of ids) {
          const res = await call(env, 'editMessageReplyMarkup', { chat_id: CHAT, message_id: id, reply_markup: { inline_keyboard: [] } });
          out.push({ id, exists: Boolean(res?.ok), error: res?.ok ? null : String(res?.error || '').slice(0, 80) });
        }
        return Response.json({ action, results: out });
      }
      return Response.json({ action, error: 'unknown action' }, { status: 400 });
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
    ctx.waitUntil(handleUpdate(env, update).catch((e) => noteHandlerError(env, 'update', e)));
    return new Response('ok');
  },

  async scheduled(event, env, ctx) {
    const when = new Date(event.scheduledTime || Date.now());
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
      ctx.waitUntil(cronTask(env, 'posts', import('./publish.js').then((m) => m.sendDue(env))));
      ctx.waitUntil(cronTask(env, 'feed', import('./publish.js').then((m) => m.feedTask(env))));
      // الأسئلة اللي وقتها خلص: بنقفلها ونكتب الإجابة الصح.
      ctx.waitUntil(cronTask(env, 'quiz_timeout', import('./autoquiz.js').then((m) => m.closeExpiredCards(env))));
      // نفس الحكاية لألعاب الأرينا اللي ليها تايمر (سؤال / صح-غلط).
      ctx.waitUntil(cronTask(env, 'game_timeout', import('./gamestate.js').then((m) => m.gameTimeout(env))));
      // طلبات «يوت»: بنشوف لو الـworkflow خلّص وبنبعت الأغنية.
      ctx.waitUntil(cronTask(env, 'audio', pollAudioJobs(env)));
      return;
    }
    // النشر المجدول مش هنا: كرون الدقيقة الواحدة هو المسؤول عنه، والاستدعاء التاني
    // في نفس الدقيقة كان ممكن يبعت نفس البوست مرتين.
    ctx.waitUntil(cronTask(env, 'feed', import('./publish.js').then((m) => m.feedTask(env))));
    ctx.waitUntil(cronTask(env, 'tags', drainTagQueue(env)));
    ctx.waitUntil(cronTask(env, 'reminders', drainReminders(env)));
    ctx.waitUntil(cronTask(env, 'ai_usage', cleanupAiUsage(env)));
    ctx.waitUntil(cronTask(env, 'cleanup', cleanup(env)));
    // سجل الرسايل بيتنضف من اللي عدّى ٤٨ ساعة — تيليجرام مش بيسمح بمسحه بعد كده أصلًا.
    ctx.waitUntil(cronTask(env, 'msg_log', pruneLog(env)));
    ctx.waitUntil(cronTask(env, 'downloads', import('./download.js').then((m) => m.cleanupDownloads(env))));
    ctx.waitUntil(cronTask(env, 'daily', runDaily(env)));
    ctx.waitUntil(cronTask(env, 'games', expireGames(env)));
    ctx.waitUntil(cronTask(env, 'game_log', expireGameLog(env)));
    // تذكير الصلاة على النبي ﷺ — بيتشيك كل دورة وبيبعت لما الـ١٧ ساعة تخلص
    ctx.waitUntil(cronTask(env, 'salah', import('./salah-reminder.js').then((m) => m.runSalahReminder(env))));
    // سؤال تلقائي كل ١٠ دقايق في الجروبات النشطة
    if (when.getUTCMinutes() % 10 === 0) {
      ctx.waitUntil(cronTask(env, 'autoquiz', import('./autoquiz.js').then((m) => m.runAutoQuiz(env))));
    }
  },
};
