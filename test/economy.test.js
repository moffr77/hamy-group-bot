import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import {
  PROPS,
  SALARY_BASE,
  STEAL_COOLDOWN,
  TREASURE_COOLDOWN,
  VAULT_MIN,
  bankCallback,
  buyProp,
  callPolice,
  collectRent,
  handleBankCommand,
  money,
  moneyCard,
  openTreasure,
  paySalary,
  propsCard,
  rollTreasure,
  steal,
  stealChance,
  vaultCard,
  vaultInterest,
  vaultMove,
} from '../src/economy.js';

const OWNER = 1;
const FIXED = Date.parse('2026-12-29T12:00:00+02:00'); // ظهر القاهرة
let n = 0;

const msg = (chat, from, text, replyTo = null) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
    ...(replyTo ? { reply_to_message: { message_id: 9, from: { id: replyTo, first_name: 'عضو' + replyTo } } } : {}),
  },
}).message;

const press = (chat, userId, data) => ({
  update_id: ++n,
  callback_query: {
    id: 'cb' + n,
    from: { id: userId, first_name: 'عضو' + userId },
    data,
    message: { message_id: 77, chat: { id: chat, type: 'supergroup' } },
  },
}).callback_query;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

function setBank(db, chat, userId, patch) {
  const cols = Object.keys(patch);
  db.prepare('INSERT OR IGNORE INTO bank (chat_id, user_id, cash, vault, streak, wanted, updated_at) VALUES (?, ?, 0, 0, 0, 0, ?)')
    .run(String(chat), userId, new Date().toISOString());
  db.prepare(`UPDATE bank SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE chat_id = ? AND user_id = ?`)
    .run(...cols.map((c) => patch[c]), String(chat), userId);
}

const cashOf = (db, chat, userId) =>
  Number(db.prepare('SELECT cash FROM bank WHERE chat_id = ? AND user_id = ?').get(String(chat), userId)?.cash || 0);
const vaultOf = (db, chat, userId) =>
  Number(db.prepare('SELECT vault FROM bank WHERE chat_id = ? AND user_id = ?').get(String(chat), userId)?.vault || 0);

test('الفلوس بتتكتب بفاصلة والعملة', () => {
  assert.equal(money(1234), '1,234 ج.م');
  assert.equal(money(0), '0 ج.م');
  assert.equal(money('1500'), '1,500 ج.م');
});

test('الراتب: أول مرة ٣٢٥، ونفس اليوم مرفوض، وبكرة بيزيد', async () => {
  const { env, db, chat } = await scene();
  const first = await paySalary(env, chat, 11, { now: FIXED });
  assert.equal(first.ok, true);
  assert.equal(first.streak, 1);
  assert.equal(first.amount, SALARY_BASE + 75);
  assert.equal(cashOf(db, chat, 11), 325);

  const again = await paySalary(env, chat, 11, { now: FIXED + 3600 * 1000 });
  assert.equal(again.reason, 'today');

  setBank(db, chat, 11, { last_salary: '2026-12-28', streak: 1 });
  const next = await paySalary(env, chat, 11, { now: FIXED });
  assert.equal(next.streak, 2);
  assert.equal(next.amount, SALARY_BASE + 150);

  // فجوة: الاستمرارية بترجع من الأول
  setBank(db, chat, 11, { last_salary: '2026-12-20', streak: 7 });
  const reset = await paySalary(env, chat, 11, { now: FIXED });
  assert.equal(reset.streak, 1);
  assert.equal(reset.amount, SALARY_BASE + 75);
});

test('مكافأة الاستمرارية بتقف عند ١٠ أيام', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { last_salary: '2026-12-28', streak: 25 });
  const res = await paySalary(env, chat, 11, { now: FIXED });
  assert.equal(res.streak, 26);
  assert.equal(res.bonus, 10 * 75);
});

test('الكنز: درجاته، والكولداون ٣ ساعات', async () => {
  assert.deepEqual(rollTreasure(() => 0), { label: 'كنز صغير', amount: 100 });
  const mid = rollTreasure(() => 0.6);
  assert.equal(mid.label, 'كنز متوسط');
  assert.equal(rollTreasure(() => 0.98).label, 'كنز فاضي');

  const { env, db, chat } = await scene();
  const first = await openTreasure(env, chat, 11, { now: FIXED, rng: () => 0.7 });
  assert.equal(first.ok, true);
  assert.equal(first.label, 'كنز متوسط');
  assert.ok(first.amount >= 350 && first.amount <= 900);
  assert.equal(cashOf(db, chat, 11), first.amount);

  const tooSoon = await openTreasure(env, chat, 11, { now: FIXED + 60 * 1000, rng: () => 0.5 });
  assert.equal(tooSoon.reason, 'cooldown');
  assert.ok(tooSoon.wait > 0);

  const later = await openTreasure(env, chat, 11, { now: FIXED + TREASURE_COOLDOWN + 1000, rng: () => 0.7 });
  assert.equal(later.ok, true);
});

test('الكنز الفاضي مش بيزود فلوس بس بيحسب الكولداون', async () => {
  const { env, db, chat } = await scene();
  const res = await openTreasure(env, chat, 11, { now: FIXED, rng: () => 0.99 });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 0);
  assert.equal(cashOf(db, chat, 11), 0);
  const again = await openTreasure(env, chat, 11, { now: FIXED + 1000, rng: () => 0.99 });
  assert.equal(again.reason, 'cooldown');
});

test('الحصالة: حد أدنى ١٠٠، والكاش والرصيد بيتحركوا صح', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 1000 });

  assert.equal((await vaultMove(env, chat, 11, 'in', 50)).reason, 'min');
  assert.equal((await vaultMove(env, chat, 11, 'in', 5000)).reason, 'cash');
  const ok = await vaultMove(env, chat, 11, 'in', 400);
  assert.equal(ok.ok, true);
  assert.equal(cashOf(db, chat, 11), 600);
  assert.equal(vaultOf(db, chat, 11), 400);

  assert.equal((await vaultMove(env, chat, 11, 'out', 900)).reason, 'vault');
  const back = await vaultMove(env, chat, 11, 'out', 400);
  assert.equal(back.ok, true);
  assert.equal(cashOf(db, chat, 11), 1000);
  assert.equal(vaultOf(db, chat, 11), 0);
});

test('فوايد الحصالة ٢٪ مرة واحدة في اليوم', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { vault: 1000 });
  assert.equal(await vaultInterest(env, chat, 11, { now: FIXED }), 20);
  assert.equal(vaultOf(db, chat, 11), 1020);
  assert.equal(await vaultInterest(env, chat, 11, { now: FIXED + 3600 * 1000 }), 0);
  assert.equal(await vaultInterest(env, chat, 11, { now: FIXED + 24 * 3600 * 1000 }), 20);
});

test('السرقة: بالرد بس، ومش نفسك، ومش البوت', async () => {
  const { env, chat } = await scene();
  assert.equal((await steal(env, chat, { id: 11 }, null)).reason, 'reply');
  assert.equal((await steal(env, chat, { id: 11 }, { id: 11 })).reason, 'self');
  assert.equal((await steal(env, chat, { id: 11 }, { id: 22, is_bot: true })).reason, 'bot');
});

test('السرقة الناجحة بتنقل ١٠–٢٠٪ من الكاش', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 22, { cash: 10000 });
  const res = await steal(env, chat, { id: 11 }, { id: 22 }, { now: FIXED, rng: () => 0.5 });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 1500); // 0.5 → 0.1 + 0.5*0.1 = 15%
  assert.equal(cashOf(db, chat, 11), 1500);
  assert.equal(cashOf(db, chat, 22), 8500);
});

test('السرقة الفاشلة: غرامة ومستوى مطلوب بيزيد', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 2000 });
  setBank(db, chat, 22, { cash: 10000 });
  const res = await steal(env, chat, { id: 11 }, { id: 22 }, { now: FIXED, rng: () => 0.95 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'caught');
  assert.equal(res.fine, 100); // ٥٪ من ٢٠٠٠
  assert.equal(res.wanted, 1);
  assert.equal(cashOf(db, chat, 11), 1900);
  assert.equal(cashOf(db, chat, 22), 10000);
});

test('السرقة: كولداون، والحبس، والفقير', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 22, { cash: 10000 });
  setBank(db, chat, 33, { cash: 50 });
  await steal(env, chat, { id: 11 }, { id: 22 }, { now: FIXED, rng: () => 0.1 });
  const again = await steal(env, chat, { id: 11 }, { id: 22 }, { now: FIXED + 60 * 1000, rng: () => 0.1 });
  assert.equal(again.reason, 'cooldown');
  assert.ok(again.wait > 0 && again.wait <= STEAL_COOLDOWN);

  setBank(db, chat, 44, { jail_until: new Date(FIXED + 3600 * 1000).toISOString() });
  assert.equal((await steal(env, chat, { id: 44 }, { id: 22 }, { now: FIXED })).reason, 'jail');

  assert.equal((await steal(env, chat, { id: 55 }, { id: 33 }, { now: FIXED })).reason, 'poor');
});

test('الشرطة: بتاخد الغرامة وترجّع المطلوب نضيف وتحبسه', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 22, { cash: 1000, wanted: 2 });
  const res = await callPolice(env, chat, { id: 11 }, { id: 22 }, { now: FIXED });
  assert.equal(res.ok, true);
  assert.equal(res.fine, 100);
  assert.equal(cashOf(db, chat, 11), 100);
  assert.equal(cashOf(db, chat, 22), 900);
  const row = db.prepare('SELECT wanted, jail_until FROM bank WHERE chat_id = ? AND user_id = 22').get(String(chat));
  assert.equal(Number(row.wanted), 0);
  assert.ok(Date.parse(row.jail_until) > FIXED);
});

test('الشرطة: النضيف مفيش بلاغ، ونفسك مفيش', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 22, { cash: 1000, wanted: 0 });
  assert.equal((await callPolice(env, chat, { id: 11 }, { id: 22 }, { now: FIXED })).reason, 'clean');
  assert.equal((await callPolice(env, chat, { id: 11 }, { id: 11 }, { now: FIXED })).reason, 'self');
  assert.equal((await callPolice(env, chat, { id: 11 }, null, { now: FIXED })).reason, 'reply');
});

test('العقارات: الشراء بالكاش، ومفيش شراء مرتين', async () => {
  const { env, db, chat } = await scene();
  assert.equal((await buyProp(env, chat, 11, 'tower', { now: FIXED })).reason, 'cash');
  assert.equal((await buyProp(env, chat, 11, 'مش موجود', { now: FIXED })).reason, 'unknown');
  setBank(db, chat, 11, { cash: 2000 });
  const bought = await buyProp(env, chat, 11, 'micro', { now: FIXED });
  assert.equal(bought.ok, true);
  assert.equal(cashOf(db, chat, 11), 0);
  assert.equal((await buyProp(env, chat, 11, 'micro', { now: FIXED })).reason, 'owned');
});

test('الإيجار بيتحصل مرة في اليوم وبس', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 2000 + 5000 });
  await buyProp(env, chat, 11, 'micro', { now: FIXED });
  await buyProp(env, chat, 11, 'koshk', { now: FIXED });
  const first = await collectRent(env, chat, 11, { now: FIXED });
  assert.equal(first.ok, true);
  assert.equal(first.total, 150 + 320);
  assert.equal(first.collected.length, 2);
  assert.equal(cashOf(db, chat, 11), 470);
  const again = await collectRent(env, chat, 11, { now: FIXED + 3600 * 1000 });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'today');
  const tomorrow = await collectRent(env, chat, 11, { now: FIXED + 24 * 3600 * 1000 });
  assert.equal(tomorrow.total, 470);
});

test('سلّم العقارات بيبدأ بميكروباص وينتهي ببرج', () => {
  assert.equal(PROPS[0].name, 'ميكروباص');
  assert.equal(PROPS.at(-1).name, 'برج');
  for (let i = 1; i < PROPS.length; i += 1) {
    assert.ok(PROPS[i].price > PROPS[i - 1].price, 'السعر لازم يزيد');
    assert.ok(PROPS[i].rent > PROPS[i - 1].rent, 'الإيجار لازم يزيد');
  }
});

test('كارت البنك فيه الرصيد وأزراره', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 1500, vault: 300 });
  const card = await moneyCard(env, chat, 11);
  assert.match(card.text, /1,500 ج.م/);
  assert.match(card.text, /300 ج.م/);
  const datas = card.keyboard.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(datas.includes('bk:salary'));
  assert.ok(datas.includes('bk:treasure'));
  assert.ok(datas.includes('bk:vault'));
  assert.ok(datas.includes('bk:props'));
  assert.ok(datas.includes('bk:rent'));
});

test('كارت الحصالة وكارت العقارات بيشتغلوا', async () => {
  const { env, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 5000, vault: 1000 });
  const vault = await vaultCard(env, chat, 11);
  assert.match(vault.text, /فوايد النهاردة/);
  assert.match(vault.text, /1,020 ج.م/);
  const props = await propsCard(env, chat, 11);
  assert.match(props.text, /ميكروباص/);
  assert.match(props.text, /برج/);
  assert.ok(props.keyboard.inline_keyboard.flat().some((b) => b.callback_data === 'bk:buy:micro'));
});

test('أوامر البنك: فلوسي · راتب · كنز · عقارات', async () => {
  const { env, calls, chat } = await scene();
  await handleBankCommand(env, msg(chat, 11, 'فلوسي'), { raw: 'فلوسي' });
  assert.match(String(calls.at(-1).body.text), /البنك/);
  assert.ok(calls.at(-1).body.reply_markup);

  await handleBankCommand(env, msg(chat, 11, 'راتب'), { raw: 'راتب' });
  assert.match(String(calls.at(-1).body.text), /راتب النهاردة/);

  await handleBankCommand(env, msg(chat, 11, 'راتب'), { raw: 'راتب' });
  assert.match(String(calls.at(-1).body.text), /خدت راتب النهاردة خلاص/);

  await handleBankCommand(env, msg(chat, 11, 'عقارات'), { raw: 'عقارات' });
  assert.match(String(calls.at(-1).body.text), /العقارات/);
});

test('«اسرق» بالرد و«شرطة» بالرد من الشات', async () => {
  const { env, calls, db, chat } = await scene();
  setBank(db, chat, 22, { cash: 10000 });
  await handleBankCommand(env, msg(chat, 11, 'اسرق'), { raw: 'اسرق' });
  assert.match(String(calls.at(-1).body.text), /رد على اللي هتسرقه/);

  await handleBankCommand(env, msg(chat, 11, 'اسرق', 22), { raw: 'اسرق' });
  assert.match(String(calls.at(-1).body.text), /سرق|اتقبض/);

  setBank(db, chat, 33, { cash: 1000, wanted: 1 });
  await handleBankCommand(env, msg(chat, 11, 'شرطة', 33), { raw: 'شرطة' });
  assert.match(String(calls.at(-1).body.text), /بلّغ عن/);

  await handleBankCommand(env, msg(chat, 11, 'شرطة', 44), { raw: 'شرطة' });
  assert.match(String(calls.at(-1).body.text), /نضيف/);
});

test('البنك في الخاص ممنوع، والألعاب المقفولة بتقفله، وأي كلام تاني مش أمر', async () => {
  const { env, calls, chat } = await scene();
  const priv = { ...msg(999, 11, 'فلوسي'), chat: { id: 999, type: 'private' } };
  await handleBankCommand(env, priv, { raw: 'فلوسي' });
  assert.match(String(calls.at(-1).body.text), /البنك في الجروبات/);

  assert.equal(await handleBankCommand(env, msg(chat, 11, 'كاس'), { raw: 'كاس' }), false);
  assert.equal(await handleBankCommand(env, msg(chat, 11, 'كروتي'), { raw: 'كروتي' }), false);

  const { saveSettings, defaultSettings, forgetSettings } = await import('../src/store.js');
  const s = defaultSettings();
  s.games.enabled = false;
  await saveSettings(env, chat, s);
  forgetSettings(chat);
  assert.equal(await handleBankCommand(env, msg(chat, 11, 'فلوسي'), { raw: 'فلوسي' }), false);
});

test('أزرار البنك: ايداع، سحب، شراء، إيجار، راتب، كنز', async () => {
  const { env, calls, db, chat } = await scene();
  setBank(db, chat, 11, { cash: 5000 });

  assert.equal(await bankCallback(env, press(chat, 11, 'bk:in:500')), true);
  assert.equal(cashOf(db, chat, 11), 4500);
  // كارت الحصالة بيحسب فوايد اليوم أول ما يتفتح: ٢٪ من ٥٠٠
  assert.equal(vaultOf(db, chat, 11), 510);

  await bankCallback(env, press(chat, 11, 'bk:out:100'));
  assert.equal(cashOf(db, chat, 11), 4600);
  assert.equal(vaultOf(db, chat, 11), 410);

  await bankCallback(env, press(chat, 11, 'bk:buy:micro'));
  assert.equal(cashOf(db, chat, 11), 2600);

  await bankCallback(env, press(chat, 11, 'bk:rent'));
  assert.equal(cashOf(db, chat, 11), 2750);

  await bankCallback(env, press(chat, 11, 'bk:salary'));
  assert.ok(cashOf(db, chat, 11) > 2750);

  await bankCallback(env, press(chat, 11, 'bk:treasure'));
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery'));

  assert.equal(await bankCallback(env, press(chat, 11, 'tt:1:2:3')), false);
});

test('الوصل في المسار الحقيقي: «فلوسي» من الشات وزر «راتب» من الكارت', async () => {
  const { handleUpdate } = await import('../src/index.js');
  const { env, calls, db, chat } = await scene();
  await handleUpdate(env, { update_id: 9001, message: msg(chat, 11, 'فلوسي') });
  const card = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(card.body.text), /البنك/);
  assert.ok(card.body.reply_markup, 'الكارت من غير أزرار');

  await handleUpdate(env, { update_id: 9002, callback_query: press(chat, 11, 'bk:salary') });
  assert.equal(cashOf(db, chat, 11), 325);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery'));
});
