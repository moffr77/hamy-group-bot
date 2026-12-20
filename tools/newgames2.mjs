// اللعبتين الجداد: صح ولا غلط + أكمل المثل — من غير تيليجرام حقيقي.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';

let n = 0;
const OWNER = 1, P2 = 5001;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cb = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });
const out = [];
const check = (name, ok, extra = '') => out.push({ name, ok, extra });

const { env, calls, db } = makeEnv({ owner: OWNER });
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', OWNER);
const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
const points = (u) => db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, u)?.points || 0;
const lastText = () => calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '').at(-1) || '';

// صح ولا غلط: إجابة صح
await handleUpdate(env, msg(chat, OWNER, 'صح ولا غلط'));
let s = arena.get(chat);
check('صح ولا غلط: اللعبة بدأت بسؤال', s?.type === 'tf' && Boolean(s.text), s?.text);
await handleUpdate(env, cb(chat, P2, `tf:${s.id}:${s.isTrue ? 1 : 0}`));
check('صح ولا غلط: الإجابة الصح بتاخد 5 نقط', points(P2) === 5, 'نقط ' + points(P2));
check('صح ولا غلط: اللعبة اتقفلت بعد الإجابة', arena.get(chat) === undefined);

// صح ولا غلط: إجابة غلط
await handleUpdate(env, msg(chat, OWNER, 'صح ولا غلط'));
s = arena.get(chat);
const before = points(P2);
await handleUpdate(env, cb(chat, P2, `tf:${s.id}:${s.isTrue ? 0 : 1}`));
check('صح ولا غلط: الإجابة الغلط بتكشف الصح ومفيش نقط', points(P2) === before && /الصح/.test(calls.filter((c) => c.method === 'editMessageText').map((c) => c.body.text).at(-1) || ''), 'نقط ' + points(P2));

// أكمل المثل: إجابة صح
await handleUpdate(env, msg(chat, OWNER, 'أكمل المثل'));
s = arena.get(chat);
check('أكمل المثل: اللعبة بدأت بتلميح', s?.type === 'proverb' && Boolean(s.hint), s?.first);
const p3 = points(OWNER);
await handleUpdate(env, msg(chat, OWNER, s.missing));
check('أكمل المثل: الإجابة الصح بتاخد 5 نقط', points(OWNER) === p3 + 5 && arena.get(chat) === undefined, 'نقط ' + points(OWNER));

// أكمل المثل: 3 محاولات غلط
await handleUpdate(env, msg(chat, OWNER, 'أكمل المثل'));
s = arena.get(chat);
for (const wrong of ['كلمة غلط', 'تاني غلط', 'تالت غلط']) await handleUpdate(env, msg(chat, P2, wrong));
check('أكمل المثل: بعد 3 محاولات غلط بيكشف المثل', arena.get(chat) === undefined && /خلصت المحاولات/.test(lastText()), lastText().slice(0, 60));

let pass = 0;
for (const x of out) { if (x.ok) pass += 1; console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.extra ? ' — ' + String(x.extra).slice(0, 60) : ''}`); }
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
