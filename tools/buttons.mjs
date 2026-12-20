// فحص كل زرار في البوت: بنجمع كل callback_data من كل الكروت والقوايم،
// وبنضغط كل واحد على هاندلر الكولباك ونشوف هل بيرد بأي حاجة ولا لأ.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { CARD } from '../src/cards.js';
import { surahKeyboard } from '../src/quran.js';
import { shopCard } from '../src/extra.js';

const OWNER = 1;
let n = 0;

function collect() {
  const out = new Map(); // data -> وصف
  const add = (data, where) => {
    if (!data) return;
    if (!out.has(data)) out.set(data, where);
  };
  for (const [name, make] of Object.entries(CARD)) {
    if (typeof make !== 'function') continue;
    let card;
    try {
      card = make();
    } catch {
      continue;
    }
    for (const row of card?.buttons || []) for (const b of row) add(b.callback_data, `CARD.${name}`);
  }
  for (const page of [0, 1, 11]) {
    for (const row of surahKeyboard(page).inline_keyboard) for (const b of row) add(b.callback_data, `surahKeyboard(${page})`);
  }
  const shop = shopCard(1000);
  for (const row of shop.buttons || []) for (const b of row) add(b.callback_data, 'shopCard');
  return out;
}

const buttons = collect();
const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', OWNER);
const st = await getSettings(env, chat);
st.games = { enabled: true };
st.whisper = { enabled: true };
await saveSettings(env, chat, st);

const results = [];
for (const [data, where] of buttons) {
  const before = calls.length;
  let error = null;
  try {
    await handleUpdate(env, {
      update_id: ++n,
      callback_query: {
        id: 'cb' + n,
        from: { id: OWNER, first_name: 'محمد', username: 'mho' },
        data,
        message: { message_id: 500 + n, chat: { id: chat, type: 'supergroup', title: 'احا' } },
      },
    });
  } catch (e) {
    error = String(e).slice(0, 120);
  }
  const made = calls.slice(before).filter((c) => c.method !== 'getChatMember');
  results.push({ data, where, responded: made.length > 0, methods: made.map((c) => c.method).join(','), error });
}

const bad = results.filter((r) => !r.responded || r.error);
console.log(`== ${results.length} زرار · ${results.length - bad.length} بيرد · ${bad.length} مش بيرد`);
for (const b of bad) console.log(`✘ ${b.data} (${b.where}) — ${b.error || 'مفيش أي رد'} [${b.methods}]`);
for (const r of results.filter((x) => x.responded).slice(0, 60)) console.log(`✔ ${r.data} → ${r.methods}`);
process.exit(bad.length ? 1 : 0);
