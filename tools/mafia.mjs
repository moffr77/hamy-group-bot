// مافيا كاملة من أولها لآخرها: أدوار، ليل، نهار، تصويت، فوز، وإعادة لعب — بنفس updates تيليجرام.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena, clearGameCache } from '../src/arena.js';

let n = 0;
const HOST = 1;
const PIDS = [1, 5001, 5002, 5003, 5004, 5005, 5006, 5007, 5008];
const NAMES = { 1: 'محمد', 5001: 'سارة', 5002: 'أحمد', 5003: 'منة', 5004: 'علي', 5005: 'نور', 5006: 'خالد', 5007: 'مي', 5008: 'حسن' };

const msg = (chat, uid, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: NAMES[uid] }, text } });
const cb = (chat, uid, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: NAMES[uid] }, data, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } } });
const priv = (uid, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: NAMES[uid] }, data, message: { message_id: 9, chat: { id: uid, type: 'private' } } } });

const results = [];
const check = (name, ok, extra = '') => results.push({ name, ok: !!ok, extra });

function dbRow(db, chat) {
  const r = db.prepare('SELECT json, version FROM game_state WHERE chat_id = ?').get(chat);
  return r ? { state: JSON.parse(r.json), version: r.version } : null;
}
function lastText(calls, chat) {
  const t = calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '');
  return t.at(-1) || '';
}
function answers(calls, uid) {
  return calls.filter((c) => c.method === 'answerCallbackQuery' && c.body.text).map((c) => c.body.text);
}

async function newGame(env, db, size) {
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', HOST);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  await handleUpdate(env, msg(chat, HOST, 'مافيا'));
  for (const p of PIDS.slice(0, size)) await handleUpdate(env, cb(chat, p, 'mf:join'));
  const before = arena.get(chat);
  const joinOk = before && before.players.length === size;
  await handleUpdate(env, cb(chat, HOST, 'mf:go'));
  const state = arena.get(chat);
  return { chat, state, joinOk };
}

// دورة ليل كاملة: المافيا بتقتل، الدكتور بيحمي، الشريف بيتحقق — كلها من الخاص.
async function night(env, chat, { saveSelf = true, victimId = null } = {}) {
  if (!arena.get(chat)) await handleUpdate(env, msg(chat, HOST, 'السلام عليكم')); // isolate بارد: بنقرا الحالة من D1
  const state = arena.get(chat);
  const alive = state.players.filter((p) => p.alive);
  const mafia = alive.filter((p) => p.role === 'مافيا');
  const doc = alive.find((p) => p.role === 'دكتور');
  const sheriff = alive.find((p) => p.role === 'شريف');
  const victim = victimId ? state.players.find((p) => p.id === victimId) : alive.find((p) => p.role === 'مواطن') || alive.find((p) => p.role !== 'مافيا');
  for (const m of mafia) await handleUpdate(env, priv(m.id, 'mf:kill:' + victim.id));
  // الدكتور لو هو نفسه الضحية، بيحمي حد تاني — عشان القتل يبان
  const saveTarget = saveSelf
    ? (doc && doc.id !== victim.id ? doc.id : (alive.find((p) => p.id !== victim.id) || doc).id)
    : victim.id;
  if (doc) await handleUpdate(env, priv(doc.id, 'mf:save:' + saveTarget));
  if (sheriff && mafia[0]) await handleUpdate(env, priv(sheriff.id, 'mf:check:' + mafia[0].id));
  await handleUpdate(env, msg(chat, HOST, 'ليل خلص'));
  return { victim, mafia, doc, sheriff };
}

// تصويت النهار: كل الأحياء يصوّتوا على نفس الهدف، وبعدها «خلص التصويت».
async function day(env, chat, targetId) {
  const state = arena.get(chat);
  for (const p of state.players.filter((x) => x.alive)) await handleUpdate(env, cb(chat, p.id, 'mf:vote:' + targetId));
  await handleUpdate(env, msg(chat, HOST, 'خلص التصويت'));
}

function won(text) {
  return /كسبوا|كسبت/.test(text);
}

// ——— 1) 4 لاعبين: المواطنين يكسبوا (المافيا تخرج بالتصويت) ———
{
  clearGameCache();
  const { env, calls, db } = makeEnv({ owner: HOST });
  const { chat, state, joinOk } = await newGame(env, db, 4);
  check('4 لاعبين: التسجيل اتم', joinOk && state?.players.length === 4);
  const roles = state.players.map((p) => p.role);
  const counts = { مافيا: roles.filter((r) => r === 'مافيا').length, دكتور: roles.filter((r) => r === 'دكتور').length, شريف: roles.filter((r) => r === 'شريف').length, مواطن: roles.filter((r) => r === 'مواطن').length };
  check('توزيع الأدوار لـ4: مافيا 1 · دكتور 1 · شريف 1 · مواطن 1', counts['مافيا'] === 1 && counts['دكتور'] === 1 && counts['شريف'] === 1 && counts['مواطن'] === 1, JSON.stringify(counts));
  const dms = PIDS.slice(0, 4).map((p) => calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === p && /دورك في مافيا/.test(c.body.text || '')).length);
  check('كل لاعب وصله دوره في الخاص مرة واحدة', dms.every((x) => x === 1), dms.join(','));
  check('المرحلة بقت ليل والنسخة اتحفظت في D1', dbRow(db, chat)?.state.phase === 'night');

  const nightInfo = await night(env, chat, { saveSelf: true });
  const afterNight = dbRow(db, chat).state;
  check('قتل الليل اشتغل: الضحية خرجت', afterNight.players.find((p) => p.id === nightInfo.victim.id).alive === false);
  check('نص النهار بيقول مين مات', new RegExp(NAMES[nightInfo.victim.id]).test(lastText(calls, chat)));

  const mafiaId = nightInfo.mafia[0].id;
  await day(env, chat, mafiaId);
  const voteTxt = calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '').find((t) => /أكتر الأصوات/.test(t)) || '';
  check('التصويت أخرج المافيا وكشف دورها', new RegExp(NAMES[mafiaId]).test(voteTxt) && /خرج من اللعبة/.test(voteTxt) && /مافيا/.test(voteTxt), voteTxt.slice(0, 60));
  const endTxt = calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '').slice(-2).join(' ');
  check('المواطنين كسبوا (المافيا خلصت)', /المواطنين كسبوا/.test(endTxt));
  check('اللعبة اتقفلت والصف اتشال من D1', arena.get(chat) === undefined && dbRow(db, chat) === null);

  // إعادة اللعب بعد النهاية
  await handleUpdate(env, msg(chat, HOST, 'مافيا'));
  for (const p of PIDS.slice(0, 4)) await handleUpdate(env, cb(chat, p, 'mf:join'));
  await handleUpdate(env, cb(chat, HOST, 'mf:go'));
  const again = arena.get(chat);
  check('لعبة جديدة بعد النهاية بتشتغل', again?.type === 'mafia' && again.phase === 'night' && again.players.length === 4);
}

// ——— 2) 8 لاعبين: المافيا تكسب ———
{
  clearGameCache();
  const { env, calls, db } = makeEnv({ owner: HOST });
  const { chat, state } = await newGame(env, db, 8);
  const roles = state.players.map((p) => p.role);
  const counts = { مافيا: roles.filter((r) => r === 'مافيا').length, دكتور: roles.filter((r) => r === 'دكتور').length, شريف: roles.filter((r) => r === 'شريف').length, مواطن: roles.filter((r) => r === 'مواطن').length };
  check('توزيع الأدوار لـ8: مافيا 2 · دكتور 1 · شريف 1 · 4 مواطنين', counts['مافيا'] === 2 && counts['دكتور'] === 1 && counts['شريف'] === 1 && counts['مواطن'] === 4, JSON.stringify(counts));

  let rounds = 0;
  let done = false;
  while (rounds < 12 && !done) {
    rounds += 1;
    await night(env, chat, { saveSelf: true });
    if (won(lastText(calls, chat))) { done = /المافيا كسبت/.test(lastText(calls, chat)); break; }
    const st = dbRow(db, chat)?.state;
    if (!st) { done = true; break; }
    const citizen = st.players.find((p) => p.alive && p.role === 'مواطن') || st.players.find((p) => p.alive && p.role !== 'مافيا');
    await day(env, chat, citizen.id);
    const t = lastText(calls, chat);
    if (won(t)) { done = /المافيا كسبت/.test(t); break; }
  }
  const allText = calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '').join(' | ');
  check('8 لاعبين: المافيا كسبت بشرط الأغلبية', /المافيا كسبت/.test(allText), 'جولات: ' + rounds);
  check('اللعبة اتقفلت بعد فوز المافيا', arena.get(chat) === undefined && dbRow(db, chat) === null);
}

// ——— 3) 6 لاعبين: الدكتور بيلحق الضحية ———
{
  clearGameCache();
  const { env, calls, db } = makeEnv({ owner: HOST });
  const { chat, state } = await newGame(env, db, 6);
  const aliveBefore = state.players.filter((p) => p.alive).length;
  const victim = state.players.filter((p) => p.alive && p.role !== 'مافيا')[0];
  await night(env, chat, { saveSelf: false, victimId: victim.id });
  const st = dbRow(db, chat).state;
  check('الدكتور لحّق: مفيش ضحايا والأحياء زي ما هما', st.players.filter((p) => p.alive).length === aliveBefore && /الدكتور لحّق/.test(lastText(calls, chat)));
  check('الشريف اتعرف على المافيا صح', answers(calls).some((t) => /حقيقة/.test(t) && /مافيا/.test(t)));
  check('بعد ليل من غير ضحايا: التصويت فتح', st.phase === 'day');
}

// ——— 4) الحمايات: التسجيل بعد البدء، البدء من غير صاحب اللعبة، أقل من 4، تصويت الميت ———
{
  clearGameCache();
  const { env, calls, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', HOST);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  await handleUpdate(env, msg(chat, HOST, 'مافيا'));
  for (const p of PIDS.slice(0, 3)) await handleUpdate(env, cb(chat, p, 'mf:join'));
  await handleUpdate(env, cb(chat, HOST, 'mf:go'));
  check('3 لاعبين: البدء مرفوض', /4 لاعبين/.test(answers(calls).at(-1) || ''));
  await handleUpdate(env, cb(chat, 5004, 'mf:join'));
  await handleUpdate(env, cb(chat, 5003, 'mf:go'));
  check('البدء من غير صاحب اللعبة مرفوض', /صاحب اللعبة/.test(answers(calls).at(-1) || ''));
  await handleUpdate(env, cb(chat, HOST, 'mf:go'));
  const started = arena.get(chat);
  check('4 لاعبين: اللعبة بدأت', started?.phase === 'night');
  await handleUpdate(env, cb(chat, 5008, 'mf:join'));
  check('التسجيل بعد البدء مرفوض', /بدأت/.test(answers(calls).at(-1) || ''));
  // قتل لاعب بالليل وتصويته في النهار
  const info = await night(env, chat, { saveSelf: true });
  await handleUpdate(env, cb(chat, info.victim.id, 'mf:vote:' + info.mafia[0].id));
  check('الميت مش بيصوّت', /مش من الأحياء/.test(answers(calls).at(-1) || ''));
}

// ——— 5) كوباك من الخاص في isolate بارد (مفيش كاش ولا حالة في الذاكرة) ———
{
  clearGameCache();
  const { env, calls, db } = makeEnv({ owner: HOST });
  const { chat, state } = await newGame(env, db, 6);
  const before = dbRow(db, chat).version;
  clearGameCache(); // isolate تاني ما شافش اللعبة
  const aliveBefore = state.players.filter((p) => p.alive).length;
  const victim = state.players.filter((p) => p.alive && p.role !== 'مافيا')[0];
  await night(env, chat, { saveSelf: true, victimId: victim.id });
  const st = dbRow(db, chat);
  const vAlive = st ? st.state.players.find((p) => p.id === victim.id)?.alive : '؟';
  check('كوباك من الخاص في isolate بارد: الحالة اتقرت من D1 واتكتبت صح', st && st.version > before && vAlive === false, 'نسخة ' + before + ' → ' + (st ? st.version : '؟') + ' · الضحية ' + victim.id + ' حي؟ ' + vAlive + ' · مرحلة ' + (st ? st.state.phase : '؟'));
  check('الليل اتحل والنهار فتح', st?.state.phase === 'day' && st.state.players.filter((p) => p.alive).length === aliveBefore - 1);
}

// ——— التقرير ———
let pass = 0;
for (const r of results) {
  console.log(`${r.ok ? '✔' : '✘'} ${r.name}${r.extra ? ' — ' + r.extra : ''}`);
  if (r.ok) pass += 1;
}
console.log(`\n== ${results.length} فحص · ${pass} نجح · ${results.length - pass} فشل`);
process.exit(pass === results.length ? 0 : 1);
