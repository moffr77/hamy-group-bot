// الترحيب الجديد والبحث عن الأغاني — بالنقر الفعلي والرد الفعلي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1;
const NEWBIE = 4321;
const msg = (chat, uid, text, extra = {}) => ({
  update_id: Math.floor(Math.random() * 1e9),
  message: { message_id: Math.floor(Math.random() * 1e6), date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: uid, first_name: 'سارة' }, text, ...extra },
});

test('عضو جديد: كارت ترحيب بصورة و5 أزرار', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const s = await getSettings(env, chat);
  s.welcome = { enabled: true };
  await saveSettings(env, chat, s);
  await handleUpdate(env, msg(chat, NEWBIE, undefined, { new_chat_members: [{ id: NEWBIE, first_name: 'سارة' }] }));
  const photo = sent(calls, 'sendPhoto').at(-1);
  assert.ok(photo, 'الترحيب بيتبعت بصورة');
  assert.match(photo.body.caption, /سارة/, 'الاسم موجود');
  const markup = typeof photo.body.reply_markup === 'string' ? JSON.parse(photo.body.reply_markup) : photo.body.reply_markup;
  const buttons = markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.deepEqual(buttons, ['c:quran', 'c:games', 'c:points', 'w:rules', 'c:salah'], 'القرآن والألعاب والنقط والقوانين والمواقيت');
  assert.doesNotMatch(photo.body.caption, /مفيش صورة|الآيدي/, 'مفيش كلام تقني في الكارت');
});

test('زرار القوانين بيرد بالقوانين', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await handleUpdate(env, {
    update_id: 11,
    callback_query: { id: 'cb1', from: { id: NEWBIE, first_name: 'سارة' }, data: 'w:rules', message: { message_id: 5, chat: { id: chat, type: 'supergroup' } } },
  });
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /قوانين الجروب/);
});

test('بحث أغنية: صورة + اسم + مدة + لينك، ومفيش تنزيل', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('itunes.apple.com')) {
      return { ok: true, json: async () => ({ results: [{ trackName: 'أهواك', artistName: 'عبد الحليم حافظ', collectionName: 'أغاني', trackTimeMillis: 225000, artworkUrl100: 'https://x/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/x' }] }) };
    }
    return realFetch(url, init);
  };
  await handleUpdate(env, msg(chat, NEWBIE, 'اغنية اهواك'));
  globalThis.fetch = realFetch;
  const photo = sent(calls, 'sendPhoto').at(-1);
  assert.ok(photo, 'بيتبعت بصورة');
  assert.match(photo.body.caption, /أهواك/);
  assert.match(photo.body.caption, /عبد الحليم/);
  assert.match(photo.body.caption, /3:45/);
  const markup = typeof photo.body.reply_markup === 'string' ? JSON.parse(photo.body.reply_markup) : photo.body.reply_markup;
  const btn = markup.inline_keyboard.flat()[0];
  assert.equal(btn.url, 'https://music.apple.com/x', 'لينك مش ملف');
  assert.ok(!photo.body.document, 'مفيش تنزيل');
});

test('بحث مالوش نتيجة: رسالة واضحة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).includes('itunes.apple.com') ? { ok: true, json: async () => ({ results: [] }) } : realFetch(url, init));
  await handleUpdate(env, msg(chat, NEWBIE, 'اغنية كلام فارغ اوي'));
  globalThis.fetch = realFetch;
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /مش لاقي/);
});
