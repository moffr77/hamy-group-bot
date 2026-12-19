import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { CARD } from '../src/cards.js';

const OWNER = 1;
let n = 0;
const out = [];
function gmsg(chat, text, extra = {}) {
  return { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' }, from: { id: OWNER, first_name: 'محمد', username: 'moffr' }, text, ...extra } };
}
function gcb(chat, data) {
  return { update_id: ++n, callback_query: { id: 'cb' + n, from: { id: OWNER, first_name: 'محمد', username: 'moffr' }, data, message: { message_id: 99, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' } } } };
}
async function run(name, env, update) {
  const before = env.__calls.length;
  let err = null;
  try { await handleUpdate(env, update); } catch (e) { err = e; }
  const made = env.__calls.slice(before);
  const texts = made.filter((c) => c.body?.text).map((c) => c.method + ': ' + String(c.body.text).replace(/\n/g, ' ⏎ ').slice(0, 90));
  out.push({ name, ok: !err && made.length > 0, err: err?.message, texts: texts.slice(0, 2) });
  return made;
}

const { env, calls } = makeEnv();
env.__calls = calls;
const chat = uniqueChat();
await registerGroup(env, chat, 'جروب المذاكرة', OWNER);

const gamesCard = CARD.games();
const gameBtns = gamesCard.buttons.flat().filter((b) => b.callback_data && b.callback_data !== 'm:main');
for (const b of gameBtns) {
  await run('لعبة: ' + b.text + ' [' + b.callback_data + ']', env, gcb(chat, b.callback_data));
  await run('  ↳ إجابة بعد ' + b.text, env, gmsg(chat, '42'));
}

const s = await getSettings(env, chat);
s.locks = { ...s.locks, links: true };
await saveSettings(env, chat, s);
const prot = await run('حماية: رسالة فيها لينك والقفل شغال', env, gmsg(chat, 'شوفوا اللينك ده https://example.com'));
out.push({ name: '  ↳ اتمسحت الرسالة؟', ok: prot.some((c) => c.method === 'deleteMessage'), texts: prot.map((c) => c.method) });

await run('نقط: رسالة عادية', env, gmsg(chat, 'كلام عادي'));
const row = await env.DB.prepare('SELECT points, last_seen FROM members WHERE chat_id = ? AND user_id = ?').bind(chat, OWNER).first();
out.push({ name: '  ↳ النقط اتسجلت', ok: !!row, texts: [JSON.stringify(row)] });

await run('قرآن: /quran في الجروب', env, gmsg(chat, '/quran'));
await run('قرآن: قائمة السور q:surahs', env, gcb(chat, 'q:surahs'));
await run('قرآن: سورة البقرة q:s:2:1', env, gcb(chat, 'q:s:2:1'));

const fails = out.filter((r) => !r.ok);
console.log('== ' + out.length + ' خطوة · ' + (out.length - fails.length) + ' نجحت · ' + fails.length + ' فشلت');
for (const r of out) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.err ? ' :: ' + r.err : '') + (r.texts.length ? '\n     ' + r.texts.join(' | ') : ''));
