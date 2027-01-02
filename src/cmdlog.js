// 2027-01-02 · تشخيص «البوت بيرد على محمد بس»: بنسجّل كل رسالة في الجروب شكلها أمر
// (أمر مسجّل أو فعل إشرافي) — مين بعتها، أول كلمات منها، وهل اتنفّذت ولا لأ.
// سطر واحد في مفتاح state لكل جروب، آخر ٦٠ رسالة، ومفيش أي تغيير في السلوك.
import { run } from './store.js';
import { commandAtStart } from './commands-registry.js';

const CAP = 60;
const key = (chatId) => `cmdlog:${chatId}`;

/** فعل إشرافي بالعامية أو بالفصحى — الشكل اللي الناس بتكتبه وهي متوقعة حاجة تحصل. */
const ADMIN_VERB = /^\s*(?:يا\s+\S+\s+)?(?:اطرد|طرد|اشيل|شيل|امسح|مسح|اكتم|كتم|احظر|حظر|انذر|انذار|ثبت|تثبيت|ارفع|رفع|نزل|تنزيل|تاج|منشن)(?=\s|$)/;

/** الرسالة دي شكلها أمر؟ (بنستخدمها عشان منسجّلش كل كلام الجروب) */
export function looksLikeCommand(text) {
  const said = String(text || '').trim();
  if (!said || said.length > 120) return false;
  if (ADMIN_VERB.test(said)) return true;
  const tokens = said.replace(/^[/@]+/, '').split(/\s+/).filter(Boolean).slice(0, 3);
  return Boolean(commandAtStart(tokens));
}

export async function logCmd(env, chatId, entry) {
  if (!chatId || !entry) return false;
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  const sql = `INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = CASE
      WHEN json_array_length(state.value) >= ${CAP}
      THEN json_insert(json_remove(state.value, '$[0]'), '$[#]', json(?))
      ELSE json_insert(state.value, '$[#]', json(?))
    END, updated_at = excluded.updated_at`;
  return run(env, sql, [key(chatId), JSON.stringify([JSON.parse(line)]), new Date().toISOString(), line, line]).catch(() => false);
}

export async function readCmdLog(env, chatId, limit = 40) {
  const row = await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind(key(chatId)).first().catch(() => null);
  if (!row?.value) return [];
  try {
    const arr = JSON.parse(row.value);
    return Array.isArray(arr) ? arr.slice(-limit) : [];
  } catch {
    return [];
  }
}
