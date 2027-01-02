// Settings live in KV (written rarely, read on every message, cached per isolate).
// Counters and per-member state live in D1.

// كاش الإعدادات: 5 ثواني بدل 60. الأدمن اللي بيقفل الروابط لازم يشوف القفل شغال
// على طول تقريبًا؛ 60 ثانية كانت بتخلي لينك يعدّي بعد ما يقفل. الثمن قراية واحدة
// لكل جروب كل 5 ثواني بدل كل دقيقة، وده لسه رخيص جدًا على D1.
const CACHE_TTL_MS = 5_000;
const cache = new Map(); // chatId -> { value, expires }
const flush = { day: null, count: 0 };

export function defaultSettings() {
  return {
    locks: {
      links: false,
      forwards: false,
      mentions: false,
      media: false,
      stickers: false,
      gifs: false,
      words: false,
      flood: false,
      edited: false,
    },
    penalty: 'delete', // delete | warn | mute | kick | ban
    // 2026-12-27 · كتم مش طرد: قرار محمد — الطرد في جروب طلبة قاسي واللي بيخرج مش بيرجع.
    warn_limit: 3,
    warn_action: 'mute',
    // 2026-12-27 · ٨ رسائل في ١٠ ثواني: اقتراحي، مرفوع من ٥ لأن جروب الطلبة بيكتب
    // بسرعة في وسط الكويز. بيتمسح لو طلع بيضر، وكل قيمة من اللوحة.
    flood: { max: 8, window: 10, action: 'mute', mute_minutes: 5 },
    welcome: { enabled: true, text: 'أهلًا {NAME} في {GROUP} 🌿' },
    gate: { enabled: false },
    whisper: { enabled: true }, // كل المميزات مفتوحة افتراضي — الأدمن يقدر يقفلها
    games: { enabled: true },
    // 2026-12-27 · تايمر لكل لعبة على حدة: السؤال ٣٠ ثانية، صح/غلط ٢٠،
    // وتحدي السرعة ١٥ (لعبة سرعة أصلًا). اقتراحي، وكل رقم بيتظبط من الجروب.
    game_timers: { quiz: 30, tf: 20, fast: 15 },
    // 2026-12-27 · ١٠ جولات في الجلسة: اقتراحي — ١٠ أسئلة طويلة كفاية تبقى لعبة،
    // وقصيرة كفاية الناس تخلصها وتشوف نتيجتها. من اللوحة: «عدد الجولات 10».
    game_rounds: 10,
    // 2026-12-27 · XP من الرسايل: ١ لكل رسالة، سقف ١٠ في اليوم، وكولداون ٦٠ ثانية.
    // السبب (قرار main): لو الشات بيدي قد الكويز، محدش هيلعب كويز — فالشات ترickle بس.
    xp: { per_message: 1, daily_cap: 10, cooldown_sec: 60 },
    points: { enabled: true },
    tags: { min_role: 'creator' },
    quran: { enabled: true },
    zakhrafa: { enabled: true },
    ai: { enabled: false },
    // مميزات ويندا (حماية متقدمة + ردود وتفاعل) — مفتاح واحد منفصل عشان م يلمسش القديم.
    extras: defaultExtras(),
  };
}

/** الافتراضيات بتاعة المميزات الجديدة. مصدر واحد بس — winda.js بيقرا منها. */
export function defaultExtras() {
  return {
    edit_guard: { enabled: true, owner_notice: true },
    reasons: { enabled: false },
    channel_lock: { ban: false, mute: false },
    porn: { enabled: false, limit: 3, mute_minutes: 60 },
    replies: { member_replies: true, with_photo: true },
    interaction: { mention: true },
  };
}

export function mergeSettings(base, patch) {
  if (!patch || typeof patch !== 'object') return base;
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object') {
      out[key] = { ...base[key], ...value };
    } else {
      out[key] = value;
    }
  }
  return out;
}

export async function getSettings(env, chatId, now = Date.now()) {
  const key = String(chatId);
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value;

  let stored = null;
  try {
    // 2026-12-30 · لو الصف اتجاب في دفعة الرسالة، منعملش استعلام تاني.
    const cached = prefetchedRow(env, 'settings');
    const row = cached !== undefined ? cached : await first(env, 'SELECT json FROM settings WHERE chat_id = ?', [chatId]);
    stored = row?.json ? JSON.parse(row.json) : null;
  } catch {
    stored = null; // storage failing must never break a group
  }
  const value = mergeSettings(defaultSettings(), stored);
  cache.set(key, { value, expires: now + CACHE_TTL_MS });
  return value;
}

export async function saveSettings(env, chatId, settings) {
  cache.set(String(chatId), { value: settings, expires: Date.now() + CACHE_TTL_MS });
  forgetRow(env, 'settings'); // الكتابة بعد الدفعة: الكاش القديم مايتقراش
  return run(
    env,
    `INSERT INTO settings (chat_id, json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
    [chatId, JSON.stringify(settings), new Date().toISOString()],
  );
}

export function forgetSettings(chatId) {
  cache.delete(String(chatId));
}

// ---------- D1 ----------

// صحة قاعدة البيانات: كل مساعد تحت بيمسك الخطأ ويرجّع قيمة فاضية عشان أي عطل ما يوقفش جروب.
// المشكلة إن «مفيش بيانات» و«الداتابيز واقعة» كانوا شكل واحد. دلوقتي كل خطأ بيتسجل،
// وبيتحسب في /health، وقيمة الرجوع زي ما هي بالحرف — مفيش كولر بيتأثر.
export const dbHealth = { ops: 0, errors: 0, lastError: null, lastErrorAt: null, lastOp: null, reportedAt: 0 };
let reporting = false;

/** حالة الداتابيز من غير أي استعلام — للفحص في /health. */
export function dbStatus() {
  return {
    ok: dbHealth.errors === 0,
    ops: dbHealth.ops,
    errors: dbHealth.errors,
    last_error: dbHealth.lastError,
    last_error_at: dbHealth.lastErrorAt,
    last_op: dbHealth.lastOp,
  };
}

function noteError(env, op, sql, error) {
  dbHealth.errors += 1;
  dbHealth.lastError = String(error?.message || error || 'unknown').slice(0, 300);
  dbHealth.lastErrorAt = new Date().toISOString();
  dbHealth.lastOp = `${op}: ${String(sql).replace(/\s+/g, ' ').trim().slice(0, 140)}`;
  console.error(`[db] ${dbHealth.lastOp} — ${dbHealth.lastError}`);
  void reportError(env);
}

/** بيسيب آخر خطأ في D1 نفسها عشان يبان من أي isolate، بحد أقصى مرة كل دقيقة. */
async function reportError(env) {
  const now = Date.now();
  if (reporting || now - dbHealth.reportedAt < 60_000) return;
  dbHealth.reportedAt = now;
  reporting = true;
  try {
    const value = JSON.stringify({ op: dbHealth.lastOp, error: dbHealth.lastError, at: dbHealth.lastErrorAt });
    await env.DB.prepare(
      "INSERT INTO config (key, value) VALUES ('db_last_error', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).bind(value).run();
  } catch {
    // الداتابيز نفسها هي اللي واقعة: اللوج بس هو المتاح
  } finally {
    reporting = false;
  }
}

// 2026-12-29 · عدّاد استعلامات لكل رسالة (طلب محمد): آخر رسالة + متوسط آخر ٢٠.
export const dbPerMessage = { last: 0, avg: 0, samples: [], max: 0 };
export function dbCountReset() {
  dbPerMessage.last = dbHealth.ops;
}
export function dbCountFinish() {
  const n = dbHealth.ops - dbPerMessage.last;
  dbPerMessage.samples.push(n);
  if (dbPerMessage.samples.length > 20) dbPerMessage.samples.shift();
  dbPerMessage.avg = Math.round((dbPerMessage.samples.reduce((a, b) => a + b, 0) / dbPerMessage.samples.length) * 10) / 10;
  dbPerMessage.max = Math.max(dbPerMessage.max, n);
  return n;
}

// 2026-12-30 · تشخيص السرعة: كل نداء D1 بيتحسب (عدد + زمن) لما /diag بيشغّل رسالة.
// بره التشخيص env.__t0 مش موجود، فالتكلفة صفر.
function dbTrace(env, ms, sql) {
  if (!env || !env.__t0) return;
  env.__dbN = (env.__dbN || 0) + 1;
  env.__dbMs = (env.__dbMs || 0) + ms;
  if (sql) {
    env.__dbSql = env.__dbSql || [];
    if (env.__dbSql.length < 40) env.__dbSql.push(`${ms}ms ${String(sql).replace(/\s+/g, ' ').slice(0, 90)}`);
  }
}

// 2027-01-01 · عدّاد قراءات D1 لليوم. الحد المجاني ٥ مليون صف/يوم، ووصلناه مرة
// ووقّف البوت كله. العدّاد بيجمع meta.rows_read من كل استعلام وبيتخزن في state
// كتابة واحدة كل دقيقة بالكتير — و/health بيقراه عشان الحد يبان قبل الوصول له.
const ROWS_LIMIT = 5_000_000;
let rowsDelta = 0;
let rowsFlushedAt = 0;

function meterRows(env, res) {
  const n = Number(res?.meta?.rows_read);
  if (!Number.isFinite(n) || n <= 0) return;
  rowsDelta += n;
  if (!env || Date.now() - rowsFlushedAt < 60_000) return;
  rowsFlushedAt = Date.now();
  const delta = rowsDelta;
  rowsDelta = 0;
  const key = `dbrows:${new Date().toISOString().slice(0, 10)}`;
  env.DB.prepare("INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + ?, updated_at = excluded.updated_at")
    .bind(key, String(delta), new Date().toISOString(), delta)
    .run()
    .catch(() => null);
}

/** قراءات النهاردة (المخزّنة + اللي لسه مااتكتبش من الأيزوليت ده). */
export async function rowsToday(env) {
  const key = `dbrows:${new Date().toISOString().slice(0, 10)}`;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  const stored = Number(row?.value) || 0;
  return { stored, live: stored + rowsDelta, limit: ROWS_LIMIT };
}

// 2027-01-02 · العدّاد كان بيعدّ الاستعلامات اللي عدّت من first/all/run بس، وفيه
// استعلامات بتتنادى على env.DB مباشرة (botlog في كل رسالة، kings، purge، diag).
// قارنت مع أرقام Cloudflare: العدّاد قال ٢٧ ألف والساعة الحقيقية ٦٠ ألف — يعني
// التحذير بدري كان هيفوت وقته. الحل: نغلّف env.DB نفسه مرة واحدة في أول الطلب،
// فكل استعلام بيتحسب مهما كان مكانه، من غير ما نلمس ٩٠ مكان.
const WRAPPED = Symbol('dbMetered');

export function meterDb(env) {
  if (!env || !env.DB || env.DB[WRAPPED]) return env;
  const db = env.DB;
  const wrapStmt = (stmt) =>
    new Proxy(stmt, {
      get(target, prop) {
        const value = target[prop];
        if (typeof value !== 'function') return value;
        if (prop === 'bind') {
          return (...args) => wrapStmt(value.apply(target, args));
        }
        if (prop === 'all' || prop === 'first' || prop === 'run' || prop === 'raw') {
          return async (...args) => {
            const res = await value.apply(target, args);
            try {
              meterRows(env, res);
            } catch {
              /* العدّاد ما يوقفش استعلام */
            }
            return res;
          };
        }
        return value.bind(target);
      },
    });
  const wrapped = new Proxy(db, {
    get(target, prop) {
      if (prop === WRAPPED) return true;
      const value = target[prop];
      if (prop === 'prepare') return (sql) => wrapStmt(target.prepare(sql));
      if (prop === 'batch') {
        return async (stmts) => {
          const res = await value.apply(target, [stmts]);
          try {
            for (const r of res || []) meterRows(env, r);
          } catch {
            /* same */
          }
          return res;
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  env.DB = wrapped;
  return env;
}

export async function first(env, sql, args = []) {
  const t = Date.now();
  try {
    // 2027-01-01 · .all() بدل .first() عشان meta.rows_read (العدّاد) — نفس الرحلة.
    const res = await env.DB.prepare(sql).bind(...args).all();
    dbHealth.ops += 1;
    dbTrace(env, Date.now() - t, sql);
    return res?.results?.[0] ?? null;
  } catch (e) {
    noteError(env, 'first', sql, e);
    return null;
  }
}

export async function all(env, sql, args = []) {
  const t = Date.now();
  try {
    const res = await env.DB.prepare(sql).bind(...args).all();
    dbHealth.ops += 1;
    dbTrace(env, Date.now() - t, sql);
    return res?.results || [];
  } catch (e) {
    noteError(env, 'all', sql, e);
    return [];
  }
}

// جداول الألعاب بتتقرا في دفعة الرسالة، فأي كتابة عليها لازم تلغي الصف المجهّز.
const GAME_TABLES = [
  ['celeb_games', 'celeb'],
  ['riddle_games', 'riddle'],
  ['deen_games', 'deen'],
  ['card_drops', 'drop'],
];

function forgetGameRows(env, sql) {
  if (!env || !env.__prefetched) return;
  const text = String(sql);
  for (const [table, name] of GAME_TABLES) {
    if (text.includes(table)) {
      forgetRow(env, name);
      return;
    }
  }
}

export async function run(env, sql, args = []) {
  forgetGameRows(env, sql);
  const t = Date.now();
  try {
    const res = await env.DB.prepare(sql).bind(...args).run();
    dbHealth.ops += 1;
    dbTrace(env, Date.now() - t, sql);
    // بنرجّع عدد الصفوف اللي اتغيّرت لما يكون معروف — عليه بيتحدد لو الكتابة المشروطة نجحت.
    if (res && res.meta && typeof res.meta.changes === 'number') return { ok: true, meta: res.meta };
    return true;
  } catch (e) {
    noteError(env, 'run', sql, e);
    return false;
  }
}

// ---------- حالة قصيرة العمر ----------
// cooldowns و«اتبعتت مرة» كانوا في ذاكرة الأيزوليت، فبعد أي إعادة تشغيل كان ممكن
// تتكرر رسالة أو تتحسب النقط مرتين. دلوقتي بيتحفظوا في state، بقراية واحدة وكتابة واحدة
// على المسار اللي بيستدعيهم بس — مش على كل رسالة.

/** هل المفتاح ده اتسجل خلال آخر ttlMs؟ */
export async function seenRecently(env, key, ttlMs) {
  const row = await first(env, 'SELECT updated_at FROM state WHERE key = ?', [key]);
  if (!row) return false;
  const age = Date.now() - Date.parse(row.updated_at || 0);
  return Number.isFinite(age) && age < ttlMs;
}

/** بيسجل المفتاح دلوقتي. */
export async function markSeen(env, key) {
  return run(
    env,
    `INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, '1', new Date().toISOString()],
  );
}

/** بينضّف مفاتيح الحالة القصيرة العمر من الكرون. مفاتيح اللوحة (panel:) مش بتتمسح. */
export async function cleanupState(env, days = 2) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  await run(
    env,
    "DELETE FROM state WHERE updated_at < ? AND ((key >= 'react:' AND key < 'react;') OR (key >= 'once:' AND key < 'once;') OR (key >= 'gate:' AND key < 'gate;'))",
    [cutoff],
  ).catch(() => {});
  // أصوات «كت» كانت بتتراكم للأبد: سطر لكل سؤال اتلعب في كل جروب. سبعة أيام كفاية،
  // وبعدها لو حد صوّت على سؤال قديم بيتفتح له سطر جديد عادي.
  const katCutoff = new Date(Date.now() - Math.max(days, 7) * 24 * 60 * 60 * 1000).toISOString();
  return run(
    env,
    "DELETE FROM state WHERE updated_at < ? AND ((key >= 'katv:' AND key < 'katv;') OR (key >= 'katm:' AND key < 'katm;'))",
    [katCutoff],
  );
}

export async function groupCount(env) {
  const row = await first(env, 'SELECT COUNT(*) AS n FROM groups WHERE active = 1');
  return row?.n || 0;
}

/** Register a group, or refuse when the cap is reached. */
export async function registerGroup(env, chatId, title, addedBy) {
  const existing = await first(env, 'SELECT chat_id, active FROM groups WHERE chat_id = ?', [chatId]);
  if (existing) {
    if (!existing.active) await run(env, 'UPDATE groups SET active = 1 WHERE chat_id = ?', [chatId]);
    await run(env, 'UPDATE groups SET title = ? WHERE chat_id = ?', [title || '', chatId]);
    return { ok: true, existing: true };
  }
  const cap = Number(env.MAX_GROUPS || 75);
  const count = await groupCount(env);
  if (count >= cap) return { ok: false, reason: 'cap', cap, count };
  await run(
    env,
    'INSERT INTO groups (chat_id, title, added_by, active, created_at) VALUES (?, ?, ?, 1, ?)',
    [chatId, title || '', addedBy || 0, new Date().toISOString()],
  );
  return { ok: true, existing: false };
}

export async function deactivateGroup(env, chatId) {
  await run(env, 'UPDATE groups SET active = 0 WHERE chat_id = ?', [chatId]);
}

export async function touchMember(env, chatId, user) {
  if (!user || user.is_bot) return;
  await run(
    env,
    `INSERT INTO members (chat_id, user_id, first_name, username, last_seen, first_seen)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET
       first_name = excluded.first_name,
       username = excluded.username,
       last_seen = excluded.last_seen,
       first_seen = COALESCE(members.first_seen, excluded.first_seen)`,
    [chatId, user.id, user.first_name || '', user.username || '', new Date().toISOString(), new Date().toISOString()],
  );
}

export const MAX_POINTS = 2000000; // سقف النقط لكل عضو

export async function addPoints(env, chatId, userId, amount, firstName = null) {
  const now = new Date().toISOString();
  const logStmt = Number(amount)
    ? env.DB.prepare('INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)').bind(chatId, userId, firstName, Number(amount), now)
    : null;
  const memberStmt = env.DB.prepare(
    `INSERT INTO members (chat_id, user_id, points, last_seen) VALUES (?, ?, MIN(?, ?), ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET points = MIN(points + excluded.points, ?)`,
  ).bind(chatId, userId, Number(amount) || 0, MAX_POINTS, now, MAX_POINTS);
  // كتابتين في رحلة واحدة لما D1 يدعم batch، وإلا واحدة ورا التانية زي الأول.
  if (typeof env.DB.batch === 'function') {
    await env.DB.batch(logStmt ? [logStmt, memberStmt] : [memberStmt]);
    return;
  }
  if (logStmt) await logStmt.run();
  await memberStmt.run();
}

/** بيزوّد ستريك اللاعب ويرجّع الجديد (إجابات صح على التوالي). */
export async function bumpStreak(env, chatId, userId) {
  const now = new Date().toISOString();
  await run(
    env,
    `INSERT INTO members (chat_id, user_id, streak, last_seen) VALUES (?, ?, 1, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET streak = streak + 1, last_seen = excluded.last_seen`,
    [chatId, userId, now],
  );
  const row = await first(env, 'SELECT streak FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return Number(row?.streak) || 0;
}

/** غلط في سؤال = الستريك بيرجع صفر. */
export async function resetStreak(env, chatId, userId) {
  await run(env, 'UPDATE members SET streak = 0 WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
}

/**
 * استثناء في معالجة تحديث: قبل كده كان بيتبلع في `.catch(() => {})` فالعضو بياخد
 * سكوت من غير أي أثر. بنسجّل العدّاد وآخر خطأ في D1 عشان /health يوريهم.
 */
export async function noteHandlerError(env, where, error) {
  try {
    const payload = {
      where: String(where || 'update').slice(0, 40),
      error: String(error?.message || error || 'unknown').slice(0, 300),
      at: new Date().toISOString(),
    };
    await run(
      env,
      "INSERT INTO config (key, value) VALUES ('handler_last_error', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [JSON.stringify(payload)],
    );
    await run(
      env,
      "INSERT INTO config (key, value) VALUES ('handler_error_count', '1') ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)",
    );
    return true;
  } catch {
    return false;
  }
}

export async function topMembers(env, chatId, limit = 10) {
  // الرصيد من members (الحقيقة)، والاسم من members وإلا آخر اسم اتسجل في السجل —
  // عشان الأعضاء اللي نقطهم اتسجلت قبل ما members.first_name يتكتب ما يطلعوش «لاعب».
  return all(
    env,
    `SELECT m.user_id,
            COALESCE(m.first_name, (SELECT p.first_name FROM points_log p
                                     WHERE p.chat_id = m.chat_id AND p.user_id = m.user_id AND p.first_name IS NOT NULL
                                     ORDER BY p.at DESC LIMIT 1)) AS first_name,
            m.points
       FROM members m
      WHERE m.chat_id = ? AND m.points > 0
      ORDER BY m.points DESC
      LIMIT ?`,
    [chatId, limit],
  );
}

/** بيعدّ أمر: نجح ولا فشل. قراية-وكتابة واحدة على المسار اللي فيه أوامر بس. */
export async function bumpCommand(env, name, ok = true) {
  const day = new Date().toISOString().slice(0, 10);
  const key = String(name || '؟').slice(0, 40);
  return run(
    env,
    'INSERT INTO cmd_stats (day, name, ok, count) VALUES (?, ?, ?, 1) ON CONFLICT(day, name, ok) DO UPDATE SET count = count + 1',
    [day, key, ok ? 1 : 0],
  ).catch(() => false);
}

/** أكتر الأوامر استخدامًا وفشلًا في آخر كام يوم. */
export async function commandStats(env, days = 7) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  return all(
    env,
    `SELECT name,
            SUM(CASE WHEN ok = 1 THEN count ELSE 0 END) AS ok_count,
            SUM(CASE WHEN ok = 0 THEN count ELSE 0 END) AS fail_count
       FROM cmd_stats
      WHERE day >= ?
      GROUP BY name
      ORDER BY ok_count DESC, fail_count DESC
      LIMIT 20`,
    [since],
  );
}

/** توب الرصيد عبر كل الجروبات: نقط العضو مجموعها من كل جروب. */
export async function topMembersAll(env, limit = 10) {
  return all(
    env,
    `SELECT m.user_id,
            COALESCE(MAX(m.first_name), (SELECT p.first_name FROM points_log p
                                          WHERE p.user_id = m.user_id AND p.first_name IS NOT NULL
                                          ORDER BY p.at DESC LIMIT 1)) AS first_name,
            SUM(m.points) AS points
       FROM members m
      WHERE m.points > 0
      GROUP BY m.user_id
      ORDER BY points DESC
      LIMIT ?`,
    [limit],
  );
}

export async function warningsFor(env, chatId, userId) {
  const row = await first(env, 'SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return row?.warnings || 0;
}

export async function setWarnings(env, chatId, userId, value) {
  await run(
    env,
    `INSERT INTO members (chat_id, user_id, warnings) VALUES (?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET warnings = excluded.warnings`,
    [chatId, userId, value],
  );
}

// ---------- request budget ----------

function todayKey(now = new Date()) {
  return now.toISOString().slice(0, 10); // UTC day, matches Cloudflare's reset
}

/**
 * Count this request, and say whether the bot should be in degraded mode.
 * The counter is approximate on purpose: it is flushed to D1 every 100 requests,
 * so it costs ~1% of the request budget in writes instead of one write per request.
 */
export async function budget(env) {
  const day = todayKey();
  if (flush.day !== day) {
    flush.day = day;
    flush.count = 0;
    const row = await first(env, 'SELECT requests FROM counters WHERE day = ?', [day]);
    flush.count = row?.requests || 0;
  }
  flush.count += 1;
  if (flush.count % 100 === 0) {
    await run(
      env,
      `INSERT INTO counters (day, requests) VALUES (?, 100)
       ON CONFLICT(day) DO UPDATE SET requests = requests + 100`,
      [day],
    );
  }
  const cap = Number(env.MAX_GROUPS || 75);
  const share = 75_000; // the bot's own daily slice of the account budget
  const threshold = Number(env.DEGRADE_AT || 0.85) * share;
  return { used: flush.count, share, degraded: flush.count >= threshold, groupsCap: cap };
}

// ——— كاش الطلب الواحد (2026-12-30) ———
// محمد: كل استعلام D1 رحلة شبكة (~٣٦ms)، و«انا» كان بيعمل ١٧–٢٠ استعلام.
// الفكرة: نجمع كل مفاتيح state اللي الرسالة محتاجاها في استعلام واحد، ونخدم
// القراءات من الكاش في نفس الطلب. الكاش عمره = عمر الطلب، ومفيش كاش لقيمة
// أمر لسه كتبها (بنلغي المفتاح عند الكتابة).
const reqCache = new WeakMap();

function reqMap(env) {
  let m = reqCache.get(env);
  if (!m) {
    m = new Map();
    reqCache.set(env, m);
  }
  return m;
}

/** بيقرأ مجموعة مفاتيح state في استعلام واحد (IN) ويحطها في كاش الطلب. */
export async function prefetchState(env, keys) {
  const map = reqMap(env);
  const need = [...new Set((keys || []).filter((k) => k && !map.has(k)))];
  if (!need.length) return;
  const rows = await all(
    env,
    `SELECT key, value FROM state WHERE key IN (${need.map(() => '?').join(',')})`,
    need,
  ).catch(() => []);
  const found = new Map((rows || []).map((r) => [String(r.key), r.value]));
  for (const k of need) map.set(k, found.has(k) ? found.get(k) : null);
}

/** دفعة واحدة: كل الاستعلامات المستقلة للرسالة في نداء batch واحد. */
export async function prefetchRows(env, items) {
  const map = reqMap(env);
  const todo = (items || []).filter((it) => it && it.name && !map.has(`row:${it.name}`));
  if (!todo.length) return;
  const stmts = todo.map((it) => env.DB.prepare(it.sql).bind(...(it.params || [])));
  const t = Date.now();
  const out = await env.DB.batch(stmts).catch(() => null);
  dbTrace(env, Date.now() - t, `batch(${stmts.length})`);
  todo.forEach((it, i) => {
    const res = out?.[i];
    const row = res?.results?.[0] ?? null;
    map.set(`row:${it.name}`, row);
  });
}

/**
 * 2026-12-30 · محمد: «عايز الأمر ينفذ في ربع ثانية». كل نداء D1 رحلة شبكة كاملة
 * (~٤٠ms)، وكانت الرسالة العادية بتعمل ١١–٢٤ رحلة. الدالة دي بتجيب كل اللي
 * الرسالة محتاجاه من الجداول في نداء batch واحد، وكل جزء بيقرا من الكاش.
 * أي حاجة مش في الدفعة أو الدفعة فشلت بترجع undefined ⇒ الجزء بيسأل لوحده زي الأول.
 */
export async function prefetchMessage(env, { chatId, userId, keys = [] } = {}) {
  const map = reqMap(env);
  const stateKeys = [...new Set((keys || []).filter(Boolean))];
  const items = [];
  const add = (name, sql, params = []) => items.push({ name, sql, params });
  // بنمرّر القيم زي ما هي (مش String) — نفس اللي كل الاستعلامات التانية بتعمله.
  const chat = chatId || null;
  const uid = userId || null;
  const now = new Date().toISOString();

  if (stateKeys.length) add('state', `SELECT key, value FROM state WHERE key IN (${stateKeys.map(() => '?').join(',')})`, stateKeys);
  if (chat) {
    add('settings', 'SELECT json FROM settings WHERE chat_id = ?', [chat]);
    add('games', `SELECT (SELECT COUNT(*) FROM celeb_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM riddle_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM deen_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM card_drops WHERE chat_id = ? AND closed_at IS NULL AND expires_at > ?) AS n`,
      // نفس اللي anyChatState بتعمله: الجداول دي بتتخزن بـString(chat_id).
      [String(chat), String(chat), String(chat), String(chat), now]);
    add('game', 'SELECT game, json, version, updated_at FROM game_state WHERE chat_id = ?', [chat]);
    add('replies-special', 'SELECT keyword, text FROM special_replies WHERE chat_id = ?', [chat]);
    add('replies-inline', 'SELECT keyword, text, label, url FROM inline_replies WHERE chat_id = ?', [chat]);
    add('replies-custom', 'SELECT keyword, user_id, text FROM custom_replies WHERE chat_id = ?', [chat]);
    add('keyboards', 'SELECT rows FROM keyboards WHERE chat_id = ?', [chat]);
    // 2026-12-30 · كل لعبة كانت بتسأل عن صفها لوحدها (٤ رحلات لكل رسالة) — بقوا في الدفعة.
    add('celeb', 'SELECT * FROM celeb_games WHERE chat_id = ?', [String(chat)]);
    add('riddle', 'SELECT * FROM riddle_games WHERE chat_id = ?', [String(chat)]);
    add('deen', 'SELECT * FROM deen_games WHERE chat_id = ?', [String(chat)]);
    add('drop', 'SELECT * FROM card_drops WHERE chat_id = ? AND closed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1', [String(chat), now]);
  }
  if (chat && uid) {
    add('mutes', 'SELECT mode, until FROM mutes WHERE chat_id = ? AND user_id = ?', [chat, uid]);
    add('words', 'SELECT word FROM member_words WHERE chat_id = ? AND user_id = ?', [chat, uid]);
  }
  if (uid) add('wordle', 'SELECT day, guesses, done FROM wordle_games WHERE user_id = ?', [String(uid)]);
  if (!items.length) return;

  const t = Date.now();
  const out = await env.DB.batch(items.map((it) => env.DB.prepare(it.sql).bind(...it.params))).catch(() => null);
  dbTrace(env, Date.now() - t, `batch(${items.length})`);
  if (!out || out.length !== items.length) return; // فشلت: كل جزء هيسأل لوحده

  env.__prefetched = true;
  items.forEach((it, i) => {
    const results = out[i]?.results || [];
    if (it.name === 'state') {
      const found = new Map(results.map((r) => [String(r.key), r.value]));
      for (const k of stateKeys) if (!map.has(k)) map.set(k, found.has(k) ? found.get(k) : null);
      return;
    }
    map.set(`row:${it.name}`, results[0] ?? null);
    map.set(`rows:${it.name}`, results);
  });
}

/** نداء batch لاستعلامات مستقلة — بيتحسب في عدّاد D1 زي أي استعلام. */
export async function batchRows(env, stmts) {
  const t = Date.now();
  const out = await env.DB.batch(stmts).catch(() => null);
  dbTrace(env, Date.now() - t, `batch(${stmts.length})`);
  dbHealth.ops += 1;
  return out;
}

/** صفوف اتجابت في دفعة الرسالة (undefined = مش متجابين ⇒ اسأل عادي). */
export function prefetchedRows(env, name) {
  const map = reqMap(env);
  return map.has(`rows:${name}`) ? map.get(`rows:${name}`) : undefined;
}

/** بيلغي صف مجهّز بعد كتابة — مفيش قراءة قديمة بعد الكتابة. */
export function forgetRow(env, name) {
  const map = reqMap(env);
  map.delete(`row:${name}`);
  map.delete(`rows:${name}`);
}

/** صف اتجاب في الدفعة (أو null لو مش موجود/مش متجاب). */
export function prefetchedRow(env, name) {
  const map = reqMap(env);
  return map.has(`row:${name}`) ? map.get(`row:${name}`) : undefined;
}

/** قراءة مفتاح state — من الكاش لو متجاب، وإلا استعلام عادي. */
export async function stateValue(env, key) {
  const map = reqMap(env);
  if (map.has(key)) return map.get(key);
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  map.set(key, row?.value ?? null);
  return row?.value ?? null;
}

/** كتابة/حذف مفتاح state — بيلغي الكاش عشان مفيش قراءة قديمة بعد الكتابة. */
export function forgetState(env, key) {
  reqMap(env).delete(key);
}

/** يسجّل حدث لعبة في الداتابيز — best effort، عمره ما يوقف اللعبة. */
export async function logGame(env, chatId, game, phase, { actor = null, target = null, detail = '' } = {}) {
  try {
    await run(env, 'INSERT INTO game_log (chat_id, game, phase, actor_id, target_id, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      chatId, game, phase, actor, target, String(detail).slice(0, 300), new Date().toISOString(),
    ]);
  } catch {}
}

/** بيسجّل العضو في السجل الدائم (id + يوزرنيم + اسم + مصدر المعرفة). */
export async function rememberUser(env, user, source = 'seen') {
  if (!user || !user.id || user.is_bot) return;
  const now = new Date().toISOString();
  await run(
    env,
    `INSERT INTO known_users (user_id, username, first_name, source, seen_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       username = COALESCE(NULLIF(excluded.username, ''), known_users.username),
       first_name = COALESCE(NULLIF(excluded.first_name, ''), known_users.first_name),
       source = excluded.source,
       seen_at = excluded.seen_at`,
    [user.id, user.username || '', user.first_name || '', source, now],
  ).catch(() => {});
}

/** بيدوّر على عضو باليوزرنيم في السجل الدائم. */
export async function findUserByName(env, handle) {
  if (!handle) return null;
  const row = await first(
    env,
    'SELECT user_id, username, first_name FROM known_users WHERE lower(username) = lower(?) ORDER BY seen_at DESC LIMIT 1',
    [String(handle)],
  ).catch(() => null);
  if (!row?.user_id) return null;
  return { id: row.user_id, username: row.username || null, first_name: row.first_name || null };
}

/** كل اليوزرنيمات اللي البوت عارفها لعضو (للعرض والتشخيص). */
export async function userNamesFor(env, userId) {
  const row = await first(env, 'SELECT username, first_name FROM known_users WHERE user_id = ?', [userId]).catch(() => null);
  return row || null;
}

// ٢٠٢٦-١٢-٢٩ · مفتاح إيقاف كل البوستات التلقائية (نجم · ألعاب · أسئلة · تذكيرات · كأس · ألقاب).
// الافتراضي = مقفول. محمد قال: «متبعتش في الكبير حاجه دلوقتي».
// يترجع بـ: config key 'autopost:paused' = '0'.
/** تغيير مفتاح في config مع تسجيل مين/إمتى/قبل/بعد. */
export async function setConfigAudited(env, key, value, actor = 'unknown') {
  const oldRow = await first(env, 'SELECT value FROM config WHERE key = ?', [key]).catch(() => null);
  const oldValue = oldRow ? String(oldRow.value) : null;
  await run(env, 'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, String(value)]).catch(() => null);
  await run(env, 'INSERT INTO config_audit (key, old_value, new_value, actor, at) VALUES (?, ?, ?, ?, ?)', [key, oldValue, String(value), String(actor).slice(0, 120), new Date().toISOString()]).catch(() => null);
  return { key, oldValue, newValue: String(value) };
}

export async function autoPostPaused(env) {
  const row = await first(env, "SELECT value FROM config WHERE key = 'autopost:paused'").catch(() => null);
  if (!row) return true; // مفيش صف = مقفول
  return String(row.value) !== '0';
}

/** الجروبات المسموح فيها بالبوست التلقائي وقت الإيقاف (جروب الاختبار بس). */
export const AUTO_POST_ALLOW = new Set(['-1005903404886']);
