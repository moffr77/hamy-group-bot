import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { startCeleb, handleCeleb, celebCallback, WINDOW_MS } from '../src/celeb.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: from, first_name: 'عضو' + from }, text });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const lastText = (calls) => String(calls.filter((c) => c.method === 'sendMessage').at(-1)?.body?.text || '');

test('مشاهير: بينزل بصورة حقيقية + القواعد', async () => {
  const { env, calls, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(res.started, true);
  // 2027-01-01 · دفعة ويندا: اللعبة بقت بصورة حقيقية (ويكيبيديا) والتلميح بيبقى للاحتياط.
  const photo = calls.filter((c) => c.method === 'sendPhoto').at(-1);
  assert.ok(photo, 'مفيش صورة اتبعتت');
  const cap = String(photo.body.caption || '');
  assert.match(cap, /مشاهير · 1 من \d+/);
  assert.match(cap, /مين المشهور/, `الكابشن: ${cap.slice(0, 60)}`);
  assert.match(cap, /1\. بص على الصورة/);
});

test('مشاهير: الاسم الصح بيدي نقطة', async () => {
  const { env, calls, db, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, res.name)), true);
  const all = calls.filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method))
    .map((c) => String(c.body.text || c.body.caption || '')).join(' | ');
  assert.match(all, /اجابه صح/);
  // والجولة بتكمّل لوحدها بجولة جديدة
  assert.match(all, /مشاهير · 2 من \d+/);
  assert.equal(Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat))?.points), 1);
});

test('مشاهير: الاسم الغلط بياخد «غلط» + الاسم الصح', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'حاجة غلط خالص')), true);
  assert.match(lastText(calls), /غلط/);
  assert.match(lastText(calls), /محمد صلاح/);
});

test('مشاهير: بيقبل الاسم بأشكاله (همزات)', async () => {
  const { env, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0.2 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'عادل امام')), true);
});

test('مشاهير: الوقت خلص بيكشف الاسم', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'اي حاجة'), { now: Date.now() + WINDOW_MS + 1000 }), true);
  assert.match(lastText(calls), /الوقت خلص/);
});

test('مشاهير: زرار الايقاف بيقفل', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await celebCallback(env, { data: `cb:stop:${chat}`, message: { chat: { id: chat } } }), true);
  assert.match(lastText(calls), /اتوقفت اللعبه/);
});


// 2026-12-29 · محمد: قايمة المشاهير كانت ١٠ بس. التست ده بيقفل: القايمة كبيرة،
// مفيش اسم أو تلميح مكرر، واسم بديل لحد مايتقبلش كإجابة لحد تاني.
test('قايمة المشاهير: كبيرة ومفيهاش تكرار ولا خلط بين الأسماء', async () => {
  const { HINTS, normName, nameMatches } = await import('../src/celeb.js');
  assert.ok(HINTS.length >= 25, 'القايمة صغيرة');
  const answers = HINTS.map((h) => normName(h[1]));
  const hints = HINTS.map((h) => h[0]);
  assert.equal(new Set(answers).size, answers.length, 'فيه اسم مكرر');
  assert.equal(new Set(hints).size, hints.length, 'فيه تلميح مكرر');
  for (const row of HINTS) {
    for (const other of HINTS) {
      if (row === other) continue;
      assert.equal(nameMatches(row[1], other[1], other[2] || []), false, `«${row[1]}» بتتقبل كإجابة لـ«${other[1]}»`);
    }
  }
  // أسماء بديلة لازم تشتغل
  assert.ok(nameMatches('صلاح', 'محمد صلاح', ['صلاح', 'محمد صلاح']), '«صلاح» مش مقبولة');
  assert.ok(nameMatches('ابو تريكه', 'محمد أبو تريكة', ['ابو تريكه', 'أبو تريكة']), '«ابو تريكه» مش مقبولة');
  assert.ok(nameMatches('صلاح الدين', 'صلاح الدين الأيوبي', ['صلاح الدين']), '«صلاح الدين» مش مقبولة');
});

// ٢ يناير: الإجابة الصح مكتوبة معاها كلام زيادة كانت بتضيع (شرط ٣ كلمات).
test('مشاهير: الاسم الصح وسط كلام طويل = إجابة صح', async () => {
  const { env, calls, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  const said = `بصراحة هو ${res.name} بطل الملاكمة زمانه وأنا متأكد`;
  assert.equal(said.split(/\s+/).length > 3, true, 'الرسالة أطول من ٣ كلمات');
  const handled = await handleCeleb(env, msg(chat, 21, said));
  assert.equal(handled, true, 'الرسالة اتبلعت');
  const all = calls.filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method))
    .map((c) => String(c.body.text || c.body.caption || '')).join(' | ');
  assert.match(all, /اجابه صح/, 'الاسم الصح وسط الكلام مكانش مقبول');
});

test('مشاهير: كلام طويل غلط مبياخدش «غلط» ومبيكشفش الاسم', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  const handled = await handleCeleb(env, msg(chat, 22, 'انا بصراحة مش عارف المشهور ده مين خالص'));
  assert.equal(handled, false, 'الكلام العادي بيتجاهل');
  const all = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.ok(!/غلط/.test(all), 'مفيش كشف للاسم على كلام عادي');
});

// ٢ يناير: غلطة حرف واحد في اسم طويل كانت بتتحسب «غلط» والاسم يتكشف.
test('مشاهير: غلطة حرف واحد في اسم طويل بتتقبل', async () => {
  const { env, calls, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  const typo = res.name.slice(0, -1) + res.name.slice(-1).repeat(2); // غلطة حرف واحد في الآخر
  assert.notEqual(typo, res.name);
  assert.equal(await handleCeleb(env, msg(chat, 31, typo)), true);
  const all = calls.filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method))
    .map((c) => String(c.body.text || c.body.caption || '')).join(' | ');
  assert.match(all, /اجابه صح/, 'الغلطة البسيطة اتحسبت غلط');
});

test('مشاهير: اسم مختلف تمامًا لسه غلط', async () => {
  const { env, calls, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  assert.notEqual(res.name, 'توم كروز');
  assert.equal(await handleCeleb(env, msg(chat, 32, 'توم كروز')), true);
  const all = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.match(all, /غلط/);
});
