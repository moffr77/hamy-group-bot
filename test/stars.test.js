import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import {
  STAR_CARDS,
  starsCallback,
  rarityCard,
  TOTAL_CARDS,
  WINDOW_MS,
  cardByName,
  cardsTick,
  checkCardAnswer,
  collectionOf,
  giftCard,
  handleStarsCommand,
  lettersOf,
  pickCard,
  sameName,
  startDrop,
  topCollectors,
} from '../src/stars.js';

const OWNER = 1;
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
    message: { message_id: 11, chat: { id: chat, type: 'supergroup' } },
  },
}).callback_query;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await markActive(env, chat);
  return { env, calls, db, chat };
}

// 2027-01-01 · الكرون بقى بيتخطى الجروبات الساكنة (مفيش رسالة في آخر ساعة)،
// فالتستات لازم تسجّل رسالة — زي أي جروب فيه كلام فعلًا.
async function markActive(env, chat) {
  const { run } = await import('../src/store.js');
  await run(env, 'INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)', [String(chat), 1, 4242, new Date().toISOString()]);
}

const SALAH = 'c01'; // محمد صلاح — اسطوري

test('٧٥ كارت: ٣٥ عادي · ٢٨ نادر · ١٢ اسطوري، وأسماء وأرقام مكررة مفيش', () => {
  assert.equal(TOTAL_CARDS, 75);
  assert.equal(STAR_CARDS.length, 75);
  assert.equal(new Set(STAR_CARDS.map((c) => c.id)).size, 75);
  assert.equal(new Set(STAR_CARDS.map((c) => c.name)).size, 75);
  const count = (r) => STAR_CARDS.filter((c) => c.rarity === r).length;
  assert.equal(count('common'), 35);
  assert.equal(count('rare'), 28);
  assert.equal(count('legend'), 12);
  for (const card of STAR_CARDS) assert.ok(card.cat && card.icon, card.name);
});

test('الاحتمالات: النادر والاسطوري أندر من العادي', () => {
  assert.equal(pickCard(() => 0).rarity, 'common');
  assert.equal(pickCard(() => 0.99).rarity, 'legend');
  assert.equal(pickCard(() => 0.8).rarity, 'rare');
  let common = 0;
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 1000; i += 1) if (pickCard(rng).rarity === 'common') common += 1;
  assert.ok(common > 550 && common < 780, 'العادي ' + common);
});

test('مطابقة الاسم: بالظبط بس، مع إيموجي، والزيادة مش بتفوز', () => {
  assert.equal(sameName('محمد صلاح', 'محمد صلاح'), true);
  assert.equal(sameName('محمد صلاح ❤️', 'محمد صلاح'), true);
  assert.equal(sameName('  محمد   صلاح  ', 'محمد صلاح'), true);
  assert.equal(sameName('محمد', 'محمد صلاح'), false);
  assert.equal(sameName('محمد صلاح وباسم', 'محمد صلاح'), false);
  assert.equal(sameName('صلاح', 'محمد صلاح'), false);
  assert.equal(sameName('الخوارزمي', 'الخوارزمي'), true);
  assert.equal(sameName('خوارزمي', 'الخوارزمي'), true);
  assert.equal(lettersOf('عبد الحليم حافظ'), 13);
});

test('الكارت بينزل من غير اسم النجم — تصنيف وحروف بس', async () => {
  const { env, calls, db, chat } = await scene();
  const started = await startDrop(env, chat, { cardId: SALAH, now: Date.now() });
  assert.equal(started.card.name, 'محمد صلاح');
  const sent = calls.find((c) => c.method === 'sendPhoto');
  assert.ok(sent, 'مفيش كارت بصورة نزل');
  assert.ok(typeof sent.body.photo === 'string' && sent.body.photo.includes('wsrv.nl'), 'الصورة مش جاهزة');
  assert.ok(!String(sent.body.caption).includes('محمد صلاح'), 'الاسم اتكشف في الكارت');
  assert.match(String(sent.body.caption), /اسطوري/);
  assert.match(String(sent.body.caption), /لاعب كورة/);
  assert.match(String(sent.body.caption), /دقيقتين/);
  assert.ok(String(sent.body.reply_markup || '').includes('st:top'), 'مفيش أزرار حقيقية على الكارت');
  const row = db.prepare('SELECT * FROM card_drops WHERE chat_id = ?').get(String(chat));
  assert.equal(row.card_id, SALAH);
  assert.equal(row.hint_stage, 0);
  assert.equal(row.won_by, null);
  assert.ok(db.prepare('SELECT value FROM config WHERE key = ?').get('card:next:' + chat), 'مفيش موعد للكارت اللي بعده');
});

test('أول واحد يكتب الاسم ياخده — والتاني بعديه مفيش', async () => {
  const { env, calls, db, chat } = await scene();
  await startDrop(env, chat, { cardId: SALAH });

  assert.equal(await checkCardAnswer(env, msg(chat, 11, 'محمد')), false);
  assert.equal(await checkCardAnswer(env, msg(chat, 11, 'كاس')), false);
  assert.equal(db.prepare('SELECT * FROM star_cards WHERE chat_id = ?').get(String(chat)), undefined);

  assert.equal(await checkCardAnswer(env, msg(chat, 11, 'محمد صلاح')), true);
  const card = db.prepare('SELECT * FROM star_cards WHERE chat_id = ? AND user_id = 11').get(String(chat));
  assert.equal(card.card_id, SALAH);
  assert.equal(Number(card.qty), 1);
  const drop = db.prepare('SELECT * FROM card_drops WHERE chat_id = ?').get(String(chat));
  assert.equal(drop.won_by, 11);
  assert.ok(drop.closed_at);

  assert.equal(await checkCardAnswer(env, msg(chat, 22, 'محمد صلاح')), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM star_cards WHERE chat_id = ?').get(String(chat)).n, 1);
  assert.ok(calls.some((c) => /خد كارت/.test(String(c.body.caption || c.body.text))));
});

test('الكارت اللي عدّى دقيقتين مش بيتاخد', async () => {
  const { env, chat } = await scene();
  const now = Date.now();
  await startDrop(env, chat, { cardId: SALAH, now });
  assert.equal(await checkCardAnswer(env, msg(chat, 11, 'محمد صلاح'), { now: now + WINDOW_MS + 1000 }), false);
});

test('تلميحات متدرجة: أول حرف عند ٤٥ ثانية وآخر حرف عند ٩٠', async () => {
  const { env, calls, chat } = await scene();
  const now = Date.now();
  await startDrop(env, chat, { cardId: SALAH, now });
  const edits = () => calls.filter((c) => c.method === 'editMessageCaption');

  await cardsTick(env, { now: now + 20 * 1000 });
  assert.equal(edits().length, 0);

  await cardsTick(env, { now: now + 50 * 1000 });
  assert.equal(edits().length, 1);
  assert.match(String(edits()[0].body.caption), /أول حرف/);
  assert.ok(!String(edits()[0].body.caption).includes('محمد صلاح'));

  await cardsTick(env, { now: now + 95 * 1000 });
  assert.equal(edits().length, 2);
  assert.match(String(edits()[1].body.caption), /آخر حرف/);
  assert.ok(!String(edits()[1].body.caption).includes('محمد صلاح'));
});

test('الوقت خلص: الكارت بيتقفل والاسم بيتكشف', async () => {
  const { env, calls, db, chat } = await scene();
  const now = Date.now();
  await startDrop(env, chat, { cardId: SALAH, now });
  await cardsTick(env, { now: now + WINDOW_MS + 1000 });
  const row = db.prepare('SELECT * FROM card_drops WHERE chat_id = ?').get(String(chat));
  assert.ok(row.closed_at);
  assert.equal(row.won_by, null);
  const said = calls.filter((c) => c.method === 'editMessageCaption').at(-1);
  assert.match(String(said.body.caption), /محمد صلاح/);
  assert.match(String(said.body.caption), /محدش/);
});

test('الكرون بينزّل كارت لما وقته يجي، وبيقف لو الألعاب مقفولة', async () => {
  const { env, calls, db, chat } = await scene();
  await cardsTick(env, { now: Date.now() });
  assert.equal(calls.filter((c) => c.method === 'sendPhoto').length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM card_drops WHERE chat_id = ?').get(String(chat)).n, 1);

  await cardsTick(env, { now: Date.now() });
  assert.equal(calls.filter((c) => c.method === 'sendPhoto').length, 1);

  const { env: env2, calls: calls2, chat: chat2 } = await scene();
  const { saveSettings, defaultSettings, forgetSettings } = await import('../src/store.js');
  const s = defaultSettings();
  s.games.enabled = false;
  await saveSettings(env2, chat2, s);
  forgetSettings(chat2);
  await cardsTick(env2, { now: Date.now() });
  assert.equal(calls2.filter((c) => c.method === 'sendPhoto').length, 0);
});

test('الهدية: للمكرر بس، وبالرد، ومش لنفسك', async () => {
  const { env, db, chat } = await scene();
  await startDrop(env, chat, { cardId: SALAH });
  await checkCardAnswer(env, msg(chat, 11, 'محمد صلاح'));

  let res = await giftCard(env, chat, { id: 11 }, null, 'محمد صلاح');
  assert.equal(res.reason, 'reply');
  res = await giftCard(env, chat, { id: 11 }, { id: 11 }, 'محمد صلاح');
  assert.equal(res.reason, 'self');
  res = await giftCard(env, chat, { id: 11 }, { id: 22 }, 'محمد صلاح');
  assert.equal(res.reason, 'lastcopy', 'النسخة الوحيدة مش بتتهدى');
  res = await giftCard(env, chat, { id: 11 }, { id: 22 }, 'حد مش موجود');
  assert.equal(res.reason, 'unknown');

  db.prepare('UPDATE star_cards SET qty = 2 WHERE chat_id = ? AND user_id = 11').run(String(chat));
  res = await giftCard(env, chat, { id: 11 }, { id: 22, first_name: 'عضو22' }, 'محمد صلاح');
  assert.equal(res.ok, true);
  assert.equal(res.isNew, true);
  assert.equal(Number(db.prepare('SELECT qty FROM star_cards WHERE chat_id = ? AND user_id = 11').get(String(chat)).qty), 1);
  assert.equal(Number(db.prepare('SELECT qty FROM star_cards WHERE chat_id = ? AND user_id = 22').get(String(chat)).qty), 1);
});

test('«اهدي كارت» بالرد من الشات', async () => {
  const { env, calls, db, chat } = await scene();
  db.prepare('INSERT INTO star_cards (chat_id, user_id, card_id, qty, first_at) VALUES (?, 11, ?, 2, ?)').run(String(chat), SALAH, new Date().toISOString());
  await handleStarsCommand(env, msg(chat, 11, 'اهدي كارت محمد صلاح', 22), { raw: 'اهدي كارت محمد صلاح' });
  const said = String(calls.at(-1).body.text);
  assert.match(said, /هدى/);
  assert.match(said, /محمد صلاح/);
  assert.equal(Number(db.prepare('SELECT qty FROM star_cards WHERE chat_id = ? AND user_id = 22').get(String(chat)).qty), 1);
});

test('«كروتي» فاضي وبعدين فيه كروت', async () => {
  const { env, calls, chat } = await scene();
  await handleStarsCommand(env, msg(chat, 11, 'كروتي'), { raw: 'كروتي' });
  assert.match(String(calls.at(-1).body.text), /لسه معندكش كروت/);

  await startDrop(env, chat, { cardId: SALAH });
  await checkCardAnswer(env, msg(chat, 11, 'محمد صلاح'));
  await handleStarsCommand(env, msg(chat, 11, 'كروتي'), { raw: 'كروتي' });
  const text = String(calls.at(-1).body.text);
  assert.match(text, /مجموعتي — اجمع الكروت/);
  assert.match(text, /1 مختلف من 75/);
  assert.match(text, /اسطوري · 1 من 12/);
  assert.match(text, /اكتملت 1%/);
});

test('«توب المجمعين» بيرتب بعدد الكروت المختلفة', async () => {
  const { env, calls, db, chat } = await scene();
  await handleStarsCommand(env, msg(chat, 11, 'توب المجمعين'), { raw: 'توب المجمعين' });
  assert.match(String(calls.at(-1).body.text), /محدش جمع/);

  const now = new Date().toISOString();
  const ins = db.prepare('INSERT INTO star_cards (chat_id, user_id, card_id, qty, first_at) VALUES (?, ?, ?, 1, ?)');
  ins.run(String(chat), 11, 'c01', now);
  ins.run(String(chat), 11, 'c02', now);
  ins.run(String(chat), 11, 'c03', now);
  ins.run(String(chat), 22, 'c04', now);
  const top = await topCollectors(env, chat, 5);
  assert.deepEqual(top.map((r) => Number(r.user_id)), [11, 22]);
  assert.equal(Number(top[0].unique_cards), 3);
  await handleStarsCommand(env, msg(chat, 11, 'توب المجمعين'), { raw: 'توب المجمعين' });
  assert.match(String(calls.at(-1).body.text), /توب المجمعين/);
});

test('«كروت النجوم» بتعرض التقسيم الصح', async () => {
  const { env, calls, chat } = await scene();
  await handleStarsCommand(env, msg(chat, 11, 'كروت النجوم'), { raw: 'كروت النجوم' });
  const text = String(calls.at(-1).body.text);
  assert.match(text, /75 كارت/);
  assert.match(text, /عادي — 35/);
  assert.match(text, /نادر — 28/);
  assert.match(text, /اسطوري — 12/);
});

test('«نزل كارت» للمشرفين بس، ومش فوق كارت شغال', async () => {
  const { env, calls, chat } = await scene();
  await handleStarsCommand(env, msg(chat, 11, 'نزل كارت'), { raw: 'نزل كارت', admin: false });
  assert.match(String(calls.at(-1).body.text), /للمشرفين/);
  assert.equal(calls.filter((c) => c.method === 'sendPhoto' && /كارت نزل في الجروب/.test(String(c.body.caption))).length, 0);

  await handleStarsCommand(env, msg(chat, 1, 'نزل كارت'), { raw: 'نزل كارت', admin: true });
  assert.equal(calls.filter((c) => c.method === 'sendPhoto' && /كارت نزل في الجروب/.test(String(c.body.caption))).length, 1);

  await handleStarsCommand(env, msg(chat, 1, 'نزل كارت'), { raw: 'نزل كارت', admin: true });
  assert.match(String(calls.at(-1).body.text), /فيه كارت شغال/);
});

test('أي كلام تاني مش أمر كروت', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleStarsCommand(env, msg(chat, 11, 'كاس'), { raw: 'كاس' }), false);
  assert.equal(await handleStarsCommand(env, msg(chat, 11, 'رتبتي'), { raw: 'رتبتي' }), false);
  assert.equal(await handleStarsCommand(env, msg(chat, 11, 'لقبي'), { raw: 'لقبي' }), false);
});

test('الكارت في الخاص: مفيش لعب بره الجروب', async () => {
  const { env, calls } = await scene();
  const priv = { ...msg(999, 11, 'كروتي'), chat: { id: 999, type: 'private' } };
  await handleStarsCommand(env, priv, { raw: 'كروتي' });
  assert.match(String(calls.at(-1).body.text), /الكروت في الجروبات/);
});

test('cardByName بيلاقي الاسم المتظبط', () => {
  assert.equal(cardByName('محمد صلاح').id, 'c01');
  assert.equal(cardByName(' محمد   صلاح ').id, 'c01');
  assert.equal(cardByName('حد غريب'), null);
});

test('collectionOf بترجع التقسيم والمكرر', async () => {
  const { env, db, chat } = await scene();
  const now = new Date().toISOString();
  const ins = db.prepare('INSERT INTO star_cards (chat_id, user_id, card_id, qty, first_at) VALUES (?, 11, ?, ?, ?)');
  ins.run(String(chat), 'c01', 2, now);
  ins.run(String(chat), 'c50', 1, now); // c50 عادي
  const mine = await collectionOf(env, chat, 11);
  assert.equal(mine.unique, 2);
  assert.equal(mine.total, 3);
  assert.equal(mine.by.legend, 1);
  assert.equal(mine.by.common, 1);
});

test('الوصل في المسار الحقيقي: رسالة جروب فيها اسم النجم بتاخد الكارت', async () => {
  const { handleUpdate } = await import('../src/index.js');
  const { env, db, chat } = await scene();
  await startDrop(env, chat, { cardId: SALAH });
  await handleUpdate(env, { update_id: 9001, message: msg(chat, 33, 'محمد صلاح') });
  const card = db.prepare('SELECT * FROM star_cards WHERE chat_id = ? AND user_id = 33').get(String(chat));
  assert.ok(card, 'الرسالة عدّت من غير ما تدي الكارت — الوصل في index.js مش شغال');
  assert.equal(card.card_id, SALAH);
});

test('الكرون بينزّل ٤ كروت في الدقيقة بحد أقصى', async () => {
  const { env, calls } = await scene();
  const chats = [];
  for (let i = 0; i < 6; i += 1) {
    const chat = uniqueChat();
    await registerGroup(env, chat, 'ج' + i, OWNER);
    await markActive(env, chat);
    chats.push(chat);
  }
  await cardsTick(env, { now: Date.now() });
  const drops = calls.filter((c) => c.method === 'sendPhoto' && /كارت نزل في الجروب/.test(String(c.body.caption)));
  assert.equal(drops.length, 4);
  await cardsTick(env, { now: Date.now() + 1000 });
  const more = calls.filter((c) => c.method === 'sendPhoto' && /كارت نزل في الجروب/.test(String(c.body.caption)));
  assert.equal(more.length, 7, 'الدورة التانية كمّلت الباقي (٧ جروبات في الحالة)');
});

test('إيموجي التصنيفات مضمونة في تيليجرام (مش مربعات فاضية)', async () => {
  const { env, calls, chat } = await scene();
  await handleStarsCommand(env, msg(chat, 11, 'كروت النجوم'), { raw: 'كروت النجوم' });
  const text = String(calls.at(-1).body.text);
  assert.match(text, /🟢 عادي/);
  assert.match(text, /🔵 نادر/);
  assert.match(text, /🟡 اسطوري/);
  assert.ok(!text.includes('⚪'), 'مفيش ⚪️');
  assert.ok(!text.includes('🔷'), 'مفيش 🔷');
});

test('أزرار كروتي: التصنيفات وتوب المجمّعين', async () => {
  const { env, calls, db, chat } = await scene();
  await startDrop(env, chat, { cardId: SALAH });
  await checkCardAnswer(env, msg(chat, 11, 'محمد صلاح'));

  const legend = await rarityCard(env, chat, 11, 'legend');
  assert.match(legend.text, /كروت اسطوري/);
  assert.match(legend.text, /معاك 1 من 12/);
  assert.match(legend.text, /✅ محمد صلاح/);
  assert.match(legend.text, /🔒/);

  assert.equal(await starsCallback(env, press(chat, 11, 'st:r:legend')), true);
  const edit = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edit.body.text), /كروت اسطوري/);

  assert.equal(await starsCallback(env, press(chat, 11, 'st:top')), true);
  assert.ok(calls.some((c) => c.method === 'sendMessage' && /توب المجمّعين/.test(String(c.body.text))));
  assert.equal(await starsCallback(env, press(chat, 11, 'bk:home')), false);
});
