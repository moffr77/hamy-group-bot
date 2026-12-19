// جولة حقيقية: كل لعبة بتتلعب لآخرها، والنقط بتتأكد من الداتابيز.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1;
const P2 = 5001, P3 = 5002;
let n = 0;
const NAMES = { [OWNER]: 'محمد', [P2]: 'سارة', [P3]: 'أحمد' };

function msg(chat, uid, text, extra = {}) {
  return { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' }, from: { id: uid, first_name: NAMES[uid] || 'عضو', username: 'u' + uid }, text, ...extra } };
}
function cb(chat, uid, data) {
  return { update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: NAMES[uid] || 'عضو', username: 'u' + uid }, data, message: { message_id: 99, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' } } } };
}

const GAMES = [
  ['تحدي سريع', 'g:fast'], ['خمّن الرقم', 'g:num'], ['حجر ورقة مقص', 'g:rps'], ['أسئلة ثقافية', 'g:quiz'],
  ['المشنقة', 'g:hangman'], ['كلمة السر', 'g:password'], ['اوصف وخمن', 'g:describe'], ['مافيا', 'g:mafia'],
  ['دومينو', 'g:domino'], ['لودو', 'g:ludo'],
];

const { env, calls, db } = makeEnv();
env.__calls = calls;
const chat = uniqueChat();
await registerGroup(env, chat, 'جروب المذاكرة', OWNER);
const s = await getSettings(env, chat);
s.games = { enabled: true };
await saveSettings(env, chat, s);

const points = () => {
  const rows = db.prepare('SELECT user_id, points FROM members WHERE chat_id = ?').all(chat);
  return Object.fromEntries(rows.map((r) => [r.user_id, r.points]));
};

async function fire(update) {
  const before = env.__calls.length;
  let err = null;
  try { await handleUpdate(env, update); } catch (e) { err = e; }
  const made = env.__calls.slice(before);
  return { made, err };
}

function lastBot(made) {
  for (let i = made.length - 1; i >= 0; i -= 1) {
    const c = made[i];
    if (c.method === 'sendMessage' || c.method === 'editMessageText') return c;
  }
  return null;
}

const report = [];
for (const [title, data] of GAMES) {
  const startPoints = points();
  const start = await fire(cb(chat, OWNER, data));
  let last = lastBot(start.made);
  const path = [];
  let ended = false, err = start.err?.message || null;

  for (let step = 0; step < 40 && !ended && !err; step += 1) {
    const kb = last?.body?.reply_markup?.inline_keyboard;
    const text = String(last?.body?.text || '');
    if (/كسب|خسر|انتهت|خلصت|مبروك|نقط/.test(text) && /كسب|خسر|انتهت|خلصت|مبروك/.test(text)) { ended = true; break; }
    const uid = step % 2 === 0 ? OWNER : (title === 'مافيا' || title === 'دومينو' || title === 'لودو' ? P2 : OWNER);
    let upd;
    if (kb) {
      const flat = kb.flat().filter((b) => b.callback_data && !/^(c:|m:|g:|q:)/.test(b.callback_data));
      if (!flat.length) { path.push('مفيش أزرار قابلة للضغط'); break; }
      const pick = flat[0];
      path.push('ضغط: ' + (pick.text || pick.callback_data));
      upd = cb(chat, uid, pick.callback_data);
    } else {
      const guess = /رقم|خمّن/.test(text) ? String(30 + step) : /حرف|كلمة/.test(text) ? 'ا' : 'مصر';
      path.push('كتب: ' + guess);
      upd = msg(chat, uid, guess);
    }
    const res = await fire(upd);
    if (res.err) { err = res.err.message; break; }
    const next = lastBot(res.made);
    if (!next) { path.push('البوت سكت'); break; }
    last = next;
  }

  const endPoints = points();
  const gained = Object.fromEntries(Object.keys(endPoints).map((k) => [k, (endPoints[k] || 0) - (startPoints[k] || 0)]).filter(([, v]) => v));
  report.push({ title, steps: path.length, ended, err, gained, lastText: String(last?.body?.text || '').slice(0, 80).replace(/\n/g, ' ⏎ '), path: path.slice(0, 6) });
}

for (const r of report) {
  console.log(`${r.ended ? '✔ كاملة' : '✘ ناقصة'} · ${r.title} · خطوات ${r.steps}` + (r.err ? ' · خطأ: ' + r.err : ''));
  console.log('   آخر رسالة: ' + r.lastText);
  console.log('   نقط: ' + (Object.keys(r.gained).length ? JSON.stringify(r.gained) : 'مفيش'));
  console.log('   المسار: ' + r.path.join(' ← '));
}
