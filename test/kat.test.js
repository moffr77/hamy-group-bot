// «كت» — سؤال خفيف بأربع اختيارات من بنك ١٠٠٠٠، والتصويت بيتجمع صح.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { KAT } from '../src/kat-data.js';
import { PLAYABLE } from '../src/kat.js';

const HOST = 1, P2 = 5002, P3 = 5003;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cb = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });
const dm = (u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: u, type: 'private' }, from: { id: u, first_name: 'محمد' }, text: t } });

async function fresh() {
  const box = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', HOST);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}

test('البنك: مش أقل من ٤٠٠٠ سؤال، مفيش تكرار، وكل سؤال بأربع اختيارات مختلفة', () => {
  assert.ok(KAT.length >= 4000, `البنك ${KAT.length} سؤال — الحد الأدنى ٤٠٠٠`);
  const seen = new Set();
  for (const [q, options] of KAT) {
    assert.ok(typeof q === 'string' && q.trim().length >= 8, 'نص سؤال سليم: ' + q);
    assert.ok(q.trim().endsWith('؟'), 'السؤال بينتهي بعلامة استفهام: ' + q);
    assert.ok(!/[{}]/.test(q), 'مفيش توكن سايب في النص: ' + q);
    assert.equal(options.length, 4, 'أربع اختيارات: ' + q);
    assert.equal(new Set(options).size, 4, 'الاختيارات مختلفة: ' + q);
    for (const o of options) assert.ok(o.trim().length >= 2 && o.trim().length <= 40, 'طول الاختيار معقول: ' + o);
    assert.ok(!seen.has(q), 'مفيش سؤال مكرر: ' + q);
    seen.add(q);
  }
});

test('كت في الجروب: سؤال واحد وأربع أزرار', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, P2, 'كت'));
  const out = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('كت'));
  assert.ok(out.length, 'مفيش رد على «كت»');
  const kb = out[out.length - 1].body.reply_markup.inline_keyboard;
  assert.equal(kb.length, 4, 'أربع اختيارات كأزرار');
  for (const row of kb) assert.match(row[0].callback_data, /^kat:\d+:\d$/);
});

test('كت: صوت كل عضو واحد، وتغيير الاختيار بيمسح القديم', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, P2, 'كت'));
  const first = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('كت')).pop();
  const data = first.body.reply_markup.inline_keyboard[0][0].callback_data;
  const [, qid] = data.split(':');
  await handleUpdate(env, cb(chat, P2, `kat:${qid}:0`));
  await handleUpdate(env, cb(chat, P3, `kat:${qid}:0`));
  await handleUpdate(env, cb(chat, P2, `kat:${qid}:1`));
  // 2026-12-30 · النتيجة بقت رسالة واحدة بتتعدّل، مش رسالة لكل صوت.
  const tally = sent(calls, 'editMessageText').filter((c) => textOf(c).includes('صوت')).pop();
  assert.ok(tally, 'مفيش تعديل على رسالة التصويت');
  const body = textOf(tally);
  assert.match(body, /٢ صوت|2 صوت/, 'الصوتين محسوبين مرة واحدة لكل عضو: ' + body);
});

test('كت: عشرة أصوات = رسالة نتيجة واحدة، والباقي تعديل عليها', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, P2, 'كت'));
  const first = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('كت')).pop();
  const qid = first.body.reply_markup.inline_keyboard[0][0].callback_data.split(':')[1];
  const before = sent(calls, 'sendMessage').length;
  for (let i = 0; i < 10; i++) await handleUpdate(env, cb(chat, 7000 + i, `kat:${qid}:${i % 4}`));
  const newMsgs = sent(calls, 'sendMessage').slice(before).filter((c) => textOf(c).includes('صوت'));
  assert.equal(newMsgs.length, 1, `النتيجة اتبعتت ${newMsgs.length} مرة بدل مرة واحدة`);
  const edits = sent(calls, 'editMessageText').filter((c) => textOf(c).includes('صوت'));
  assert.equal(edits.length, 9, `عدد التعديلات ${edits.length} بدل ٩`);
  assert.match(textOf(edits[edits.length - 1]), /١٠ صوت|10 صوت/, 'العدد النهائي مش ١٠');
});

test('كت في الخاص: الاختيارات نص عادي من غير أزرار', async () => {
  const { env, calls } = await fresh();
  await handleUpdate(env, dm(HOST, 'كت'));
  const out = sent(calls, 'sendMessage').pop();
  assert.ok(textOf(out).includes('كت'), 'مفيش رد في الخاص');
  assert.ok(!out.body.reply_markup, 'مفيش أزرار في الخاص');
  assert.match(textOf(out), /أ\)/, 'الاختيارات مكتوبة نص');
});

test('«كتم» لسه بيكتم — «كت» ماخدش مكانه', async () => {
  const { env, chat, calls } = await fresh();
  const target = msg(chat, P3, 'أهلاً');
  await handleUpdate(env, msg(chat, HOST, 'كتم'), { reply_to_message: target });
  // «كتم» من غير رد على حد = رسالة إرشاد، المهم إنها مش سؤال «كت»
  const out = sent(calls, 'sendMessage').pop();
  assert.ok(!textOf(out).includes('سؤال تاني'), '«كتم» اتعامل كأنه «كت»');
});

test('كت: ليها زرار في كيبورد الألعاب، وباين في قايمة الأوامر', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, HOST, 'الالعاب'));
  const board = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('الألعاب')).pop();
  const buttons = JSON.stringify(board?.body?.reply_markup || {});
  assert.ok(buttons.includes('g:kat'), 'مفيش زرار «كت» في كيبورد الألعاب');
  const before = calls.length;
  await handleUpdate(env, cb(chat, HOST, 'g:kat'));
  const out = sent(calls, 'sendMessage').slice(before).filter((c) => textOf(c).includes('كت')).pop();
  assert.ok(out, 'الزرار مش بيشغّل «كت»');
  assert.equal(out.body.reply_markup.inline_keyboard.length, 4, 'مش أربع اختيارات');
});

test('كت: الأسئلة الجامعية متعلّمة خارج النطاق ومش بتلعب', () => {
  const oos = KAT.filter((it) => it?.[2]?.outOfScope === true);
  assert.ok(oos.length > 0, 'مفيش أسئلة متعلّمة خارج النطاق');
  assert.equal(PLAYABLE.length, KAT.length - oos.length, 'العداد القابل للعب مش مساوي البنك ناقص خارج النطاق');
  assert.ok(PLAYABLE.length >= 4000, `القابل للعب ${PLAYABLE.length} — أقل من ٤٠٠٠`);
  for (const i of PLAYABLE) assert.notEqual(KAT[i]?.[2]?.outOfScope, true, 'سؤال خارج النطاق دخل قايمة اللعب: ' + KAT[i][0]);
});

test('كت: «كت» و«سؤال تاني» عمرهم ما بيجيبوا سؤال خارج النطاق', async () => {
  const { env, chat, calls } = await fresh();
  const oosTexts = new Set(KAT.filter((it) => it?.[2]?.outOfScope === true).map(([q]) => q));
  const check = (texts) => {
    for (const t of texts) for (const bad of oosTexts) assert.ok(!t.includes(bad), 'جاب سؤال خارج النطاق: ' + bad);
  };
  let seen = 0;
  for (let round = 0; round < 60; round++) {
    const before = calls.length;
    await handleUpdate(env, msg(chat, 9000 + round, 'كت')); // عضو مختلف كل مرة — فيه تهدئة لكل عضو
    const fresh = calls.slice(before).filter((c) => c.method === 'sendMessage');
    if (!fresh.length) continue; // حد السرعة في الاختبار — بنكمل من غير ما نعدّه
    check(fresh.map(textOf));
    seen++;
    const before2 = calls.length;
    await handleUpdate(env, cb(chat, HOST, 'kat:next:0'));
    const fresh2 = calls.slice(before2).filter((c) => c.method === 'sendMessage');
    check(fresh2.map(textOf));
  }
  assert.ok(seen >= 10, `جربنا ${seen} سؤال بس`);
});
