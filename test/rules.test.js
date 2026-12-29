import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup, getSettings, forgetSettings } from '../src/store.js';
import {
  PRESETS,
  applyPatch,
  applyPreset,
  handleRulesCommand,
  lawsOf,
  presetById,
  presetCard,
  rulesCallback,
  rulesCard,
} from '../src/rules.js';

const OWNER = 1;
let n = 0;

const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
}).message;

const press = (chat, userId, data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + n,
    from: { id: userId, first_name: 'عضو' + userId },
    data,
    message: { message_id: 66, chat: { id: chat, type: 'supergroup' } },
  },
}).callback_query;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('٥ أنواع وكل واحد ٨ قوانين بالظبط', () => {
  assert.equal(PRESETS.length, 5);
  for (const preset of PRESETS) {
    const laws = lawsOf(preset);
    assert.equal(laws.length, 8, `${preset.id}: ${laws.length} قانون`);
    for (const law of laws) assert.ok(law[1] && law[1].length > 5, law[0]);
  }
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, 5);
});

test('النص اللي بيتعرض هو نفسه اللي بيتطبق', () => {
  const preset = presetById('strict');
  const settings = { locks: { links: false }, penalty: 'delete', welcome: { enabled: false } };
  const next = applyPatch(settings, preset);
  assert.equal(next.locks.links, true);
  assert.equal(next.locks.mentions, true);
  assert.equal(next.penalty, 'kick');
  assert.equal(next.rules.preset, 'strict');
  assert.equal(settings.locks.links, false, 'الإعدادات الأصلية متتلمسش');
  const laws = lawsOf(preset).map((l) => l[1]);
  assert.ok(laws.includes('الروابط: مقفولة'));
  assert.ok(laws.includes('العقوبة: طرد'));
});

test('باكدج التكرار بيتكتب صح في القانون', () => {
  const study = presetById('study');
  const flood = lawsOf(study).find((l) => l[0] === 'حد التكرار');
  assert.match(flood[1], /4 رسالة في 10 ثانية/);
});

test('اعتماد النوع بيحفظ الإعدادات فعلاً', async () => {
  const { env, chat } = await scene();
  const before = await getSettings(env, chat);
  assert.equal(before.locks.links, false);
  const res = await applyPreset(env, chat, 'balanced');
  assert.equal(res.ok, true);
  forgetSettings(chat);
  const after = await getSettings(env, chat);
  assert.equal(after.locks.links, true);
  assert.equal(after.locks.media, true);
  assert.equal(after.penalty, 'warn');
  assert.equal(after.rules.preset, 'balanced');
  assert.equal((await applyPreset(env, chat, 'nope')).reason, 'unknown');
});

test('الكارت بيعرض الخمسة، وكارت النوع بيعرض قوانينه', () => {
  const home = rulesCard('fun');
  for (const preset of PRESETS) assert.ok(home.text.includes(preset.name), preset.name);
  assert.match(home.text, /هزار<\/b> ✅/);
  assert.equal(home.keyboard.inline_keyboard.length, 5);

  const card = presetCard(presetById('study'), null);
  assert.match(card.text, /قواعد مذاكرة/);
  assert.equal(card.text.split('\n').filter((l) => /^\d+\. /.test(l)).length, 8);
  const datas = card.keyboard.inline_keyboard.flat().map((b) => b.callback_data);
  assert.deepEqual(datas, ['rl:apply:study', 'rl:home']);
});

test('«القواعد» للمشرفين بس، وفي الخاص ممنوعة، وأي كلام تاني مش أمر', async () => {
  const { env, calls, chat } = await scene();
  await handleRulesCommand(env, msg(chat, 11, 'القواعد'), { raw: 'القواعد', admin: false });
  assert.match(String(calls.at(-1).body.text), /للمشرفين بس/);

  await handleRulesCommand(env, msg(chat, 1, 'القواعد'), { raw: 'القواعد', admin: true });
  assert.match(String(calls.at(-1).body.text), /القواعد الجاهزة/);
  assert.ok(calls.at(-1).body.reply_markup);

  const priv = { ...msg(999, 11, 'القواعد'), chat: { id: 999, type: 'private' } };
  await handleRulesCommand(env, priv, { raw: 'القواعد', admin: true });
  assert.match(String(calls.at(-1).body.text), /في الجروب/);

  assert.equal(await handleRulesCommand(env, msg(chat, 1, 'كاس'), { raw: 'كاس', admin: true }), false);
});

test('الأزرار: معاينة، اعتماد، ورجوع — والمشرف بس اللي يعتمد', async () => {
  const { env, calls, db, chat } = await scene();
  await handleRulesCommand(env, msg(chat, 1, 'القواعد'), { raw: 'القواعد', admin: true });

  assert.equal(await rulesCallback(env, press(chat, 11, 'rl:show:strict'), { isAdmin: false }), true);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /للمشرفين/.test(String(c.body.text))));

  assert.equal(await rulesCallback(env, press(chat, 1, 'rl:show:strict'), { isAdmin: true }), true);
  const preview = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(preview.body.text), /قواعد صارم/);

  assert.equal(await rulesCallback(env, press(chat, 1, 'rl:apply:strict'), { isAdmin: true }), true);
  forgetSettings(chat);
  const saved = await getSettings(env, chat);
  assert.equal(saved.rules.preset, 'strict');
  assert.equal(saved.penalty, 'kick');
  assert.ok(calls.some((c) => c.method === 'sendMessage' && /اتعمدت قواعد صارم/.test(String(c.body.text))));

  assert.equal(await rulesCallback(env, press(chat, 1, 'rl:home'), { isAdmin: true }), true);
  const home = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(home.body.text), /القواعد الجاهزة/);

  assert.equal(await rulesCallback(env, press(chat, 1, 'bk:home'), { isAdmin: true }), false);
});

test('الوصل الحقيقي: «القواعد» من الجروب وزر الاعتماد', async () => {
  const { handleUpdate } = await import('../src/index.js');
  const { env, calls, chat } = await scene();
  await handleUpdate(env, { update_id: 9201, message: msg(chat, OWNER, 'القواعد') });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(card.body.text), /القواعد الجاهزة/);

  await handleUpdate(env, { update_id: 9202, callback_query: press(chat, OWNER, 'rl:apply:light') });
  forgetSettings(chat);
  const saved = await getSettings(env, chat);
  assert.equal(saved.rules.preset, 'light');
});
