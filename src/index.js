// Cyborg — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, leaveChat, deleteMessage } from './tg.js';
import { budget, getSettings, registerGroup, deactivateGroup, touchMember, run } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { displayName, escapeHtml, floodKey, messageText, normalise } from './text.js';
import { GROUP_WELCOME, sendCard } from './cards.js';
import { handleConfessionDm, handleGameCallback, handleGameMessage } from './games.js';
import { handleFileMessage } from './files.js';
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
    if (await handleGameCallback(env, update.callback_query)) return { ok: true };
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
      if (await handleGameMessage(env, message)) return { ok: true };
      if (await handleConfessionDm(env, message)) return { ok: true };
      if (await handleFileMessage(env, message, { isPrivate: true })) return { ok: true };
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

  if (await handleFileMessage(env, message, { settings })) return { ok: true };

  if (await handleGameMessage(env, message)) return { ok: true };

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

    if (url.pathname === '/health') {
      const me = await getMe(env);
      return Response.json({
        ok: Boolean(me.ok),
        bot: me.result?.username || null,
        storage: Boolean(env.DB),
        ai: 'off',
      });
    }

    if (url.pathname === '/dlprobe') {
      if (url.searchParams.get('k') !== 'dl-7a31c9e2f4') return new Response('forbidden', { status: 403 });
      const { resolve, sizeOf, INSTANCES } = await import('./download.js');
      const target = url.searchParams.get('url');
      const audio = url.searchParams.get('audio') === '1';
      if (!target) return Response.json({ instances: INSTANCES });
      const got = await resolve(env, target, { audio });
      const size = got.ok ? await sizeOf(got.url) : 0;
      return Response.json({ target, audio, ok: got.ok, instance: got.instance, filename: got.filename, size, ms: got.ms, tried: got.tried });
    }

    if (url.pathname === '/dltest') {
      if (url.searchParams.get('k') !== 'dl-7a31c9e2f4') return new Response('forbidden', { status: 403 });
      const { deliver } = await import('./download.js');
      const target = url.searchParams.get('url');
      const chat = url.searchParams.get('chat');
      const name = url.searchParams.get('name') || 'file';
      if (!target || !chat) return Response.json({ error: 'url and chat required' });
      const out = await deliver(env, chat, { url: target, filename: name, instance: 'manual' });
      return Response.json(out);
    }

    if (url.pathname === '/dlclean') {
      if (url.searchParams.get('k') !== 'dl-7a31c9e2f4') return new Response('forbidden', { status: 403 });
      const chat = url.searchParams.get('chat');
      const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean);
      const out = [];
      for (const id of ids) {
        const res = await deleteMessage(env, chat, Number(id));
        out.push({ id, ok: res.ok, error: res.description || null });
      }
      return Response.json(out);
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
  },
};
