// Cyborg — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, leaveChat, deleteMessage, answerCallback, editMessage } from './tg.js';
import { budget, getSettings, registerGroup, deactivateGroup, touchMember, run, all } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { displayName, escapeHtml, floodKey, messageText, normalise } from './text.js';
import { GROUP_WELCOME, sendCard } from './cards.js';
import { handleConfessionDm } from './games.js';
import { handleFileMessage } from './files.js';
import { handlePanelCallback, handlePanelText } from './panel.js';
import { runDaily } from './daily.js';
import { isChatAdmin } from './admins.js';
import { expireGames, expireGameLog } from './gamestate.js';
import { openSurah, sendAyahOfDay } from './features.js';
import { MINI_HTML, handleAppApi } from './miniapp.js';
import { surahKeyboard, menuText } from './quran.js';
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
    return { ok: true };
  }

  if (update.chat_join_request) {
    const settings = await getSettings(env, update.chat_join_request.chat.id);
    return onJoinRequest(env, update, settings);
  }

  if (update.callback_query) {
    if (String(update.callback_query.data || '').startsWith('p:')) return handlePanelCallback(env, update.callback_query);
    const qdata = String(update.callback_query.data || '');
    if (qdata.startsWith('q:')) {
      const cb = update.callback_query;
      const chatId = cb.message?.chat?.id;
      const parts = qdata.slice(2).split(':');
      if (parts[0] === 'p') {
        const page = Math.max(0, Number(parts[1] || 0));
        await answerCallback(env, cb.id, '');
        return editMessage(env, chatId, cb.message.message_id, menuText(page), { reply_markup: surahKeyboard(page) });
      }
      if (parts[0] === 'ayah') {
        await answerCallback(env, cb.id, '');
        return sendAyahOfDay(env, chatId);
      }
      if (parts[0] === 'search') {
        await answerCallback(env, cb.id, '');
        return sendMessage(env, chatId, '🔎 اكتب: ابحث في القرآن <الكلمة> — مثال: ابحث في القرآن الصبر');
      }
      await answerCallback(env, cb.id, 'ثانية واحدة 📖');
      return openSurah(env, chatId, Number(parts[0]));
    }
    if (await handleArenaCallback(env, update.callback_query)) return { ok: true };
    return handleCallback(env, update.callback_query, {});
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
      if (await handleArenaMessage(env, message)) return { ok: true };
      if (await handleConfessionDm(env, message)) return { ok: true };
      if (await handleFileMessage(env, message, { isPrivate: true })) return { ok: true };
      if (await handlePanelText(env, message)) return { ok: true };
      return handlePrivate(env, message);
    }
    return { ok: true };
  }

  if (message.chat.type !== 'group' && message.chat.type !== 'supergroup') return { ok: true };
  if (message.from?.is_bot) return { ok: true };

  const state = await budget(env);

  if (message.new_chat_members?.length) {
    const settings = await getSettings(env, message.chat.id);
    return onNewMembers(env, message, settings);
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

  if (await handleArenaMessage(env, message)) return { ok: true };
  if (await handleFileMessage(env, message, { settings })) return { ok: true };


  const handled = await handleCommand(env, message, { state, settings });
  if (handled) return { ok: true };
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
        ai: 'off',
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

    // مؤقت: اختبار طرد/رجوع حي (بيتشال بعد الاختبار)
    if (url.pathname === '/diag') {
      if (!env.DIAG_KEY || url.searchParams.get('key') !== env.DIAG_KEY) return new Response('forbidden', { status: 403 });
      const a = url.searchParams.get('a') || 'status';
      const chat = url.searchParams.get('chat');
      const u = Number(url.searchParams.get('u') || 0);
      const st = async () => {
        const r = await call(env, 'getChatMember', { chat_id: chat, user_id: u });
        return r.ok ? r.result.status : 'err:' + (r.error || '');
      };
      if (a === 'status') return Response.json({ user: u, status: await st() });
      if (a === 'kick') {
        const before = await st();
        const ban = await call(env, 'banChatMember', { chat_id: chat, user_id: u });
        const afterBan = await st();
        const unban = await call(env, 'unbanChatMember', { chat_id: chat, user_id: u, only_if_banned: true });
        const afterUnban = await st();
        return Response.json({ user: u, before, ban: ban.ok, afterBan, unban: unban.ok, afterUnban, errors: [ban.error, unban.error].filter(Boolean) });
      }
      if (a === 'link') {
        const r = await call(env, 'exportChatInviteLink', { chat_id: chat });
        return Response.json({ ok: r.ok, link: r.result || null, error: r.error || null });
      }
      if (a === 'say') {
        const text = url.searchParams.get('text') || '';
        const r = await call(env, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML' });
        return Response.json({ ok: r.ok, message_id: r.result?.message_id || null, error: r.error || null });
      }
      return Response.json({ error: 'unknown action' }, { status: 400 });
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
    ctx.waitUntil(handleUpdate(env, update).catch(() => {}));
    return new Response('ok');
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(drainTagQueue(env).catch(() => {}));
    ctx.waitUntil(cleanup(env).catch(() => {}));
    ctx.waitUntil(import('./download.js').then((m) => m.cleanupDownloads(env)).catch(() => {}));
    ctx.waitUntil(runDaily(env).catch(() => {}));
    ctx.waitUntil(expireGames(env).catch(() => {}));
    ctx.waitUntil(expireGameLog(env).catch(() => {}));
  },
};
