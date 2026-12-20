// لعبة الأعلام والعواصم: 199 دولة، من غير تكرار، وإجابات صح وغلط.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
import * as A from '../src/arena.js';
import { COUNTRIES, flagEmoji } from '../src/world-data.js';

let n = 0;
const U = 1, P2 = 5001;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text: t } });
const out = [];
const check = (name, ok, extra = '') => out.push({ name, ok, extra });

const { env, calls, db } = makeEnv({ owner: U });
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', U);
const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
const points = (u) => db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, u)?.points || 0;
const lastText = () => calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === chat).map((c) => c.body.text || '').at(-1) || '';

check('عدد الدول 199', COUNTRIES.length === 199, String(COUNTRIES.length));
check('إيموجي العلم صح لمصر', flagEmoji('EG') === '🇪🇬', flagEmoji('EG'));

// أعلام: إجابة صح
await handleUpdate(env, msg(chat, U, 'أعلام'));
let s = arena.get(chat);
check('أعلام: بدأت بعلم وإيموجي في الرسالة', s?.type === 'flag' && /🇦-🇿/.test(lastText()) || /[\u{1F1E6}-\u{1F1FF}]/u.test(lastText()), lastText().slice(0, 40));
const flagName = s.name;
await handleUpdate(env, msg(chat, P2, flagName));
check('أعلام: الإجابة الصح بتاخد 5 نقط', points(P2) === 5 && arena.get(chat) === undefined, 'نقط ' + points(P2));

// أعلام: اسم بديل (أمريكا) — بنحط الحالة مباشرة عشان نتأكد من منطق الأسماء البديلة
arena.clear();
await handleUpdate(env, msg(chat, U, 'أعلام'));
await A.withChat(env, chat, async () => {
  const g = arena.get(chat);
  g.name = 'أمريكا'; g.answer = 'امريكا'; g.code = 'US'; g.capital = 'واشنطن';
});
const pAlias = points(P2);
await handleUpdate(env, msg(chat, P2, 'الولايات المتحدة'));
check('أعلام: الاسم البديل مقبول (الولايات المتحدة = أمريكا)', points(P2) === pAlias + 5 && arena.get(chat) === undefined, 'نقط ' + points(P2));

// عواصم: إجابة صح
arena.clear();
await handleUpdate(env, msg(chat, U, 'عواصم'));
s = arena.get(chat);
const cap = s.capital;
const p0 = points(P2);
await handleUpdate(env, msg(chat, P2, cap));
check('عواصم: الإجابة الصح بتاخد 5 نقط', points(P2) === p0 + 5 && arena.get(chat) === undefined, 'عاصمة ' + cap);

// عواصم: 3 محاولات غلط
arena.clear();
await handleUpdate(env, msg(chat, U, 'عواصم'));
for (const w of ['غلط واحد', 'غلط اتنين', 'غلط تلاتة']) await handleUpdate(env, msg(chat, P2, w));
check('عواصم: بعد 3 محاولات بيكشف العاصمة', arena.get(chat) === undefined && /خلصت المحاولات/.test(lastText()), lastText().slice(0, 50));

// من غير تكرار: 30 لعبة عواصم ورا بعض
arena.clear();
const seen = new Set();
for (let i = 0; i < 30; i += 1) {
  await handleUpdate(env, msg(chat, U, 'عواصم'));
  const g = arena.get(chat);
  if (!g) break;
  seen.add(g.name);
  await handleUpdate(env, msg(chat, P2, g.capital));
}
check('عواصم: 30 لعبة ورا بعض من غير أي تكرار', seen.size === 30, 'مختلفة: ' + seen.size);

let pass = 0;
for (const x of out) { if (x.ok) pass += 1; console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.extra ? ' — ' + String(x.extra).slice(0, 60) : ''}`); }
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
