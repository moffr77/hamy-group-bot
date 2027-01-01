// البنك: عملة الجروب (جنيه) ورا كل حاجة اقتصادية.
//
// الأوامر قليلة عن قصد — «فلوسي» · «راتب» · «كنز» · «اسرق» · «شرطة» · «عقارات».
// الباقي كله أزرار: الحصالة، الإيداع والسحب، شراء العقارات، وتحصيل الإيجار.
//
// مكان نجوم تليجرام: أي حاجة بتتدفع بنجوم (ستيكرات، هدايا، ترقيات) بتتضاف كعنصر
// في STARS_ITEMS وبس — من غير أي كود شراء. متعمولة عمدًا مش دلوقتي.
import { sendMessage, answerCallback, editMessage } from './tg.js';
import { all, first, run, getSettings } from './store.js';
import { displayName, escapeHtml, mention, messageText } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';
import { cairoDay } from './titles.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = (ms = Date.now()) => new Date(ms).toISOString();

export const CURRENCY = 'ج.م';
export const MAX_CASH = 1_000_000_000;

export const SALARY_BASE = 250;
export const SALARY_STREAK_BONUS = 75;
export const SALARY_STREAK_CAP = 10; // بعد ١٠ أيام المكافأة بتثبت
export const TREASURE_COOLDOWN = 3 * 3600 * 1000;
export const STEAL_COOLDOWN = 30 * 60 * 1000;
export const VAULT_MIN = 100;
export const VAULT_DAILY_RATE = 0.02; // ٢٪ في اليوم على الحصالة
export const JAIL_MS = 3600 * 1000;

/** سلّم العقارات: ميكروباص ← برج. الإيجار يومي بيتحصل مرة في اليوم. */
export const PROPS = [
  { id: 'micro', name: 'ميكروباص', emoji: '🚐', price: 2_000, rent: 150 },
  { id: 'koshk', name: 'كشك', emoji: '🏪', price: 5_000, rent: 320 },
  { id: 'mahal', name: 'محل', emoji: '🏬', price: 12_000, rent: 700 },
  { id: 'garage', name: 'جراج', emoji: '🅿️', price: 25_000, rent: 1_300 },
  { id: 'building', name: 'عمارة', emoji: '🏢', price: 60_000, rent: 3_000 },
  { id: 'factory', name: 'مصنع', emoji: '🏭', price: 150_000, rent: 7_000 },
  { id: 'mall', name: 'مول', emoji: '🛍️', price: 350_000, rent: 16_000 },
  { id: 'tower', name: 'برج', emoji: '🌆', price: 800_000, rent: 36_000 },
];

// مكان نجوم تليجرام — مش متنفذ. أي عنصر هنا لازم يبقى بشراء نجوم صريح من المستخدم.
export const STARS_ITEMS = [];

export const propById = (id) => PROPS.find((p) => p.id === id) || null;

export function money(n) {
  const value = Math.round(Number(n) || 0);
  return `${value.toLocaleString('en-US')} ${CURRENCY}`;
}

// ---------------- الحساب ----------------

export async function ensureAccount(env, chatId, userId) {
  const existing = await one(env, 'SELECT * FROM bank WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  if (existing) return existing;
  await w(
    env,
    'INSERT OR IGNORE INTO bank (chat_id, user_id, cash, vault, streak, wanted, updated_at) VALUES (?, ?, 0, 0, 0, 0, ?)',
    [String(chatId), userId, iso()],
  );
  return (await one(env, 'SELECT * FROM bank WHERE chat_id = ? AND user_id = ?', [String(chatId), userId])) || {
    chat_id: String(chatId), user_id: userId, cash: 0, vault: 0, streak: 0, wanted: 0,
  };
}

async function setCash(env, chatId, userId, value) {
  const capped = Math.max(0, Math.min(MAX_CASH, Math.round(value)));
  await w(env, 'UPDATE bank SET cash = ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [capped, iso(), String(chatId), userId]);
  return capped;
}

async function addCash(env, chatId, userId, amount) {
  const acc = await ensureAccount(env, chatId, userId);
  return setCash(env, chatId, userId, Number(acc.cash) + Number(amount));
}

// ---------------- الراتب ----------------

/** راتب يومي واحد، ومكافأة استمرارية بتزيد لحد ١٠ أيام. */
export async function paySalary(env, chatId, userId, { now = Date.now() } = {}) {
  const acc = await ensureAccount(env, chatId, userId);
  const today = cairoDay(new Date(now));
  if (acc.last_salary === today) return { ok: false, reason: 'today', streak: Number(acc.streak) || 0 };

  const yesterday = cairoDay(new Date(now - 24 * 3600 * 1000));
  const streak = acc.last_salary === yesterday ? (Number(acc.streak) || 0) + 1 : 1;
  const bonus = Math.min(streak, SALARY_STREAK_CAP) * SALARY_STREAK_BONUS;
  const amount = SALARY_BASE + bonus;
  await w(
    env,
    'UPDATE bank SET cash = MIN(cash + ?, ?), last_salary = ?, streak = ?, updated_at = ? WHERE chat_id = ? AND user_id = ?',
    [amount, MAX_CASH, today, streak, iso(now), String(chatId), userId],
  );
  return { ok: true, amount, streak, base: SALARY_BASE, bonus };
}

// ---------------- الكنز ----------------

const TREASURE_TIERS = [
  { upto: 55, label: 'كنز صغير', min: 100, max: 350 },
  { upto: 85, label: 'كنز متوسط', min: 350, max: 900 },
  { upto: 97, label: 'كنز كبير', min: 900, max: 2_000 },
  { upto: 100, label: 'كنز فاضي', min: 0, max: 0 },
];

export function rollTreasure(rng = Math.random) {
  const roll = rng() * 100;
  const tier = TREASURE_TIERS.find((t) => roll < t.upto) || TREASURE_TIERS[0];
  const span = tier.max - tier.min;
  const amount = span > 0 ? tier.min + Math.floor(rng() * (span + 1)) : 0;
  return { label: tier.label, amount };
}

export async function openTreasure(env, chatId, userId, { now = Date.now(), rng = Math.random } = {}) {
  const acc = await ensureAccount(env, chatId, userId);
  const last = Date.parse(acc.last_treasure || '');
  if (Number.isFinite(last) && now - last < TREASURE_COOLDOWN) {
    return { ok: false, reason: 'cooldown', wait: TREASURE_COOLDOWN - (now - last) };
  }
  const roll = rollTreasure(rng);
  await w(env, 'UPDATE bank SET last_treasure = ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [iso(now), iso(now), String(chatId), userId]);
  if (roll.amount > 0) await addCash(env, chatId, userId, roll.amount);
  return { ok: true, ...roll };
}

// ---------------- الحصالة ----------------

export async function vaultInterest(env, chatId, userId, { now = Date.now() } = {}) {
  const acc = await ensureAccount(env, chatId, userId);
  const today = cairoDay(new Date(now));
  const vault = Number(acc.vault) || 0;
  if (vault <= 0 || acc.vault_day === today) return 0;
  const interest = Math.floor(vault * VAULT_DAILY_RATE);
  await w(
    env,
    'UPDATE bank SET vault = vault + ?, vault_day = ?, updated_at = ? WHERE chat_id = ? AND user_id = ?',
    [interest, today, iso(now), String(chatId), userId],
  );
  return interest;
}

export async function vaultMove(env, chatId, userId, dir, amount, { now = Date.now() } = {}) {
  const acc = await ensureAccount(env, chatId, userId);
  const value = Math.round(Number(amount) || 0);
  if (!Number.isFinite(value) || value < VAULT_MIN) return { ok: false, reason: 'min' };
  const cash = Number(acc.cash) || 0;
  const vault = Number(acc.vault) || 0;
  if (dir === 'in') {
    if (cash < value) return { ok: false, reason: 'cash' };
    await w(env, 'UPDATE bank SET cash = cash - ?, vault = vault + ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [value, value, iso(now), String(chatId), userId]);
    return { ok: true, cash: cash - value, vault: vault + value };
  }
  if (vault < value) return { ok: false, reason: 'vault' };
  await w(env, 'UPDATE bank SET cash = cash + ?, vault = vault - ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [value, value, iso(now), String(chatId), userId]);
  return { ok: true, cash: cash + value, vault: vault - value };
}

// ---------------- السرقة والشرطة ----------------

export function stealChance(wanted) {
  return Math.max(0.25, 0.6 - 0.1 * (Number(wanted) || 0));
}

export async function steal(env, chatId, thief, target, { now = Date.now(), rng = Math.random } = {}) {
  if (!target) return { ok: false, reason: 'reply' };
  if (target.id === thief.id) return { ok: false, reason: 'self' };
  if (target.is_bot) return { ok: false, reason: 'bot' };
  const me = await ensureAccount(env, chatId, thief.id);
  const jail = Date.parse(me.jail_until || '');
  if (Number.isFinite(jail) && jail > now) return { ok: false, reason: 'jail', wait: jail - now };
  const last = Date.parse(me.last_steal || '');
  if (Number.isFinite(last) && now - last < STEAL_COOLDOWN) return { ok: false, reason: 'cooldown', wait: STEAL_COOLDOWN - (now - last) };

  const them = await ensureAccount(env, chatId, target.id);
  const theirCash = Number(them.cash) || 0;
  if (theirCash < 100) return { ok: false, reason: 'poor' };

  await w(env, 'UPDATE bank SET last_steal = ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [iso(now), iso(now), String(chatId), thief.id]);
  const chance = stealChance(me.wanted);
  if (rng() > chance) {
    const fine = Math.min(500, Math.max(50, Math.floor((Number(me.cash) || 0) * 0.05)));
    const wanted = Math.min(5, (Number(me.wanted) || 0) + 1);
    await w(env, 'UPDATE bank SET wanted = ?, cash = MAX(0, cash - ?), updated_at = ? WHERE chat_id = ? AND user_id = ?', [wanted, fine, iso(now), String(chatId), thief.id]);
    return { ok: false, reason: 'caught', fine, wanted };
  }
  const pct = 0.1 + rng() * 0.1;
  const amount = Math.max(50, Math.min(5_000, Math.floor(theirCash * pct)));
  await setCash(env, chatId, target.id, theirCash - amount);
  await addCash(env, chatId, thief.id, amount);
  return { ok: true, amount, chance };
}

export async function callPolice(env, chatId, officer, target, { now = Date.now() } = {}) {
  if (!target) return { ok: false, reason: 'reply' };
  if (target.id === officer.id) return { ok: false, reason: 'self' };
  if (target.is_bot) return { ok: false, reason: 'bot' };
  const them = await ensureAccount(env, chatId, target.id);
  const wanted = Number(them.wanted) || 0;
  if (wanted < 1) return { ok: false, reason: 'clean' };
  const theirCash = Number(them.cash) || 0;
  const fine = Math.min(3_000, Math.max(100, Math.floor(theirCash * 0.1)));
  await w(env, 'UPDATE bank SET wanted = 0, jail_until = ?, cash = MAX(0, cash - ?), updated_at = ? WHERE chat_id = ? AND user_id = ?', [iso(now + JAIL_MS), fine, iso(now), String(chatId), target.id]);
  if (fine > 0) await addCash(env, chatId, officer.id, fine);
  return { ok: true, fine, reward: fine };
}

// ---------------- العقارات ----------------

export async function propsOf(env, chatId, userId) {
  const rows = await q(env, 'SELECT prop, last_rent FROM bank_props WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  return rows.map((r) => ({ prop: propById(r.prop), lastRent: r.last_rent })).filter((x) => x.prop);
}

export async function buyProp(env, chatId, userId, propId, { now = Date.now() } = {}) {
  const prop = propById(propId);
  if (!prop) return { ok: false, reason: 'unknown' };
  const acc = await ensureAccount(env, chatId, userId);
  const owned = await one(env, 'SELECT prop FROM bank_props WHERE chat_id = ? AND user_id = ? AND prop = ?', [String(chatId), userId, propId]);
  if (owned) return { ok: false, reason: 'owned' };
  if ((Number(acc.cash) || 0) < prop.price) return { ok: false, reason: 'cash', need: prop.price - (Number(acc.cash) || 0) };
  await w(env, 'UPDATE bank SET cash = cash - ?, updated_at = ? WHERE chat_id = ? AND user_id = ?', [prop.price, iso(now), String(chatId), userId]);
  await w(env, 'INSERT INTO bank_props (chat_id, user_id, prop, bought_at, last_rent) VALUES (?, ?, ?, ?, NULL)', [String(chatId), userId, propId, iso(now)]);
  return { ok: true, prop };
}

export async function collectRent(env, chatId, userId, { now = Date.now() } = {}) {
  const today = cairoDay(new Date(now));
  const rows = await q(env, 'SELECT prop, last_rent FROM bank_props WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  let total = 0;
  const collected = [];
  for (const row of rows) {
    const prop = propById(row.prop);
    if (!prop || row.last_rent === today) continue;
    await w(env, 'UPDATE bank_props SET last_rent = ? WHERE chat_id = ? AND user_id = ? AND prop = ?', [today, String(chatId), userId, row.prop]);
    total += prop.rent;
    collected.push(prop);
  }
  if (total > 0) await addCash(env, chatId, userId, total);
  return { ok: total > 0, total, collected, reason: total > 0 ? null : 'today' };
}

// ---------------- الكروت ----------------

async function accountSummary(env, chatId, userId, { now = Date.now() } = {}) {
  const acc = await ensureAccount(env, chatId, userId);
  const props = await propsOf(env, chatId, userId);
  const dailyRent = props.reduce((s, p) => s + p.prop.rent, 0);
  return { acc, props, dailyRent, cash: Number(acc.cash) || 0, vault: Number(acc.vault) || 0 };
}

export async function moneyCard(env, chatId, userId, { now = Date.now() } = {}) {
  const { cash, vault, props, dailyRent, acc } = await accountSummary(env, chatId, userId);
  const lines = [
    '🏦 <b>البنك</b>',
    RULE,
    `💰 الكاش: <b>${money(cash)}</b>`,
    `🐷 الحصالة: ${money(vault)} <i>(مش بتتسرق — ٢٪ في اليوم)</i>`,
    `🏠 العقارات: ${ar(props.length)} من ${ar(PROPS.length)} · إيجار ${money(dailyRent)}/يوم`,
  ];
  if (Number(acc.wanted) > 0) lines.push(`🚨 مطلوب: مستوى ${ar(Number(acc.wanted))} — الشرطة بتقبض عليك لو حد بلّغ`);
  const jail = Date.parse(acc.jail_until || '');
  if (Number.isFinite(jail) && jail > now) lines.push(`🚔 في الحبس لحد ${new Date(jail).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })}`);
  lines.push(RULE, '<i>راتب كل يوم · كنز كل ٣ ساعات · «اسرق» و«شرطة» بالرد على حد.</i>');
  const keyboard = {
    inline_keyboard: [
      [{ text: '💵 راتب', callback_data: 'bk:salary' }, { text: '📦 كنز', callback_data: 'bk:treasure' }],
      [{ text: '🐷 الحصالة', callback_data: 'bk:vault' }, { text: '🏠 عقارات', callback_data: 'bk:props' }],
      [{ text: '🧾 تحصيل الإيجار', callback_data: 'bk:rent' }],
    ],
  };
  return { text: lines.join('\n'), keyboard };
}

export async function vaultCard(env, chatId, userId, { now = Date.now() } = {}) {
  const interest = await vaultInterest(env, chatId, userId, { now });
  const { cash, vault } = await accountSummary(env, chatId, userId, { now });
  const lines = [
    '🐷 <b>الحصالة</b>',
    RULE,
    `في الحصالة: <b>${money(vault)}</b>`,
    `في إيدك: ${money(cash)}`,
    interest > 0 ? `+${money(interest)} فوايد النهاردة ✅` : '<i>فوايد ٢٪ بتتحسب مرة كل يوم.</i>',
    RULE,
    '<i>اللي في الحصالة مش بيتسرق. أقل مبلغ ١٠٠.</i>',
  ];
  const keyboard = {
    inline_keyboard: [
      [{ text: '⬇️ ايداع 100', callback_data: 'bk:in:100' }, { text: '⬇️ ايداع 500', callback_data: 'bk:in:500' }],
      [{ text: '⬆️ سحب 100', callback_data: 'bk:out:100' }, { text: '⬆️ سحب 500', callback_data: 'bk:out:500' }],
      [{ text: '🏦 رجوع', callback_data: 'bk:home' }],
    ],
  };
  return { text: lines.join('\n'), keyboard };
}

export async function propsCard(env, chatId, userId, { now = Date.now() } = {}) {
  const owned = new Set((await propsOf(env, chatId, userId)).map((p) => p.prop.id));
  const { cash } = await accountSummary(env, chatId, userId, { now });
  const lines = ['🏠 <b>العقارات</b>', RULE, `الكاش: <b>${money(cash)}</b>`, '<i>كل عقار بيجيب إيجاره مرة في اليوم — بتتحصل كلها بزر واحد.</i>', RULE];
  const rows = [];
  for (const prop of PROPS) {
    const mine = owned.has(prop.id);
    lines.push(`${prop.emoji} ${prop.name} — ${money(prop.price)} · إيجار ${money(prop.rent)}/يوم${mine ? ' ✅' : ''}`);
    if (!mine) rows.push([{ text: `${prop.emoji} اشتري ${prop.name}`, callback_data: `bk:buy:${prop.id}` }]);
  }
  rows.push([{ text: '🧾 تحصيل الإيجار', callback_data: 'bk:rent' }, { text: '🏦 رجوع', callback_data: 'bk:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

// ---------------- الأوامر ----------------

// 2027-01-01 · «شرطة» بالطاء المربوطة بتتطبع لـ«شرطه» (normalise)، فكانت مش في القايمة
// ووقت شرطة ما كانش بيوصل خالص — أمر ميت للعضو. الاتنين مكتوبين دلوقتي.
const BANK_COMMANDS = ['فلوسي', 'البنك', 'راتب', 'كنز', 'عقارات', 'اسرق', 'شرطة', 'شرطه', 'ممتلكاتي', 'توب الفلوس'];

const AMOUNT_CMD = /^(تحويل|بقشيش|شيك)\s+([\d٠-٩]+)$/;

export async function handleBankCommand(env, message, ctx = {}) {
  const raw = String(ctx?.raw || '').trim();
  const amountMatch = raw.match(AMOUNT_CMD);
  const bareTransfer = /^(تحويل|بقشيش|شيك)$/.test(raw);
  // 2027-01-01 · «تحويل 10 لـ 123» أو أي صيغة مش نظيفة كانت بتسكت خالص: المطابقة
  // بتطلب «تحويل <رقم>» بالحرف، والباقي بيرجع false فمفيش أي رد. أي رسالة بتبدأ
  // بأمر تحويل وفيها رقم/@/«لـ» بتاخد الشكل الصح — والكلام العادي اللي بيبدأ بـ«تحويل» بيسكت زي ما هو.
  const transferish = /^(تحويل|بقشيش|شيك)(\s|$)/.test(raw);
  if (!BANK_COMMANDS.includes(raw) && !amountMatch && !bareTransfer) {
    if (!transferish || !/[\d٠-٩]|@/.test(raw)) return false;
    return sendMessage(env, message.chat.id, 'اكتب المبلغ كده: «تحويل 500» — واعمل رد على رسالة اللي هتحوّل له (أو «بقشيش 100»).');
  }
  const chatId = message.chat.id;
  const user = message.from || {};
  if (message.chat.type === 'private' || Number(chatId) > 0) {
    return sendMessage(env, chatId, 'البنك في الجروبات — اكتب «فلوسي» في الجروب.');
  }
  const settings = await getSettings(env, chatId).catch(() => null);
  if (!settings?.games?.enabled) return false;

  if (raw === 'فلوسي' || raw === 'البنك') {
    const card = await moneyCard(env, chatId, user.id);
    return sendMessage(env, chatId, card.text, { reply_markup: card.keyboard });
  }

  if (raw === 'راتب') {
    const res = await paySalary(env, chatId, user.id);
    if (!res.ok) return sendMessage(env, chatId, `خدت راتب النهاردة خلاص 💤\nتعالى بكرة — وكل يوم ورا بعض بيزود المكافأة (${ar(SALARY_STREAK_CAP)} أيام بحد أقصى).`);
    return sendMessage(
      env,
      chatId,
      `💵 <b>راتب النهاردة</b>\n${mention(user.id, displayName(user))} خد <b>${money(res.amount)}</b>\n<i>أساسي ${money(res.base)} + مكافأة استمرارية ${money(res.bonus)} (${ar(res.streak)} يوم ورا بعض)</i>`,
    );
  }

  if (raw === 'كنز') {
    const res = await openTreasure(env, chatId, user.id);
    if (!res.ok) {
      const mins = Math.ceil(res.wait / 60000);
      return sendMessage(env, chatId, `📦 الكنز اللي بعده بعد ${ar(mins)} دقيقة.`);
    }
    if (!res.amount) return sendMessage(env, chatId, `📦 ${mention(user.id, displayName(user))} لقى الكنز… وفاضي 😅`);
    return sendMessage(env, chatId, `📦 <b>${res.label}</b>\n${mention(user.id, displayName(user))} لقى <b>${money(res.amount)}</b> في الكنز!`);
  }

  if (raw === 'عقارات') {
    const card = await propsCard(env, chatId, user.id);
    return sendMessage(env, chatId, card.text, { reply_markup: card.keyboard });
  }

  if (raw === 'اسرق') {
    const res = await steal(env, chatId, user, message.reply_to_message?.from);
    const target = message.reply_to_message?.from;
    if (res.ok) {
      return sendMessage(
        env,
        chatId,
        `🥷 ${mention(user.id, displayName(user))} سرق <b>${money(res.amount)}</b> من ${mention(target.id, displayName(target))}!\n<i>الحصالة أمان — اللي فيها مش بيتسرق.</i>`,
      );
    }
    const why = {
      reply: 'رد على اللي هتسرقه — «اسرق» لوحدها مش بتنفع.',
      self: 'بتسرق نفسك؟ 😅',
      bot: 'البوت مش بيمسك فلوس.',
      poor: 'الراجل ده مفيهوش حاجة تتسرق.',
      jail: `إنت في الحبس — استنى ${ar(Math.ceil(res.wait / 60000))} دقيقة.`,
      cooldown: `استنى ${ar(Math.ceil(res.wait / 60000))} دقيقة قبل السرقة اللي بعدها.`,
      caught: `🚨 اتقبض عليك! غرامة <b>${money(res.fine)}</b> وبقيت مطلوب مستوى ${ar(res.wanted)}.`,
    }[res.reason] || 'مش هينفع.';
    return sendMessage(env, chatId, why);
  }

  // «تحويل» لوحدها من غير مبلغ: نقول للمستخدم الشكل الصح بدل السكوت.
  if (bareTransfer) {
    return sendMessage(env, chatId, 'اكتب المبلغ كمان: «تحويل 500» أو «بقشيش 100» — واعمل رد على اللي هتحوّل له.');
  }

  // تحويل / بقشيش <المبلغ> بالرد على الشخص
  if (amountMatch) {
    const kind = amountMatch[1];
    const amount = Number(String(amountMatch[2]).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    const target = message.reply_to_message?.from;
    if (!target) return sendMessage(env, chatId, kind === 'بقشيش' ? 'رد على اللي هتديله بقشيش — «بقشيش 100» لوحدها مش بتنفع.' : 'رد على اللي هتحوّل له — «تحويل 100» لوحدها مش بتنفع.');
    if (Number(target.id) === Number(user.id)) return sendMessage(env, chatId, kind === 'بقشيش' ? 'بقشيش لنفسك؟ 😅' : 'بتحوّل لنفسك؟ 😅');
    if (!Number.isFinite(amount) || amount <= 0) return sendMessage(env, chatId, 'اكتب مبلغ صحيح — مثال: «تحويل 500».');
    if (target.is_bot) return sendMessage(env, chatId, 'البوت مش بيمسك فلوس — حوّل لعضو.');
    const acc = await ensureAccount(env, chatId, user.id);
    const cash = Number(acc.cash) || 0;
    const fee = kind === 'تحويل' ? Math.max(1, Math.round(amount * 0.02)) : 0;
    if (cash < amount + fee) return sendMessage(env, chatId, `معاك ${money(cash)} بس — مش كفاية${fee ? ` (وفيه رسوم تحويل ${money(fee)})` : ''}.`);
    // 2026-12-29 · سقف الحساب: لو المستقبِل قرب من الحد الأقصى، الفلوس كانت بتتبخر
    // (المُرسِل يتخصم والمستقبِل يتقص عند السقف). بنرفض قبل أي خصم.
    const targetAcc = await ensureAccount(env, chatId, target.id);
    const room = MAX_CASH - (Number(targetAcc.cash) || 0);
    if (amount > room) {
      const canSend = Math.max(0, room);
      return sendMessage(env, chatId, canSend > 0
        ? `حساب ${mention(target.id, displayName(target))} قرب من الحد الأقصى — ينفع تحوّل <b>${money(canSend)}</b> بس.`
        : `حساب ${mention(target.id, displayName(target))} وصل الحد الأقصى — مش هينفع تحوّل له دلوقتي.`);
    }
    await addCash(env, chatId, user.id, -(amount + fee));
    await addCash(env, chatId, target.id, amount);
    const left = Math.max(0, cash - amount - fee);
    if (kind === 'بقشيش') {
      return sendMessage(env, chatId, `💵 ${mention(user.id, displayName(user))} دفع بقشيش <b>${money(amount)}</b> لـ ${mention(target.id, displayName(target))} 👏\n<i>فاضل معاك: ${money(left)}</i>`);
    }
    return sendMessage(env, chatId, `🏦 ${mention(user.id, displayName(user))} حوّل <b>${money(amount)}</b> لـ ${mention(target.id, displayName(target))}${fee ? `\n<i>رسوم التحويل: ${money(fee)}</i>` : ''}\n<i>فاضل معاك: ${money(left)}</i>`);
  }

  // ممتلكاتي — كل العقارات اللي باسمك وإيجارها
  if (raw === 'ممتلكاتي') {
    const mine = await propsOf(env, chatId, user.id);
    if (!mine.length) return sendMessage(env, chatId, 'مفيش عقارات باسمك لسه — اكتب «عقارات» واشتري حاجة.');
    const lines = mine.map((p) => `${p.prop.emoji} ${p.prop.name} — إيجار ${money(p.prop.rent)}/يوم`);
    return sendMessage(env, chatId, `🏠 <b>ممتلكاتك (${ar(mine.length)})</b>\n${lines.join('\n')}\n<i>حصّل الإيجار بزر «تحصيل الإيجار» في «عقارات».</i>`);
  }

  // توب الفلوس — أغنى ١٠ في الجروب (كاش + حصالة)
  if (raw === 'توب الفلوس') {
    const rows = await q(env, 'SELECT user_id, cash, vault FROM bank WHERE chat_id = ? ORDER BY (cash + vault) DESC LIMIT 10', [String(chatId)]);
    if (!rows?.length) return sendMessage(env, chatId, 'مفيش حسابات بنكية لسه — اكتب «فلوسي» تفتح حساب.');
    const names = await q(env, 'SELECT user_id, first_name FROM members WHERE chat_id = ?', [String(chatId)]);
    const byId = new Map((names || []).map((m) => [Number(m.user_id), m.first_name]));
    const body = rows.map((r, i) => `${ar(i + 1)}. ${byId.get(Number(r.user_id)) || 'عضو'} — ${money(Number(r.cash) + Number(r.vault))}`).join('\n');
    return sendMessage(env, chatId, `💰 <b>توب الفلوس</b>\n${body}`);
  }

  // شرطة
  const res = await callPolice(env, chatId, user, message.reply_to_message?.from);
  const target = message.reply_to_message?.from;
  if (res.ok) {
    return sendMessage(
      env,
      chatId,
      `🚔 ${mention(user.id, displayName(user))} بلّغ عن ${mention(target.id, displayName(target))} — دفع غرامة <b>${money(res.fine)}</b>، والكاش اللي اتصادر راح للمُبلّغ.\n<i>المطلوب بقى نضيف، بس محبوس ساعة ميقدرش يسرق.</i>`,
    );
  }
  const why = {
    reply: 'رد على المطلوب اللي هتبلّغ عنه.',
    self: 'مش هتبلّغ عن نفسك.',
    bot: 'البوت مش مطلوب.',
    clean: 'الراجل ده نضيف — مفيش بلاغات عليه.',
  }[res.reason] || 'مش هينفع.';
  return sendMessage(env, chatId, why);
}

// ---------------- الأزرار ----------------

export async function bankCallback(env, cq) {
  const data = String(cq.data || '');
  if (!data.startsWith('bk:')) return false;
  const chatId = cq.message?.chat?.id;
  const userId = cq.from?.id;
  if (!chatId || !userId) return false;
  const parts = data.split(':');
  const action = parts[1];

  if (action === 'home') {
    const card = await moneyCard(env, chatId, userId);
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'vault') {
    const card = await vaultCard(env, chatId, userId);
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'props') {
    const card = await propsCard(env, chatId, userId);
    await answerCallback(env, cq.id, '');
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'in' || action === 'out') {
    const res = await vaultMove(env, chatId, userId, action, Number(parts[2]));
    await answerCallback(env, cq.id, res.ok ? (action === 'in' ? '✅ اتحول للحصالة' : '✅ رجع لإيدك') : {
      min: 'أقل مبلغ ١٠٠',
      cash: 'الكاش اللي معاك مش كفاية',
      vault: 'اللي في الحصالة مش كفاية',
    }[res.reason] || 'مش هينفع');
    const card = await vaultCard(env, chatId, userId);
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'buy') {
    const res = await buyProp(env, chatId, userId, parts[2]);
    await answerCallback(env, cq.id, res.ok ? `✅ اشتريت ${res.prop.name}` : {
      owned: 'العقار ده عندك خلاص',
      cash: `ناقصك ${money(res.need || 0)}`,
      unknown: 'عقار مش معروف',
    }[res.reason] || 'مش هينفع');
    const card = await propsCard(env, chatId, userId);
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'rent') {
    const res = await collectRent(env, chatId, userId);
    await answerCallback(env, cq.id, res.ok ? `✅ ${money(res.total)}` : 'مفيش إيجار مستحق النهاردة');
    return true;
  }

  if (action === 'salary') {
    const res = await paySalary(env, chatId, userId);
    await answerCallback(env, cq.id, res.ok ? `💵 ${money(res.amount)}` : 'خدت راتب النهاردة خلاص');
    const card = await moneyCard(env, chatId, userId);
    await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => {});
    return true;
  }

  if (action === 'treasure') {
    const res = await openTreasure(env, chatId, userId);
    await answerCallback(env, cq.id, res.ok ? (res.amount ? `📦 ${money(res.amount)}` : '📦 فاضي') : `بعد ${ar(Math.ceil(res.wait / 60000))} دقيقة`);
    return true;
  }

  return false;
}
