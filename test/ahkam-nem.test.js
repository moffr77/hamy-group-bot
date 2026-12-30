// 2026-12-30 · «أحكام»: «نعم» = «ابدا الحكم» بالظبط، والقفل للي بدأ اللعبة بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf } from './fake.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 8368500979, HOST = 3001, P2 = 3002, P3 = 3003, OTHER = 3004;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });

async function playing() {
  const box = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  await handleUpdate(box.env, msg(chat, HOST, 'احكام'));
  await handleUpdate(box.env, msg(chat, P2, 'انا'));
  await handleUpdate(box.env, msg(chat, P3, 'انا'));
  return { ...box, chat };
}

const last = (calls, before) => calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join('\n');

test('«نعم» من اللي بدأ اللعبة بيبدأ جولة زي «ابدا الحكم»', async () => {
  const { env, chat, calls } = await playing();
  const before = calls.length;
  await handleUpdate(env, msg(chat, HOST, 'نعم'));
  const out = last(calls, before);
  assert.match(out, /الجولة ١|الجولة 1/, '«نعم» مابدأتش جولة: ' + out);
  assert.match(out, /الحاكم/, 'مفيش حاكم: ' + out);
});

test('«نعم» من غير اللي بدأ اللعبة بيترفض', async () => {
  const { env, chat, calls } = await playing();
  const before = calls.length;
  await handleUpdate(env, msg(chat, P2, 'نعم'));
  const out = last(calls, before);
  assert.match(out, /اللي فتح اللعبة بس/, 'عضو تاني قدر يبدأ: ' + out);
  assert.ok(!/الجولة/.test(out), 'بدأت جولة من غير صاحبها: ' + out);
});

test('القفل للي بدأ اللعبة بس', async () => {
  const { env, chat, calls } = await playing();
  let before = calls.length;
  await handleUpdate(env, msg(chat, OTHER, 'الغاء'));
  let out = last(calls, before);
  assert.match(out, /القفل للي بدأ اللعبة بس/, 'عضو تاني قفل اللعبة: ' + out);
  before = calls.length;
  await handleUpdate(env, msg(chat, HOST, 'الغاء'));
  out = last(calls, before);
  assert.ok(!/القفل للي بدأ/.test(out), 'صاحب اللعبة ما قدرش يقفلها: ' + out);
});

test('كارت النجم: جروب مستثنى (رسايل قناة) مبيحاولش ينزّل فيه', async () => {
  const { CARD_SKIP } = await import('../src/stars.js');
  assert.ok(CARD_SKIP.has('-2073945976264'), 'جروب الكتب مش مستثنى');
  assert.match(CARD_SKIP.get('-2073945976264'), /قناة/, 'السبب مش مكتوب');
  // 2026-12-30 · جروب المذاكرة: ممنوع أي كارت فيه (قرار محمد).
  assert.ok(CARD_SKIP.has('-1004316047539'), 'جروب المذاكرة مش مستثنى');
  assert.match(CARD_SKIP.get('-1004316047539'), /مذاكرة/, 'سبب استثناء جروب المذاكرة مش مكتوب');
});
