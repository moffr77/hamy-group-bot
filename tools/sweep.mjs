import { makeEnv, uniqueChat, sent, textOf } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings } from '../src/store.js';
import { CARD, GROUP_WELCOME, groupsCard } from '../src/cards.js';

const OWNER = 1;
let n = 0;
const results = [];

function priv(text) {
  return { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: 500, type: 'private' }, from: { id: OWNER, first_name: 'محمد', username: 'moffr' }, text } };
}
function gmsg(chat, text, extra = {}) {
  return { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' }, from: { id: OWNER, first_name: 'محمد', username: 'moffr' }, text, ...extra } };
}
function gcb(chat, data) {
  return { update_id: ++n, callback_query: { id: 'cb' + n, from: { id: OWNER, first_name: 'محمد', username: 'moffr' }, data, message: { message_id: 99, chat: { id: chat, type: 'supergroup', title: 'جروب المذاكرة' } } } };
}

async function step(name, env, update, expect = 'send') {
  const before = env.__calls.length;
  let err = null;
  try { await handleUpdate(env, update); } catch (e) { err = e; }
  const made = env.__calls.slice(before);
  const replied = made.some((c) => ['sendMessage', 'sendPhoto', 'editMessageText', 'answerCallbackQuery', 'deleteMessage'].includes(c.method));
  const ok = !err && (expect === 'none' || replied);
  results.push({ name, ok, err: err && (err.message + ' | ' + String(err.stack || '').split('\n')[1]), made: made.map((c) => c.method + (c.body?.text ? ':' + String(c.body.text).slice(0, 40) : '')).slice(0, 3) });
  return made;
}

const { env, calls } = makeEnv();
env.__calls = calls;
const chat = uniqueChat();
await registerGroup(env, chat, 'جروب المذاكرة', OWNER);

await step('private /start', env, priv('/start'));

const kinds = Object.keys(CARD);
const seen = new Set();
for (const kind of kinds) {
  let card;
  try { card = CARD[kind](); } catch (e) { results.push({ name: 'card ' + kind, ok: false, err: 'CARD threw: ' + e.message }); continue; }
  for (const row of card.buttons) for (const b of row) {
    if (!b.callback_data || seen.has(b.callback_data)) continue;
    seen.add(b.callback_data);
    await step('card ' + kind + ' → ' + (b.text || b.callback_data) + ' [' + b.callback_data + ']', env, gcb(chat, b.callback_data));
  }
}

for (const [label, card] of [['welcome', GROUP_WELCOME('جروب المذاكرة')], ['groups', groupsCard([{ chat_id: chat, title: 'احا' }])]]) {
  for (const row of card.buttons) for (const b of row) {
    if (!b.callback_data || seen.has(b.callback_data)) continue;
    seen.add(b.callback_data);
    await step(label + ' → ' + (b.text || b.callback_data) + ' [' + b.callback_data + ']', env, gcb(chat, b.callback_data));
  }
}

await step('group plain message', env, gmsg(chat, 'السلام عليكم'));
await step('group /top', env, gmsg(chat, '/top'));
await step('group /quran', env, gmsg(chat, '/quran'));

const fails = results.filter((r) => !r.ok);
console.log('== ' + results.length + ' خطوة · ' + (results.length - fails.length) + ' نجحت · ' + fails.length + ' فشلت');
for (const r of fails) console.log('FAIL · ' + r.name + '\n   ' + (r.err || 'مفيش رد') + '\n   ' + JSON.stringify(r.made));
