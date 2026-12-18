// حامي — بوت جروبات مستقل: Worker منفصل، توكن منفصل، تخزين منفصل.
import { call, setWebhook, getWebhookInfo, getMe, sendMessage, leaveChat, deleteMessage } from './tg.js';
import { budget, getSettings, registerGroup, deactivateGroup, touchMember, run } from './store.js';
import { isFlooding, isMuted, punish, violationNote, violationsFor, announce } from './protect.js';
import { floodKey, messageText, normalise } from './text.js';
import { handleConfessionDm, handleGameCallback, handleGameMessage } from './games.js';
import {
  drainTagQueue,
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
      `آسف، حامي وصل للحد اللي بيقدر يخدمه دلوقتي (${res.cap} جروب). مش هينفع أشتغل هنا صح، فمش هفضل معلّق في الجروب.`,
    );
    await leaveChat(env, chatId);
    return res;
  }
  await sendMessage(
    env,
    chatId,
    'أهلًا 👋 أنا <b>حامي</b>.\n' +
      'اكتب <b>الاعدادات</b> عشان تفتح الأقفال والعقوبات، أو <b>حماية جاهزه</b> وتختار خفيفة أو متوسطة أو قوية.\n' +
      'لازم أكون مشرف بصلاحية مسح الرسايل وحظر الأعضاء عشان الحماية تشتغل.',
  );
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
        await announce(env, message.chat.id, '✏️ رسالة اتعدّلت بعد ما اتبعتت — اتمسحت.');
      }
    }
    return { ok: true };
  }

  const message = update.message;
  if (!message) return { ok: true };

  // الخاص: صراحة مستنية، أو رد قصير يعرّف بالبوت
  if (message.chat.type === 'private') {
    if (!message.from?.is_bot) {
      if (await handleConfessionDm(env, message)) return { ok: true };
      await sendMessage(
        env,
        message.chat.id,
        'أنا <b>حامي</b> — بوت جروبات.\nضيفني لجروبك وارفعني مشرف، وبعدها اكتب <b>الاعدادات</b> في الجروب.',
      );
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
      await announce(env, chatId, 'مشغول شوية دلوقتي — الألعاب والنقط راجعة بعد شوية.');
      return { ok: true };
    }
  }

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
