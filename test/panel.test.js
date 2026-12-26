import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent } from './fake.js';
import { getSettings, registerGroup } from '../src/store.js';
import {
  dashboardCaption,
  groupCaption,
  handlePanelCallback,
  handlePanelText,
  openDashboard,
  openGroupPanel,
  rememberedGroup,
} from '../src/panel.js';
import { handlePrivate } from '../src/features.js';

const OWNER = 1;
const ADMIN = 9;
const STRANGER = 44;

function cb(chatId, userId, data) {
  return {
    id: 'cb-' + Math.random().toString(36).slice(2),
    from: { id: userId, first_name: 'محمد' },
    data,
    message: { message_id: 12, chat: { id: userId, type: 'private' } },
  };
}

function lastCaption(calls) {
  const last = calls.filter((c) => c.method === 'sendPhoto' || c.method === 'editMessageText').at(-1);
  return last?.body?.caption || last?.body?.text || '';
}

function buttonsOf(calls) {
  const photo = sent(calls, 'sendPhoto').at(-1);
  return JSON.parse(photo.body.reply_markup).inline_keyboard.flat();
}

async function withGroup(env, title = 'جروب المذاكرة') {
  const chat = uniqueChat();
  await registerGroup(env, chat, title, OWNER);
  return chat;
}

test('اللوحة بتعرض كل جروبات صاحب البوت وحالة كل واحد', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = await withGroup(env, 'جروب الصحاب');
  const settings = await getSettings(env, chat);
  settings.locks.links = true;
  settings.welcome.enabled = true;
  const { saveSettings } = await import('../src/store.js');
  await saveSettings(env, chat, settings);

  await openDashboard(env, OWNER);
  const caption = lastCaption(calls);
  assert.match(caption, /لوحة التحكم/);
  assert.match(caption, /جروبات البوت: <b>1<\/b>/);
  assert.match(caption, /1 قفل شغال/);
  const buttons = buttonsOf(calls);
  assert.ok(buttons.some((b) => b.callback_data === `p:${chat}:home`), 'كل جروب ليه زرار');
  assert.ok(buttons.some((b) => /جروب الصحاب/.test(b.text)), 'اسم الجروب على الزرار');
  assert.equal(buttons.at(-1).text.includes('رجوع'), true, 'آخر زرار في اللوحة رجوع');
});

test('غير المشرف ميقدرش يغيّر إعداد بالضغط على زرار', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = await withGroup(env);

  await handlePanelCallback(env, cb(chat, STRANGER, `p:${chat}:lock:links`));
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, false, 'الغريب مايقفلش حاجة');
  const toast = sent(calls, 'answerCallbackQuery').at(-1);
  assert.match(toast.body.text, /مش من جروباتك|مشرف/);
});

test('المشرف بيقفل رابط من الخاص والإعداد بيتحفظ والتبويب بيرجع محدّث', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = await withGroup(env);

  await handlePanelCallback(env, cb(chat, ADMIN, `p:${chat}:lock:links`));
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, true);
  const caption = lastCaption(calls);
  assert.match(caption, /الحماية/);
  assert.match(caption, /1 من 9/);
  assert.match(caption, /🔒 روابط/);
});

test('حماية جاهزة قوية بتقفل كل حاجة', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = await withGroup(env);
  await handlePanelCallback(env, cb(chat, ADMIN, `p:${chat}:preset:strong`));
  const settings = await getSettings(env, chat);
  for (const key of ['links', 'forwards', 'mentions', 'words', 'flood', 'media', 'stickers', 'gifs']) {
    assert.equal(settings.locks[key], true, key);
  }
});

test('الإنذارات بتلف 1 لـ5 وبعدها ترجع لأول واحدة', async () => {
  const { env } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = await withGroup(env);
  const seen = [];
  for (let i = 0; i < 6; i += 1) {
    await handlePanelCallback(env, cb(chat, ADMIN, `p:${chat}:wl`));
    seen.push((await getSettings(env, chat)).warn_limit);
  }
  assert.deepEqual(seen, [4, 5, 1, 2, 3, 4]);
});

test('تبويب الإحصاءات بيقرا من قاعدة البيانات مش من الذاكرة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = await withGroup(env);
  const { run } = await import('../src/store.js');
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, warnings, last_seen) VALUES (?, ?, ?, ?, ?, ?)', [
    chat, 900, 'سارة', 12, 2, new Date().toISOString(),
  ]);
  await openGroupPanel(env, ADMIN, chat, 'stats');
  const caption = lastCaption(calls);
  assert.match(caption, /الأعضاء: 1/);
  assert.match(caption, /إنذارات: 2/);
  assert.match(caption, /سارة 12/);
});

test('نص الترحيب بيتعدّل من الخاص بعد ما يفتح اللوحة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = await withGroup(env);
  await openGroupPanel(env, ADMIN, chat, 'features');
  assert.equal(rememberedGroup(ADMIN), chat);

  const handled = await handlePanelText(env, {
    chat: { id: ADMIN, type: 'private' },
    from: { id: ADMIN, first_name: 'محمد' },
    text: 'ترحيب أهلًا {NAME} في {GROUP} 🌿',
  });
  assert.equal(handled, true);
  const settings = await getSettings(env, chat);
  assert.equal(settings.welcome.text, 'أهلًا {NAME} في {GROUP} 🌿');
  assert.match(sent(calls, 'sendMessage').at(-1).body.text, /اتحفظ/);
});

test('كلمة «لوحة التحكم» في الخاص بتفتح اللوحة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  await withGroup(env, 'جروب تاني');
  await handlePrivate(env, { chat: { id: OWNER, type: 'private' }, from: { id: OWNER, first_name: 'محمد' }, text: 'لوحة التحكم' });
  assert.match(lastCaption(calls), /لوحة التحكم/);
});

test('لوحة فاضية بتقول للناس تضيف البوت مش بتطلع شاشة فاضية', () => {
  const text = dashboardCaption({ groups: [], statuses: {}, page: 0, cap: 70 });
  assert.match(text, /مفيش جروبات/);
});

test('كارت الجروب بيعرض الأقفال والمميزات والعقوبة', () => {
  const text = groupCaption({
    title: 'جروب',
    chatId: -100,
    settings: { locks: { links: true }, penalty: 'mute', warn_limit: 3, warn_action: 'kick', welcome: { enabled: true }, games: { enabled: false } },
    stats: { members: 5, warnings: 1, mutes: 0 },
    tab: 'home',
  });
  assert.match(text, /1 من 9/);
  assert.match(text, /كتم/);
  assert.match(text, /الترحيب: شغال/);
  const locks = groupCaption({
    title: 'جروب',
    chatId: -100,
    settings: { locks: { links: true }, penalty: 'mute' },
    tab: 'locks',
  });
  assert.match(locks, /🔒 روابط/);
  assert.match(locks, /الحماية: 1 من 9/);
  const stats = groupCaption({ title: 'جروب', chatId: -100, settings: {}, stats: { members: 5 }, tab: 'stats' });
  assert.match(stats, /<code>-100<\/code>/);
});
