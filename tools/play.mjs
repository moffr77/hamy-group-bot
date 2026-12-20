// تشغيل كل لعبة لآخرها فعليًا: نفس الـupdates اللي تيليجرام بيبعتها، والحالة من الكود نفسه.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';

const OWNER = 1; const OTHERS = [5001, 5002, 5003];
let n = 0;
const NAMES = { 1: 'محمد', 5001: 'سارة', 5002: 'أحمد', 5003: 'منة' };
const msg = (chat, uid, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: NAMES[uid] }, text } });
const cb = (chat, uid, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: NAMES[uid] }, data, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } } });

const { env, calls, db } = makeEnv();
env.__calls = calls;

const LIST = [['تحدي سريع','g:fast'],['خمّن الرقم','g:num'],['حجر ورقة مقص','g:rps'],['أسئلة ثقافية','g:quiz'],['المشنقة','g:hangman'],['كلمة السر','g:password'],['اوصف وخمن','g:describe'],['مافيا','g:mafia'],['دومينو','g:domino'],['لودو','g:ludo']];

async function fire(u) {
  const before = calls.length;
  let err = null;
  try { await handleUpdate(env, u); } catch (e) { err = e; }
  const made = calls.slice(before);
  const texts = made.filter((c) => c.body && (c.body.text || c.body.caption)).map((c) => String(c.body.text || c.body.caption).replace(/<[^>]+>/g, '').replace(/\n/g, ' ⏎ '));
  const kb = made.filter((c) => c.body && c.body.reply_markup && c.body.reply_markup.inline_keyboard).at(-1);
  return { err, texts, kb: kb ? kb.body.reply_markup.inline_keyboard.flat().filter((b) => b.callback_data) : [] };
}

const out = [];
for (const [title, data] of LIST) {
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  const before = Object.fromEntries(db.prepare('SELECT user_id, points FROM members WHERE chat_id=?').all(chat).map((r) => [r.user_id, r.points]));
  const trail = [];
  let first = await fire(cb(chat, OWNER, data));
  trail.push('بدأ ' + title);
  let err = first.err?.message || null;
  let ended = false;
  let last = first;
  let lastKb = first.kb;

  for (let i = 0; i < 140 && !err && !ended; i += 1) {
    const state = arena.get(chat);
    if (!state) { ended = true; trail.push('انتهت اللعبة (مفيش حالة)'); break; }
    const type = state.type;
    let upd = null;
    if (type === 'num') upd = msg(chat, OWNER, String(state.answer));
    else if (type === 'fast') upd = msg(chat, OWNER, state.answer);
    else if (type === 'password') upd = msg(chat, state.describer === OWNER ? OTHERS[0] : OWNER, state.answer);
    else if (type === 'describe') upd = msg(chat, OWNER, state.answer);
    else if (type === 'hangman') {
      const left = [...state.word].find((ch) => !state.shown.has(ch) && !state.wrong.has(ch));
      if (!left) { ended = true; break; }
      upd = cb(chat, OWNER, 'hm:' + left);
    } else if (type === 'rps') upd = cb(chat, OWNER, ['rps:rock', 'rps:paper', 'rps:scissors'][i % 3]);
    else if (type === 'quiz') {
      const idx = state.answer ?? state.q?.answer;
      const btn = lastKb.find((b) => b.callback_data.endsWith(':' + idx));
      upd = btn ? cb(chat, OWNER, btn.callback_data) : null;
    } else if (type === 'ludo') {
      if (!state.started) upd = state.players.length < 2 ? cb(chat, OTHERS[state.players.length] || OWNER, 'ld:join') : cb(chat, OWNER, 'ld:go');
      else upd = cb(chat, state.players[state.turn]?.id || OWNER, 'ld:roll');
    }
    else if (type === 'domino') {
      if (!state.started) {
        upd = state.players.length === 0 ? cb(chat, OTHERS[0], 'dm:join')
          : state.players.length === 1 ? cb(chat, OWNER, 'dm:join')
          : cb(chat, OWNER, 'dm:go');
      } else {
        const edges = [state.left, state.right];
        const tile = lastKb.find((b) => {
          if (!b.callback_data.startsWith('dm:p:')) return false;
          const [a, b2] = String(b.text).split('|').map(Number);
          return edges.includes(a) || edges.includes(b2);
        });
        upd = tile ? cb(chat, state.players[state.turn]?.id || OWNER, tile.callback_data) : null;
      }
    }
    else if (type === 'mafia') {
      if (state.phase === 'join') {
        upd = state.players.length < 4 ? cb(chat, OTHERS[state.players.length] || OWNER, 'mf:join') : cb(chat, OWNER, 'mf:go');
      } else {
        const btn = lastKb.find((b) => /^mf:(kill|save|check|vote):/.test(b.callback_data)) || lastKb[0];
        upd = btn ? cb(chat, OWNER, btn.callback_data) : null;
      }
    } else { trail.push('نوع مش معروف: ' + type); break; }

    if (!upd) { trail.push('مش عارف ألعب ' + type); break; }
    const r = await fire(upd);
    if (r.err) { err = r.err.message; break; }
    last = r;
    if (r.kb.length) lastKb = r.kb;
    trail.push(String(r.texts.at(-1) || '').slice(0, 46));
    if (/كسب|خسر|انتهت|خلصت|مبروك|الجولة خلصت|قفلت/.test(r.texts.join(' '))) { ended = true; }
  }

  const after = Object.fromEntries(db.prepare('SELECT user_id, points FROM members WHERE chat_id=?').all(chat).map((r) => [r.user_id, r.points]));
  const gained = Object.entries(after).filter(([u, p]) => p !== (before[u] || 0)).map(([u, p]) => NAMES[u] + ' +' + (p - (before[u] || 0)));
  out.push({ title, ended, err, gained, trail: trail.slice(0, 8), still: !!(arena.get(chat)) });
}

for (const r of out) {
  console.log(`${r.ended && !r.err ? '✔' : '✘'} ${r.title} · ${r.err ? 'خطأ: ' + r.err : r.still ? 'اللعبة لسه مفتوحة' : 'خلصت'} · نقط: ${r.gained.join(', ') || 'مفيش'}`);
  console.log('    ' + r.trail.join(' ← '));
}
