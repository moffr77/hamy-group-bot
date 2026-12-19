import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';

const OWNER = 1; let n = 0;
const msg = (chat, uid, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'محمد' }, text } });
const cb = (chat, uid, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: 'محمد' }, data, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } } });

const { env, calls, db } = makeEnv();
env.__calls = calls;
const games = ['g:fast','g:num','g:rps','g:quiz','g:hangman','g:password','g:describe','g:mafia','g:domino','g:ludo'];
for (const g of games) {
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const s = await getSettings(env, chat); s.games = { enabled: true }; await saveSettings(env, chat, s);
  await handleUpdate(env, cb(chat, OWNER, g));
  const st = arena.get(chat);
  const last = [...calls].reverse().find((c) => c.body && c.body.text);
  console.log(g, '→', st ? JSON.stringify(st, (k, v) => (v instanceof Set ? [...v] : v)).slice(0, 200) : 'NO STATE · last=' + String(last?.body?.text).slice(0, 90).replace(/\n/g, ' | '));
}
