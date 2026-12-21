// Cyborg — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, leaveChat, deleteMessage, answerCallback, editMessage } from './tg.js';
import { budget, first, getSettings, registerGroup, deactivateGroup, touchMember, addPoints, run } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { displayName, escapeHtml, floodKey, messageText, normalise } from './text.js';
import { sendMainCard } from './features.js';
import { GROUP_WELCOME, sendCard } from './cards.js';
import { handleConfessionDm } from './games.js';
import { handleFileMessage } from './files.js';
import { handlePanelCallback, handlePanelText } from './panel.js';
import { runDaily } from './daily.js';
import { isChatAdmin } from './admins.js';
import { expireGames, expireGameLog } from './gamestate.js';
import { drainReminders } from './extra.js';
import { aiProvider, cleanupAiUsage, groupQuestion, handleAiGroup, handleMemoryCommand, handleReaction } from './ai.js';
import { autoVoice, handleVoiceRequest, warnVoice } from './tts.js';
import { handleGroupHumor } from './ai.js';
import { addGateChannelSmart, getGate, isSubscribed, looksLikeBotUse, markChannelSeen, recheckGate, sendGate } from './subgate.js';
import { openPage, openSurah, openSurahAudio, sendAyahOfDay, handleWhisperDm } from './features.js';
import { MINI_HTML, handleAppApi } from './miniapp.js';
import { surahKeyboard, menuText, surahNumberOnPage } from './quran.js';
import { handleArenaCallback, handleArenaMessage } from './arena.js';
import {
  drainTagQueue,
  handlePrivate,
  handleCallback,
  handleCommand,
  onJoinRequest,
  onNewMembers,
} from './features.js';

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
  reacted.set(key, Date.now());
  if (reacted.size > 5000) reacted.clear();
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

    // بوابة الاشتراك لباقي الأزرار
    if (cq.from?.id !== ownerId) {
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
    await autoVoice(env, message, { newMember: true }).catch(() => {});
    return res;
  }

  const settings = await getSettings(env, message.chat.id);
  const chatId = message.chat.id;
  const user = message.from;

  maybeTouch(env, chatId, user);

  const muted = await isMuted(env, chatId, user.id);
  if (muted && message.message_id) {
    await deleteMessage(env, chatId, message.message_id);
    return { ok: true };
  }

  if (settings.locked && message.message_id && !(await isChatAdmin(env, chatId, user?.id))) {
    await deleteMessage(env, chatId, message.message_id);
    return { ok: true };
  }

  const flooding = settings.locks?.flood ? isFlooding(floodKey(message)) : false;
  const violations = violationsFor(message, settings, { flood: flooding });
  if (violations.length) {
    const violation = violations[0];
    const steps = await punish(env, message, settings, violation, { actor: user.id });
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

  // الاشتراك الإجباري: الأدمن بيكمل عادي، والباقي بيتقفل عليه استخدام البوت.
  const gate = await getGate(env);
  if (gate.channels.length && user.id !== Number(env.OWNER_ID || 0)) {
    let usesBot = looksLikeBotUse(message);
    if (!usesBot && groupQuestion(env, message)) usesBot = true;
    if (!usesBot) {
      const game = await first(env, 'SELECT 1 AS x FROM game_state WHERE chat_id = ?', [chatId]);
      usesBot = Boolean(game);
    }
    if (usesBot) {
      const sub = await isSubscribed(env, user.id);
      if (sub.gate && !sub.ok && !(await isChatAdmin(env, chatId, user.id))) {
        await sendGate(env, chatId, user.id, sub);
        return { ok: true };
      }
    }
  }

  if (await handleArenaMessage(env, message)) return { ok: true };
  if (await handleFileMessage(env, message, { settings })) return { ok: true };


  const handled = await handleCommand(env, message, { state, settings });
  if (handled) return { ok: true };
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
  await run(env, 'DELETE FROM counters WHERE day < ?', [new Date(Date.now() - 30 * day).toISOString().slice(0, 10)]);
  return true;
}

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
      return Response.json({
        ok: Boolean(me.ok),
        bot: me.result?.username || null,
        storage: Boolean(env.DB),
        ai: aiProvider(env) || 'off',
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
      return Response.json({ bot: me.result?.username || null, id: me.result?.id || null, member });
    }

    // ---- TEST ONLY ----
    if (url.pathname === '/sim' && url.searchParams.get('key') === 'SIMK7Q2') {
      const chat = url.searchParams.get('chat');
      const op = url.searchParams.get('op') || 'state';
      const out = { op, chat, calls: [] };
      const realFetch = globalThis.fetch;
      const j = async (u, init) => {
        const res = await realFetch(u, init);
        let data = null;
        try { data = await res.clone().json(); } catch {}
        let body = {};
        try { body = JSON.parse(init.body); } catch {}
        out.calls.push({ method: String(u).split('/').pop(), body, result: data });
        return res;
      };
      if (op === 'del') {
        for (const id of String(url.searchParams.get('ids') || '').split(',').filter(Boolean)) {
          out.calls.push({ del: id, result: await call(env, 'deleteMessage', { chat_id: chat, message_id: Number(id) }) });
        }
      }
      if (op === 'run') {
        const steps = JSON.parse(url.searchParams.get('steps') || '[]');
        let patched = false;
        try { globalThis.fetch = j; patched = true; } catch { patched = false; }
        out.capture = patched;
        try {
          for (const step of steps) {
            const from = { id: Number(env.OWNER_ID), first_name: 'محمد', is_bot: false };
            const update = { update_id: Math.floor(Math.random() * 1e6), message: { message_id: Math.floor(Math.random() * 1e6), date: Math.floor(Date.now() / 1000), chat: { id: Number(chat), type: 'supergroup', title: 'sim' }, from, text: step.text, ...(step.quoted ? { reply_to_message: { message_id: 5, from: { id: 777, first_name: 'عضو' }, text: step.quoted } } : {}) } };
            await handleUpdate(env, update);
          }
        } finally {
          if (patched) globalThis.fetch = realFetch;
        }
      }
      return Response.json(out);
    }
    // ---- /TEST ONLY ----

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
    ctx.waitUntil(handleUpdate(env, update).catch(() => {}));
    return new Response('ok');
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(drainTagQueue(env).catch(() => {}));
    ctx.waitUntil(drainReminders(env).catch(() => {}));
    ctx.waitUntil(cleanupAiUsage(env).catch(() => {}));
    ctx.waitUntil(cleanup(env).catch(() => {}));
    ctx.waitUntil(import('./download.js').then((m) => m.cleanupDownloads(env)).catch(() => {}));
    ctx.waitUntil(runDaily(env).catch(() => {}));
    ctx.waitUntil(expireGames(env).catch(() => {}));
    ctx.waitUntil(expireGameLog(env).catch(() => {}));
    // تذكير الصلاة على النبي ﷺ — بيتشيك كل دورة وبيبعت لما الـ١٧ ساعة تخلص
    ctx.waitUntil(import('./salah-reminder.js').then((m) => m.runSalahReminder(env)).catch(() => {}));
    // سؤال تلقائي كل ١٠ دقايق في الجروبات النشطة
    if (new Date(event.scheduledTime || Date.now()).getUTCMinutes() % 10 === 0) {
      ctx.waitUntil(import('./autoquiz.js').then((m) => m.runAutoQuiz(env)).catch(() => {}));
    }
  },
};
