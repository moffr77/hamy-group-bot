// حالة الألعاب في D1 بدل ذاكرة الوركر: بتفضل بعد أي إعادة تشغيل، وبتتقرا في كل isolate.
import { first, run, all, forgetRow, prefetchedRow } from './store.js';
import { sendMessage } from './tg.js';
import { escapeHtml } from './text.js';

const TTL_MS = 6 * 60 * 60 * 1000; // لعبة مسيبة 6 ساعات = زومبي

// Set/Map مش بيتخزنوا في JSON — بنلفّهم ونفكّهم.
const pack = (key, value) => (value instanceof Set ? { __set: [...value] } : value instanceof Map ? { __map: [...value] } : value);
const unpack = (key, value) => {
  if (value && typeof value === 'object' && Array.isArray(value.__set)) return new Set(value.__set);
  if (value && typeof value === 'object' && Array.isArray(value.__map)) return new Map(value.__map);
  return value;
};

/** بيقرا الحالة من الداتابيز. بيرجع null لو مفيش لعبة أو انتهت صلاحيتها. */
export async function loadGame(env, chatId) {
  // 2026-12-30 · الصف بيتجاب مع دفعة الرسالة، فمفيش استعلام تاني.
  const cached = prefetchedRow(env, 'game');
  const row = cached !== undefined
    ? cached
    : await first(env, 'SELECT game, json, version, updated_at FROM game_state WHERE chat_id = ?', [chatId]);
  if (!row) return null;
  const age = Date.now() - Date.parse(row.updated_at || 0);
  if (!Number.isFinite(age) || age > TTL_MS) {
    await dropGame(env, chatId);
    return null;
  }
  try {
    return { state: JSON.parse(row.json, unpack), version: Number(row.version) || 0 };
  } catch {
    await dropGame(env, chatId);
    return null;
  }
}

/** بيكتب الحالة بشرط إن النسخة ما اتغيّرتش (compare-and-set). */
export async function saveGame(env, chatId, state, version = 0) {
  forgetRow(env, 'game');
  const json = JSON.stringify(state, pack);
  const now = new Date().toISOString();
  if (version === 0) {
    const res = await run(
      env,
      'INSERT INTO game_state (chat_id, game, json, version, updated_at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(chat_id) DO UPDATE SET game = excluded.game, json = excluded.json, version = game_state.version + 1, updated_at = excluded.updated_at',
      [chatId, state?.type || 'game', json, now],
    );
    return res !== false;
  }
  const res = await run(
    env,
    'UPDATE game_state SET game = ?, json = ?, version = version + 1, updated_at = ? WHERE chat_id = ? AND version = ?',
    [state?.type || 'game', json, now, chatId, version],
  );
  const changes = res?.meta?.changes;
  if (typeof changes === 'number') return changes > 0;
  const changed = await first(env, 'SELECT version FROM game_state WHERE chat_id = ?', [chatId]);
  return Boolean(changed) && Number(changed.version) === version + 1;
}

export async function dropGame(env, chatId) {
  forgetRow(env, 'game');
  try { await run(env, 'DELETE FROM game_state WHERE chat_id = ?', [chatId]); } catch {}
}

/** إضافة لاعب بذرّة واحدة: append في JSON جوه استعلام واحد، فضغطتين في نفس اللحظة مبيضيّعوش حد. */
export async function appendPlayer(env, chatId, player) {
  forgetRow(env, 'game'); // الصف اتغيّر: الكاش اللي اتجاب في الدفعة بقى قديم
  const row = await first(env, 'SELECT json FROM game_state WHERE chat_id = ?', [chatId]);
  if (!row) return false;
  let state;
  try { state = JSON.parse(row.json); } catch { return false; }
  if (state.players?.some((p) => p.id === player.id)) return 'already';
  await run(
    env,
    "UPDATE game_state SET json = json_insert(json, '$.players[#]', json(?)), version = version + 1, updated_at = ? WHERE chat_id = ?",
    [JSON.stringify(player), new Date().toISOString(), chatId],
  );
  return true;
}

/** بينضّف الألعاب الزومبي — بينادى من الكرون. */
export async function expireGames(env) {
  const cutoff = new Date(Date.now() - TTL_MS).toISOString();
  try { await run(env, 'DELETE FROM game_state WHERE updated_at < ?', [cutoff]); } catch {}
}

/** بينضّف سجل الألعاب القديم — 30 يوم كفاية للمراجعة. */
export async function expireGameLog(env, days = 30) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  try { await run(env, 'DELETE FROM game_log WHERE at < ?', [cutoff]); } catch {}
}

export async function openGames(env) {
  try { return await all(env, 'SELECT chat_id, game, json, version FROM game_state', []); } catch { return []; }
}

/** بيدور على اللعبة اللي فيها اللاعب ده (أوامر الخاص بتيجي من غير آيدي الجروب). */
export async function findGameWithPlayer(env, userId) {
  for (const row of await openGames(env)) {
    let state;
    try { state = JSON.parse(row.json, unpack); } catch { continue; }
    if (state?.players?.some((p) => p.id === userId)) return { chatId: row.chat_id, state, version: Number(row.version) || 0 };
  }
  return null;
}

/**
 * الأسئلة اللي وقتها خلص: بيقفلها ويكتب الإجابة الصح.
 * 2026-12-27 · التايمر لكل لعبة من settings.game_timers، والافتراضي ٣٠ ثانية للسؤال.
 */
export async function gameTimeout(env, now = Date.now()) {
  const rows = await all(env, 'SELECT chat_id, game, json FROM game_state', []).catch(() => []);
  let closed = 0;
  for (const row of rows) {
    let state = null;
    try { state = JSON.parse(row.json); } catch { continue; }
    const deadline = Number(state?.deadline || 0);
    if (!deadline || now < deadline) continue;
    // ٢٠٢٦-١٢-٢٩ · المربعات: دور اللاعب خلص وقته — البوت بيلعب مكانه (٢٥ ثانية).
    if (state.type === 'million' && Number(state.deadline || 0) && now >= Number(state.deadline)) {
      const played = await import('./million.js').then((m) => m.millionTimeout(env, row.chat_id, state)).catch(() => false);
      if (played) closed += 1;
      continue;
    }
    if (state.type === 'dots') {
      const played = await import('./dots.js').then((m) => m.dotsTimeout(env, row.chat_id, state)).catch(() => false);
      if (played) closed += 1;
      continue;
    }
    if (state.type === 'quiz' && state.q) {
      const right = Number(state.q.answer);
      const answer = Array.isArray(state.q.options) ? state.q.options[right] : '';
      await sendMessage(env, row.chat_id, `⏱ الوقت خلص — الإجابة الصح: <b>${escapeHtml(String(answer || ''))}</b>`).catch(() => {});
    } else if (state.type === 'tf') {
      const answer = state.q ? (state.q.ok ? 'صح' : 'غلط') : '';
      if (answer) await sendMessage(env, row.chat_id, `⏱ الوقت خلص — الجملة كانت <b>${answer}</b>`).catch(() => {});
    } else {
      continue;
    }
    await run(env, 'DELETE FROM game_state WHERE chat_id = ?', [row.chat_id]).catch(() => {});
    closed += 1;
  }
  return closed;
}
