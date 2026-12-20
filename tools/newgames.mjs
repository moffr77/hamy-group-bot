// اللعبتين الجداد: كل زرار بيتداس فعلًا.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';

const HOST = 1, P2 = 5001, P3 = 5002;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cb = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });
const out = [];

const { env, calls, db } = makeEnv({ owner: HOST });
env.__calls = calls;
async function fire(u) { const b = calls.length; let err = null; try { await handleUpdate(env, u); } catch (e) { err = e; } return { err, made: calls.slice(b) }; }
const txt = (made) => made.filter((c) => c.body?.text).map((c) => String(c.body.text).replace(/<[^>]+>/g, '').replace(/\n/g, ' ⏎ ')).join(' | ');
const check = (name, ok, detail) => out.push({ name, ok, detail });

// إكس أو
let chat = uniqueChat(); await registerGroup(env, chat, 'ج', HOST);
let s = await getSettings(env, chat); s.games = { enabled: true }; await saveSettings(env, chat, s);
let r = await fire(cb(chat, HOST, 'g:xo'));
check('إكس أو: رسالة البداية فيها سجّلني وابدأ', /سجّلني/.test(JSON.stringify(r.made.at(-1)?.body?.reply_markup || '')), txt(r.made));
await fire(cb(chat, HOST, 'xo:join'));
r = await fire(cb(chat, P2, 'xo:join'));
check('إكس أو: لاعب تاني سجل', (arena.get(chat)?.players?.length || 0) === 2, JSON.stringify(arena.get(chat)?.players?.map(p => p.mark)));
r = await fire(cb(chat, P2, 'xo:go'));
check('إكس أو: غير صاحب اللعبة ميقدرش يبدأ', /صاحب اللعبة/.test(JSON.stringify(r.made.at(-1)?.body?.text || '')), txt(r.made));
r = await fire(cb(chat, HOST, 'xo:go'));
check('إكس أو: صاحب اللعبة بدأ', arena.get(chat)?.started === true, txt(r.made));
// لعب لحد الفوز: صاحب اللعبة ❌ ياخد 0,1,2 والتاني ⭕ 3,4
const moves = [0, 3, 1, 4, 2];
for (const cell of moves) {
  const st = arena.get(chat); if (!st) break;
  const who = st.players[st.turn].id;
  r = await fire(cb(chat, who, 'xo:p:' + cell));
}
const won = txt(r.made);
const pts = db.prepare('SELECT user_id, points FROM members WHERE chat_id=?').all(chat);
check('إكس أو: حد كسب والنقط اتسجلت', /كسب/.test(won) && pts.some(p => p.points > 0), won + ' · ' + JSON.stringify(pts));

// سلسلة الكلمات
chat = uniqueChat(); await registerGroup(env, chat, 'ج', HOST);
s = await getSettings(env, chat); s.games = { enabled: true }; await saveSettings(env, chat, s);
r = await fire(cb(chat, HOST, 'g:chain'));
check('سلسلة: رسالة البداية', /سلسلة الكلمات/.test(txt(r.made)), txt(r.made));
await fire(cb(chat, HOST, 'ch:join'));
await fire(cb(chat, P2, 'ch:join'));
await fire(cb(chat, P3, 'ch:join'));
check('سلسلة: 3 لاعبين سجلوا', (arena.get(chat)?.players?.length || 0) === 3, '');
r = await fire(cb(chat, HOST, 'ch:go'));
check('سلسلة: بدأت', arena.get(chat)?.started === true, txt(r.made));
r = await fire(msg(chat, HOST, 'مدرسة'));
check('سلسلة: أول كلمة اتقبلت', arena.get(chat)?.words?.length === 1, txt(r.made));
r = await fire(msg(chat, P2, 'شمس'));
check('سلسلة: كلمة مش مكملة اترفضت', /لازم تبدأ بـ/.test(txt(r.made)), txt(r.made));
r = await fire(msg(chat, P2, 'هرم'));
check('سلسلة: كلمة مكملة اتقبلت', arena.get(chat)?.words?.length === 2, txt(r.made));
r = await fire(msg(chat, P3, 'هرم'));
check('سلسلة: التكرار اترفض', /اتقالت قبل كده/.test(txt(r.made)), txt(r.made));
const pts2 = db.prepare('SELECT user_id, points FROM members WHERE chat_id=?').all(chat);
check('سلسلة: النقط اتسجلت من الداتابيز', pts2.reduce((a, b) => a + b.points, 0) === 2, JSON.stringify(pts2));

const bad = out.filter((x) => !x.ok);
console.log(`== ${out.length} · ${out.length - bad.length} نجحت · ${bad.length} فشلت`);
for (const x of out) console.log(`${x.ok ? 'PASS' : 'FAIL'} · ${x.name}` + (x.detail ? ' :: ' + x.detail.slice(0, 90) : ''));
