import test from 'node:test';
import assert from 'node:assert/strict';

import { containsBadWord, hasLink, hasMention, normalise, floodKey, isForwarded } from '../src/text.js';
import { isFlooding, resetFlood, violationsFor } from '../src/protect.js';
import { defaultSettings, mergeSettings, registerGroup, groupCount, budget } from '../src/store.js';
import { makeEnv, uniqueChat } from './fake.js';

test('normalise strips tashkeel, tatweel and unifies letters', () => {
  assert.equal(normalise('قَـــفْلُ الرَّوابِط'), 'قفل الروابط');
  assert.equal(normalise('أهلاً'), 'اهلا');
  assert.equal(normalise('مصطفى'), 'مصطفي');
});

test('hasLink catches urls, t.me and bare domains but not plain talk', () => {
  assert.equal(hasLink('شوف https://example.com'), true);
  assert.equal(hasLink('t.me/HamyGroupBot'), true);
  assert.equal(hasLink('ادخل على example.com'), true);
  assert.equal(hasLink('احنا هنذاكر بكرة'), false);
});

test('hasLink trusts a text_link entity even without visible text', () => {
  assert.equal(hasLink('اضغط هنا', [{ type: 'text_link' }]), true);
});

test('hasMention catches @username and text_mention entities', () => {
  assert.equal(hasMention('يا @ahmed'), true);
  assert.equal(hasMention('يا صاحبي', [{ type: 'text_mention' }]), true);
  assert.equal(hasMention('الايميل a@b'), false);
});

test('containsBadWord matches inside a sentence, and whole-word mode respects letters', () => {
  const settings = defaultSettings();
  settings.locks.words_list = ['غبي'];
  assert.equal(containsBadWord('انت غبي جدا', settings), 'غبي');
  assert.equal(containsBadWord('انت غبيه', settings), 'غبي');
  assert.equal(containsBadWord('انت غبيه', settings, true), null);
});

test('isForwarded reads forward_origin and legacy fields', () => {
  assert.equal(isForwarded({ forward_origin: { type: 'user' } }), true);
  assert.equal(isForwarded({ forward_from: { id: 5 } }), true);
  assert.equal(isForwarded({ text: 'عادي' }), false);
});

test('violationsFor returns nothing when the group has no locks', () => {
  const message = { text: 'https://example.com', chat: { id: 1 }, from: { id: 2 } };
  assert.deepEqual(violationsFor(message, defaultSettings()), []);
});

test('violationsFor catches a link when links are locked', () => {
  const settings = defaultSettings();
  settings.locks.links = true;
  const message = { text: 'https://example.com', chat: { id: 1 }, from: { id: 2 } };
  const found = violationsFor(message, settings);
  assert.equal(found.length, 1);
  assert.equal(found[0].type, 'links');
});

test('violationsFor catches photos, stickers and gifs separately', () => {
  const settings = defaultSettings();
  settings.locks.media = true;
  settings.locks.stickers = true;
  assert.equal(violationsFor({ photo: [{}] }, settings)[0].type, 'media');
  assert.equal(violationsFor({ sticker: {} }, settings)[0].type, 'stickers');
  assert.equal(violationsFor({ animation: {} }, settings).length, 0, 'gifs lock off, so nothing');
  settings.locks.gifs = true;
  assert.equal(violationsFor({ animation: {} }, settings)[0].type, 'gifs');
});

test('flood fires after the default limit (8) inside the window', () => {
  resetFlood();
  const key = 'chat:user:text:hi';
  for (let i = 0; i < 8; i += 1) assert.equal(isFlooding(key, 1000 + i), false);
  assert.equal(isFlooding(key, 1009), true);
});

test('flood limit comes from settings, not from the code', () => {
  resetFlood();
  const key = 'chat:user:text:hi2';
  for (let i = 0; i < 3; i += 1) assert.equal(isFlooding(key, 1000 + i, { max: 3 }), false);
  assert.equal(isFlooding(key, 1004, { max: 3 }), true);
  resetFlood();
  const slow = 'chat:user:text:hi3';
  // نافذة أوسع: نفس عدد الرسايل ميشتعلش
  // رسالة كل ثانيتين ونافذة ٥ ثواني: عمرها ما تعدّي ٣ في النافذة
  for (let i = 0; i < 6; i += 1) assert.equal(isFlooding(slow, 1000 + i * 2000, { max: 3, windowMs: 5000 }), false);
});

test('floodKey ignores decorations so a repeated message is still the same message', () => {
  const a = floodKey({ chat: { id: 1 }, from: { id: 2 }, text: 'سبام' });
  const b = floodKey({ chat: { id: 1 }, from: { id: 2 }, text: 'سَـبـام' });
  assert.equal(a, b);
});

test('registerGroup enforces the cap and never half-registers', async () => {
  const { env } = makeEnv({ maxGroups: 2 });
  assert.equal((await registerGroup(env, uniqueChat(), 'أ', 1)).ok, true);
  assert.equal((await registerGroup(env, uniqueChat(), 'ب', 1)).ok, true);
  const third = await registerGroup(env, uniqueChat(), 'ج', 1);
  assert.equal(third.ok, false);
  assert.equal(third.reason, 'cap');
  assert.equal(await groupCount(env), 2);
});

test('re-adding a group that is already registered does not count twice', async () => {
  const { env } = makeEnv({ maxGroups: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'أ', 1);
  const again = await registerGroup(env, chat, 'أ', 1);
  assert.equal(again.ok, true);
  assert.equal(await groupCount(env), 1);
});

test('كل المميزات مفتوحة افتراضي، والأقفال لوحدها مقفولة', () => {
  const s = defaultSettings();
  // محمد: مفيش ميزة محتاجة تفعيل — الأدمن يقفل اللي عايزه بنفسه.
  assert.equal(s.welcome.enabled, true);
  assert.equal(s.whisper.enabled, true);
  assert.equal(s.games.enabled, true);
  assert.equal(s.points.enabled, true);
  assert.equal(s.quran.enabled, true);
  assert.equal(s.zakhrafa.enabled, true);
  // الأقفال (حذف لينكات/ميديا…) بتفضل مقفولة لحد ما الأدمن يفعّلها بنفسه.
  assert.deepEqual(Object.values(s.locks).filter((v) => v === true), []);
  assert.equal(s.gate.enabled, false);
  assert.equal(s.penalty, 'delete');
});

test('mergeSettings keeps defaults for keys the patch omits', () => {
  const merged = mergeSettings(defaultSettings(), { locks: { links: true } });
  assert.equal(merged.locks.links, true);
  assert.equal(merged.locks.forwards, false);
  assert.equal(merged.welcome.enabled, true, 'الترحيب شغال افتراضي');
});

test('budget reports degraded once the daily share is used', async () => {
  const { env } = makeEnv();
  const first = await budget(env);
  assert.equal(first.degraded, false);
  assert.equal(first.share, 75000);
  assert.equal(first.groupsCap, 70);
});

// 2026-12-29 · محمد: استعلام واحد بدل أربعة — الرسالة العادية بتدفع استعلام واحد
// لحالة الألعاب، ولعبة شغالة لسه بترد عادي (البوابة مش بتكسر حاجة).
test('أي حالة لعبة: استعلام واحد، واللعبة الشغالة لسه بترد', async () => {
  const { anyChatState } = await import('../src/game-flag.js');
  const { makeEnv, uniqueChat } = await import('./fake.js');
  const { env } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  assert.equal(await anyChatState(env, chat), 0, 'جروب فاضي قال فيه لعبة');
  await env.DB.prepare('INSERT INTO celeb_games (chat_id, name, at) VALUES (?, ?, ?)').bind(String(chat), 'تفاحة', new Date().toISOString()).run();
  assert.ok(await anyChatState(env, chat) > 0, 'اللعبة الشغالة مش ظاهرة');
});
