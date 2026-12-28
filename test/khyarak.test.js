// «لو خيروك» — سؤال باختيارين، تصويت بيتجمع صح، وتغيير الصوت بيمسح القديم.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { KHYARAK } from '../src/khyarak-data.js';

const HOST = 1, P2 = 5002, P3 = 5003;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cb = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });

async function fresh() {
  const box = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', HOST);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}

test('لو خيروك: البنك 430 سؤال، 10 أقسام، مفيش تكرار ومفيش سؤال ناقص', () => {
  const cats = Object.keys(KHYARAK);
  assert.equal(cats.length, 10, 'عشرة أقسام');
  const all = cats.flatMap((c) => KHYARAK[c]);
  assert.ok(all.length >= 430, 'البنك ٤٣٠ سؤال على الأقل');
  for (const c of cats) assert.equal(KHYARAK[c].length, KHYARAK[cats[0]].length, 'كل الأقسام بنفس العدد: ' + c);
  const seen = new Set();
  for (const q of all) {
    assert.equal(typeof q.a, 'string', 'اختيار أ نص');
    assert.equal(typeof q.b, 'string', 'اختيار ب نص');
    assert.ok(q.a.trim() && q.b.trim(), 'مفيش اختيار فاضي');
    assert.notEqual(q.a.trim(), q.b.trim(), 'الاختيارين مختلفين');
    const k = q.a + '|' + q.b;
    assert.ok(!seen.has(k), 'مفيش سؤال مكرر: ' + k);
    seen.add(k);
  }
});

test('لو خيروك: الزرار بيبعت سؤال بزرارين أ و ب', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, cb(chat, HOST, 'g:khyarak'));
  const out = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('لو خيروك'));
  assert.equal(out.length, 1, 'رسالة واحدة');
  const kb = out[0].body.reply_markup.inline_keyboard;
  assert.equal(kb.length, 2, 'زرارين');
  assert.match(kb[0][0].callback_data, /^khy:.+:a$/);
  assert.match(kb[1][0].callback_data, /^khy:.+:b$/);
});

test('لو خيروك: الأمر النصي شغال برضه', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, msg(chat, HOST, 'لو خيروك'));
  const out = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('لو خيروك'));
  assert.equal(out.length, 1, 'الأمر بيبعت سؤال');
});

test('لو خيروك: التصويت بيتجمع، وتغيير الاختيار بيمسح الصوت القديم', async () => {
  const { env, chat, calls } = await fresh();
  await handleUpdate(env, cb(chat, HOST, 'g:khyarak'));
  const card = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('لو خيروك')).pop();
  const qid = card.body.reply_markup.inline_keyboard[0][0].callback_data.split(':')[1];

  await handleUpdate(env, cb(chat, HOST, `khy:${qid}:a`));
  await handleUpdate(env, cb(chat, P2, `khy:${qid}:b`));
  const res1 = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('صوت')).pop();
  assert.match(textOf(res1), /50٪<\/b> اختاروا أ/, '1 من 2 = 50% أ');
  assert.match(textOf(res1), /صوت\)/, 'عدد الأصوات ظاهر');

  // HOST يغيّر رأيه من أ لـ ب → أ يبقى فاضي، ب يبقى 2
  await handleUpdate(env, cb(chat, HOST, `khy:${qid}:b`));
  const res2 = sent(calls, 'sendMessage').filter((c) => textOf(c).includes('صوت')).pop();
  assert.match(textOf(res2), /0٪<\/b> اختاروا أ/, 'أ فضل فاضي');
  assert.match(textOf(res2), /100٪<\/b> اختاروا ب/, 'ب خد الصوتين');
  assert.match(textOf(res2), /2 صوت/, 'صوتين مش تلاتة');
});

test('لو خيروك: «سؤال تاني» بيبعت سؤال جديد، والسؤال الوهمي بيترد عليه بتنبيه', async () => {
  const { env, chat, calls } = await fresh();
  const before = sent(calls, 'sendMessage').length;
  await handleUpdate(env, cb(chat, HOST, 'khy:next:next'));
  assert.equal(sent(calls, 'sendMessage').length, before + 1, 'سؤال جديد اتبعت');

  const toast = sent(calls, 'answerCallbackQuery').pop();
  await handleUpdate(env, cb(chat, HOST, 'khy:مفيش#999:a'));
  const last = sent(calls, 'answerCallbackQuery').pop();
  assert.notEqual(last, toast);
  assert.match(last.body.text || '', /مش موجود/);
});
