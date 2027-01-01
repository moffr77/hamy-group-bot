-- حامي — مجموعة الجروبات (قاعدة بيانات مستقلة تمامًا عن بوت المناهج)

CREATE TABLE IF NOT EXISTS groups (
  chat_id     INTEGER PRIMARY KEY,
  title       TEXT,
  added_by    INTEGER,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  chat_id     INTEGER NOT NULL,
  user_id     INTEGER NOT NULL,
  first_name  TEXT,
  username    TEXT,
  points      INTEGER NOT NULL DEFAULT 0,
  reputation  INTEGER NOT NULL DEFAULT 0,
  warnings    INTEGER NOT NULL DEFAULT 0,
  streak      INTEGER NOT NULL DEFAULT 0,
  title       TEXT,
  last_seen   TEXT,
  first_seen  TEXT,
  PRIMARY KEY (chat_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_members_points ON members (chat_id, points DESC);

CREATE TABLE IF NOT EXISTS mutes (
  chat_id   INTEGER NOT NULL,
  user_id   INTEGER NOT NULL,
  mode      TEXT NOT NULL,
  until     TEXT,
  PRIMARY KEY (chat_id, user_id)
);

-- صراحة مجهولة باتجاهين: كل سطر رسالة، وawaiting=1 معناها مستني نص من صاحبها
CREATE TABLE IF NOT EXISTS confessions (
  id         TEXT PRIMARY KEY,
  chat_id    INTEGER NOT NULL,
  from_id    INTEGER NOT NULL,
  to_id      INTEGER NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  awaiting   INTEGER NOT NULL DEFAULT 0,
  message_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS confessions_from ON confessions (from_id, created_at);

CREATE TABLE IF NOT EXISTS whispers (
  id          TEXT PRIMARY KEY,
  chat_id     INTEGER NOT NULL,
  from_id     INTEGER NOT NULL,
  to_id       INTEGER NOT NULL,
  body        TEXT NOT NULL,
  to_name     TEXT,
  created_at  TEXT NOT NULL,
  opened_at   TEXT
);

CREATE TABLE IF NOT EXISTS tag_queue (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id     INTEGER NOT NULL,
  text        TEXT,
  created_at  TEXT NOT NULL
);

-- عدّاد الأوامر: كل أمر اتنده كام مرة وكام مرة فشل، يوم بيوم.
-- منه بنعرف الأوامر اللي الناس بتستخدمها واللي بتوجعهم بدل التخمين.
CREATE TABLE IF NOT EXISTS cmd_stats (
  day   TEXT NOT NULL,
  name  TEXT NOT NULL,
  ok    INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, ok)
);

CREATE TABLE IF NOT EXISTS counters (
  day       TEXT PRIMARY KEY,
  requests  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id  INTEGER NOT NULL,
  actor    INTEGER NOT NULL,
  action   TEXT NOT NULL,
  target   INTEGER,
  at       TEXT NOT NULL
);

-- إعدادات كل جروب في D1 مش في KV: KV حصته 1000 كتابة في اليوم للحساب كله،
-- وإعدادات الجروبات بتتغير كتير. القراءة هنا صف واحد لكل رسالة، وده رخيص في D1.
CREATE TABLE IF NOT EXISTS settings (
  chat_id     INTEGER PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- سجل الإرسال اليومي (آية اليوم) عشان ما يتبعتش مرتين في نفس اليوم
CREATE TABLE IF NOT EXISTS daily (
  chat_id INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  day     TEXT NOT NULL,
  PRIMARY KEY (chat_id, kind, day)
);

-- سجل أحداث الألعاب: كل مرحلة ومين عمل إيه، عشان نقدر نراجع أي لعبة بعدين من الداتابيز.
CREATE TABLE IF NOT EXISTS game_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id   INTEGER NOT NULL,
  game      TEXT NOT NULL,
  phase     TEXT NOT NULL,
  actor_id  INTEGER,
  target_id INTEGER,
  detail    TEXT,
  at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_log_chat ON game_log (chat_id, id DESC);

-- حالة اللعبة الشغالة: مكان واحد ثابت بدل ذاكرة الوركر.
CREATE TABLE IF NOT EXISTS game_state (
  chat_id    INTEGER PRIMARY KEY,
  game       TEXT NOT NULL,
  json       TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- إعدادات عامة للبوت (زي قناة الاشتراك الإجباري)
CREATE TABLE IF NOT EXISTS config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- كاش فحص الاشتراك في القناة (ساعة لكل عضو)
CREATE TABLE IF NOT EXISTS sub_checks (
  user_id INTEGER NOT NULL,
  channel TEXT NOT NULL,
  ok      INTEGER NOT NULL,
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, channel)
);

-- سجل النقاط (للتوب الأسبوعي/الشهري والتقرير)
CREATE TABLE IF NOT EXISTS points_log (
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  first_name TEXT,
  amount  INTEGER NOT NULL,
  at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS points_log_chat_at ON points_log (chat_id, at);

-- تذكيرات
CREATE TABLE IF NOT EXISTS reminders (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  text    TEXT NOT NULL,
  due_at  TEXT NOT NULL,
  sent    INTEGER NOT NULL DEFAULT 0
);

-- الذكاء الصناعي: معدّل الاستخدام لكل عضو (حد أقصى في الدقيقة)
CREATE TABLE IF NOT EXISTS ai_usage (
  user_id INTEGER NOT NULL,
  ts      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_usage_user_ts ON ai_usage (user_id, ts);

-- 2026-12-31 · قرار main: رقم لكل مزوّد (مين رد، كام مرة، متوسط الزمن).
-- من غير الرقم ده أي شكوى جودة بعد كده مش هنعرف نجاوب عليها.
CREATE TABLE IF NOT EXISTS ai_stats (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  ok       INTEGER NOT NULL,
  ms       INTEGER NOT NULL,
  ts       TEXT NOT NULL,
  chat_id  INTEGER,
  user_id  INTEGER
);
CREATE INDEX IF NOT EXISTS ai_stats_ts ON ai_stats (ts);

-- سياق المحادثة مع الـAI
CREATE TABLE IF NOT EXISTS ai_chat (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role    TEXT NOT NULL,
  text    TEXT NOT NULL,
  ts      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_chat_conv ON ai_chat (chat_id, user_id, id);

-- ملخص ذاكرة الـAI لكل محادثة
-- 2026-12-31 · حقائق العضو في جدول مش في نص واحد: كل حقيقة سطر، ومفيش تكرار.
CREATE TABLE IF NOT EXISTS member_facts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  fact    TEXT NOT NULL,
  source  TEXT NOT NULL DEFAULT 'archive',
  ts      TEXT NOT NULL,
  UNIQUE (user_id, fact)
);
CREATE INDEX IF NOT EXISTS member_facts_user ON member_facts (user_id, id);

CREATE TABLE IF NOT EXISTS ai_memory (
  chat_id         INTEGER NOT NULL,
  user_id         INTEGER NOT NULL,
  summary         TEXT NOT NULL,
  summarized_upto INTEGER NOT NULL DEFAULT 0,
  updated_at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

-- حقائق طويلة المدى عن كل عضو (بتفضل بين المحادثات)
CREATE TABLE IF NOT EXISTS ai_profile (
  user_id    INTEGER PRIMARY KEY,
  facts      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- سجل المقاطع الصوتية التلقائية (حد أدنى 30 دقيقة لكل جروب)
CREATE TABLE IF NOT EXISTS voice_log (
  chat_id INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS voice_log_chat ON voice_log (chat_id, at);

-- خيط المحادثة: آخر كيان لكل نوع (شخص/مكان/حدث/موضوع) لحل الضمائر قبل الموديل
CREATE TABLE IF NOT EXISTS ai_ref (
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  value   TEXT NOT NULL,
  note    TEXT,
  at      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, user_id, kind)
);

-- نتايج الشخص ضد البوت في الخاص (بتحدد مستوى البوت)
CREATE TABLE IF NOT EXISTS bot_games (
  user_id    INTEGER NOT NULL,
  game       TEXT NOT NULL,
  wins       INTEGER NOT NULL DEFAULT 0,
  losses     INTEGER NOT NULL DEFAULT 0,
  draws      INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (user_id, game)
);

-- كاش ردود الـAI (بيقلل النداءات على المزوّدين)
CREATE TABLE IF NOT EXISTS ai_cache (
  qkey   TEXT PRIMARY KEY,
  answer TEXT NOT NULL,
  at     TEXT NOT NULL
);

-- حالة صغيرة لازم تفضل بعد إعادة تشغيل الوركر (زي آخر جروب فتحه الأدمن في اللوحة).
CREATE TABLE IF NOT EXISTS state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- عدّاد التكرار لكل عضو: النافذة السريعة في ذاكرة الـisolate، والعدّاد بيتكتب هنا كل شوية.
-- كتابة واحدة لكل عضو كل 5 ثواني بالكتير، عشان ميزانية الكتابة تفضل للعقوبات نفسها.
CREATE TABLE IF NOT EXISTS flood_counters (
  chat_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  hits       INTEGER NOT NULL DEFAULT 0,
  violations INTEGER NOT NULL DEFAULT 0,
  first_at   TEXT NOT NULL,
  last_at    TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

-- عدّاد الترحيب: صف لكل عضو جديد، وبنوع اللي اتبعتله (ترحيب أو بوابة).
-- ده عدّاد تشخيص بس: بيخلينا نعرف البوت رحّب بمين ولا لأ من غير تخمين.
-- 2026-12-30 · مين ضاف مين: بنحفظه لحظة الدخول عشان أمر «مين ضافني».
CREATE TABLE IF NOT EXISTS joins (
  chat_id       INTEGER NOT NULL,
  user_id       INTEGER NOT NULL,
  added_by      INTEGER,
  added_by_name TEXT,
  at            TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS welcome_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  kind       TEXT NOT NULL,          -- اللي اتبعتله: welcome / gate / none
  restricted INTEGER NOT NULL DEFAULT 0, -- اتكتم في نفس اللحظة؟ (بوابة أو قفل هجوم/أسماء)
  at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS welcome_log_chat ON welcome_log (chat_id, at);

-- طابور النشر على القناة: القرار من السجل مش من الذاكرة، فإعادة التشغيل مش بتنشر مرتين.
-- 2026-12-31 · قرار main: أي تغيير على مفاتيح التشغيل (زي autopost:paused) بيتسجل
-- مين/إمتى/القيمة القديمة والجديدة. مفتاح وقف النشر أسبوع من غير ما حد يعرف.
CREATE TABLE IF NOT EXISTS config_audit (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  key       TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  actor     TEXT,
  at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS config_audit_key ON config_audit (key, id);

CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    TEXT NOT NULL,
  body       TEXT NOT NULL,
  key        TEXT,
  due_at     TEXT NOT NULL,
  sent_at    TEXT,
  message_id INTEGER,
  error      TEXT,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  video_url  TEXT,
  caption    TEXT,
  file_id    TEXT,
  stage_msg  INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS posts_key ON posts(key) WHERE key IS NOT NULL;
CREATE INDEX IF NOT EXISTS posts_due ON posts(sent_at, due_at);

-- سجل آي دي الرسايل اللي البوت شافها في الجروبات: أساس أمر «مسح <رقم>».
-- آي دي ووقت بس — مفيش نص رسالة ولا محتوى، وبيتنضف بعد ٤٨ ساعة (حد تيليجرام للمسح).
CREATE TABLE IF NOT EXISTS msg_log (
  chat_id    TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  user_id    INTEGER,
  at         TEXT NOT NULL,
  PRIMARY KEY (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS msg_log_chat ON msg_log(chat_id, message_id DESC);

-- طلبات «يوت»: الحالة في الداتابيز، والملف في الريبو هو اللي بيشغّل الـworkflow.
CREATE TABLE IF NOT EXISTS audio_jobs (
  id         TEXT PRIMARY KEY,
  chat_id    TEXT NOT NULL,
  user_id    INTEGER,
  query      TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  url        TEXT,
  error      TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- سجل الأعضاء الدائم: كل عضو البوت عرف عنه حاجة (اتكلم · اتكتم · أدمن · اتحظر · اترقى).
-- ده اللي بيتحل منه اليوزرنيم لأي أمر إداري، مش الكاش.
CREATE TABLE IF NOT EXISTS known_users (
  user_id    INTEGER PRIMARY KEY,
  username   TEXT,
  first_name TEXT,
  source     TEXT,
  seen_at    TEXT
);
CREATE INDEX IF NOT EXISTS known_users_name ON known_users(lower(username));

-- ===== مميزات ويندا: حماية متقدمة + ردود وتفاعل =====

-- أسباب العقوبات: السبب اللي المشرف كتبه جنب الأمر (كتم @user مسبب مشاكل).
CREATE TABLE IF NOT EXISTS action_notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    TEXT NOT NULL,
  target     INTEGER NOT NULL,
  actor      INTEGER NOT NULL,
  action     TEXT NOT NULL,
  reason     TEXT,
  at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS action_notes_target ON action_notes (chat_id, target, at DESC);

-- «منعه»: كلمة ممنوعة على عضو واحد بس.
CREATE TABLE IF NOT EXISTS member_words (
  chat_id  TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  word     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id, word)
);

-- قفل القنوات: قناة متحظورة أو مكتومة في جروب معيّن.
CREATE TABLE IF NOT EXISTS channel_locks (
  chat_id   TEXT NOT NULL,
  sender_id INTEGER NOT NULL,
  kind      TEXT NOT NULL,
  title     TEXT,
  at        TEXT NOT NULL,
  PRIMARY KEY (chat_id, sender_id)
);

-- «اضف ردي»: رد شخصي بكلمة (اسم العضو)، وصورته لو مفعّلة.
CREATE TABLE IF NOT EXISTS custom_replies (
  chat_id  TEXT NOT NULL,
  keyword  TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  text     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (chat_id, keyword)
);

-- «ردود مميزة»: كلمة → رد جاهز (بمنشن أو من غيره).
CREATE TABLE IF NOT EXISTS special_replies (
  chat_id  TEXT NOT NULL,
  keyword  TEXT NOT NULL,
  text     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (chat_id, keyword)
);

-- «اضف رد انلاين»: كلمة → رسالة بزرار لينك.
CREATE TABLE IF NOT EXISTS inline_replies (
  chat_id  TEXT NOT NULL,
  keyword  TEXT NOT NULL,
  text     TEXT NOT NULL,
  label    TEXT NOT NULL,
  url      TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (chat_id, keyword)
);

-- «كيبورد»: أزرار تحت خانة الكتابة، صف في كل سطر.
CREATE TABLE IF NOT EXISTS keyboards (
  chat_id TEXT PRIMARY KEY,
  rows    TEXT NOT NULL,
  at      TEXT NOT NULL
);

-- «جنسي»: ولد / بنت، عشان الردود تبقى في محلها.
CREATE TABLE IF NOT EXISTS genders (
  chat_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  gender  TEXT NOT NULL,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

-- «لايك ايدي»: عدّاد إعجاب بكارت العضو.
CREATE TABLE IF NOT EXISTS id_likes (
  chat_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  likes   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, user_id)
);

-- «كليشه»: كارت جاهز للعضو/المشرف المثالي (صورة + وصف + زرار).
CREATE TABLE IF NOT EXISTS cliches (
  chat_id TEXT NOT NULL,
  kind    TEXT NOT NULL,
  user_id INTEGER,
  photo   TEXT,
  text    TEXT,
  label   TEXT,
  url     TEXT,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, kind)
);

-- ===== تحدي اليوم =====
CREATE TABLE IF NOT EXISTS challenge_scores (
  chat_id TEXT NOT NULL,
  day     TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  game    TEXT NOT NULL,
  score   INTEGER NOT NULL DEFAULT 0,
  plays   INTEGER NOT NULL DEFAULT 0,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, day, user_id)
);
CREATE INDEX IF NOT EXISTS challenge_scores_day ON challenge_scores (chat_id, day, score DESC);

CREATE TABLE IF NOT EXISTS challenge_streak (
  chat_id  TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  streak   INTEGER NOT NULL DEFAULT 0,
  best     INTEGER NOT NULL DEFAULT 0,
  last_day TEXT,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS challenge_cards (
  chat_id    TEXT NOT NULL,
  day        TEXT NOT NULL,
  message_id INTEGER,
  at         TEXT NOT NULL,
  PRIMARY KEY (chat_id, day)
);

-- ٢٠٢٦-١٢-٢٩ · نص الرسايل ٧ أيام للتشخيص (msg_log بيفضل آي دي ووقت بس).
CREATE TABLE IF NOT EXISTS msg_text (
  chat_id    TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  user_id    INTEGER,
  text       TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (chat_id, message_id)
);

-- ٢٠٢٦-١٢-٢٩ · حالة مفاتيح المزوّدين: مفتاح خلصت كوتته بيتعلّم لبكرة.
CREATE TABLE IF NOT EXISTS key_state (
  key_id          TEXT PRIMARY KEY,
  exhausted_until TEXT,
  reason          TEXT,
  at              TEXT NOT NULL
);

-- ٢٠٢٦-١٢-٢٩ · ذاكرة محادثة الجروب (آخر ١٠٠ رسالة، احتفاظ ٧ أيام).
CREATE TABLE IF NOT EXISTS chat_memory (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  user_id INTEGER,
  name    TEXT,
  role    TEXT NOT NULL,
  text    TEXT NOT NULL,
  ts      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_memory_chat_ts ON chat_memory (chat_id, ts DESC);

-- ===== كاس الجروبات الليلي =====
CREATE TABLE IF NOT EXISTS cup_scores (
  day     TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  score   INTEGER NOT NULL DEFAULT 0,
  players INTEGER NOT NULL DEFAULT 0,
  at      TEXT NOT NULL,
  PRIMARY KEY (day, chat_id)
);
CREATE INDEX IF NOT EXISTS cup_scores_day ON cup_scores (day, score DESC);

CREATE TABLE IF NOT EXISTS cup_answers (
  day     TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  step    INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  correct INTEGER NOT NULL DEFAULT 0,
  at      TEXT NOT NULL,
  PRIMARY KEY (day, chat_id, step, user_id)
);

CREATE TABLE IF NOT EXISTS cup_rounds (
  day        TEXT NOT NULL,
  chat_id    TEXT NOT NULL,
  step       INTEGER NOT NULL,
  message_id INTEGER,
  started_at TEXT NOT NULL,
  PRIMARY KEY (day, chat_id)
);

-- ===== الألقاب الأسبوعية =====
-- لقطة يومية من سجل الرسايل: سجل الرسايل بيتنضف بعد ٤٨ ساعة، فدي الذاكرة الأسبوعية.
CREATE TABLE IF NOT EXISTS weekly_activity (
  chat_id TEXT NOT NULL,
  day     TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, day, user_id)
);
CREATE INDEX IF NOT EXISTS weekly_activity_user ON weekly_activity (chat_id, user_id, day);

CREATE TABLE IF NOT EXISTS member_titles (
  chat_id    TEXT NOT NULL,
  user_id    INTEGER NOT NULL,
  title      TEXT NOT NULL,
  chosen_at  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

-- ===== كروت النجوم (٦٩ كارت) =====
-- كارت مع كل عضو: qty > 1 يعني عنده مكرر يقدر يهديه.
CREATE TABLE IF NOT EXISTS star_cards (
  chat_id  TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  card_id  TEXT NOT NULL,
  qty      INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id, card_id)
);
CREATE INDEX IF NOT EXISTS star_cards_user ON star_cards (chat_id, user_id);

-- الكارت النازل: closed_at فاضي = لسه شغال. won_by فاضي = محدش خده.
CREATE TABLE IF NOT EXISTS card_drops (
  chat_id     TEXT NOT NULL,
  drop_id     TEXT NOT NULL,
  card_id     TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  hint_stage  INTEGER NOT NULL DEFAULT 0,
  message_id  INTEGER,
  won_by      INTEGER,
  won_at      TEXT,
  closed_at   TEXT,
  PRIMARY KEY (chat_id, drop_id)
);
CREATE INDEX IF NOT EXISTS card_drops_open ON card_drops (chat_id, closed_at);

-- ===== البنك (الاقتصاد) =====
-- عملة الجروب منفصلة عن النقاط: النقاط من الألعاب، والجنيه من الشغل والسرقة والإيجارات.
CREATE TABLE IF NOT EXISTS bank (
  chat_id       TEXT NOT NULL,
  user_id       INTEGER NOT NULL,
  cash          INTEGER NOT NULL DEFAULT 0,
  vault         INTEGER NOT NULL DEFAULT 0,  -- الحصالة: مش بتتسرق
  vault_day     TEXT,                        -- يوم آخر فوايد
  last_salary   TEXT,                        -- يوم آخر راتب (بتوقيت القاهرة)
  streak        INTEGER NOT NULL DEFAULT 0,
  wanted        INTEGER NOT NULL DEFAULT 0,  -- مستوى المطلوب
  jail_until    TEXT,
  last_treasure TEXT,
  last_steal    TEXT,
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS bank_props (
  chat_id   TEXT NOT NULL,
  user_id   INTEGER NOT NULL,
  prop      TEXT NOT NULL,
  bought_at TEXT NOT NULL,
  last_rent TEXT,
  PRIMARY KEY (chat_id, user_id, prop)
);

CREATE TABLE IF NOT EXISTS msg_daily (
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day     TEXT NOT NULL,
  hour    INTEGER NOT NULL,
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, user_id, day, hour)
);

CREATE INDEX IF NOT EXISTS idx_msg_daily_chat_day ON msg_daily (chat_id, day);

CREATE TABLE IF NOT EXISTS deen_games (
  chat_id  TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  answer   TEXT NOT NULL,
  at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS riddle_games (
  chat_id    TEXT PRIMARY KEY,
  idx        INTEGER NOT NULL,
  q          TEXT NOT NULL,
  a          TEXT NOT NULL,
  at         TEXT NOT NULL,
  message_id INTEGER
);

CREATE TABLE IF NOT EXISTS celeb_games (
  chat_id TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS info_games (
  chat_id TEXT PRIMARY KEY,
  idx     INTEGER NOT NULL DEFAULT 0,
  score   INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS info_best (
  user_id INTEGER PRIMARY KEY,
  best    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS wordle_games (
  user_id INTEGER PRIMARY KEY,
  day     INTEGER NOT NULL,
  guesses TEXT NOT NULL DEFAULT '[]',
  done    TEXT,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS million_games (
  chat_id TEXT PRIMARY KEY,
  json    TEXT NOT NULL,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_sessions (
  chat_id    TEXT PRIMARY KEY,
  started_by INTEGER,
  minutes    INTEGER NOT NULL,
  ends_at    TEXT NOT NULL,
  at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_people (
  chat_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  name    TEXT,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS study_log (
  chat_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  name    TEXT,
  minutes INTEGER NOT NULL,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS khatma (
  chat_id TEXT NOT NULL,
  juz     INTEGER NOT NULL,
  user_id INTEGER NOT NULL DEFAULT 0,
  name    TEXT,
  done    INTEGER NOT NULL DEFAULT 0,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, juz)
);

CREATE TABLE IF NOT EXISTS tasbeeh (
  chat_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  n       INTEGER NOT NULL DEFAULT 0,
  at      TEXT NOT NULL,
  PRIMARY KEY (chat_id, user_id, kind)
);

CREATE TABLE IF NOT EXISTS radio (
  chat_id TEXT PRIMARY KEY,
  surah   INTEGER NOT NULL DEFAULT 1,
  ayah    INTEGER NOT NULL DEFAULT 1,
  at      TEXT NOT NULL
);

-- 2026-12-31 · طلب محمد: ذاكرة طويلة لكل عضو، مفيش حذف.
-- أرشيف كامل لكل رسالة بين العضو والبوت (منفصل عن ai_chat اللي بيتقص للسرعة).
CREATE TABLE IF NOT EXISTS member_archive (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  role    TEXT NOT NULL,
  text    TEXT NOT NULL,
  ts      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS member_archive_user ON member_archive (user_id, id);

-- 2027-01-01 · التنضيف بيمسح بـ`at < ?` كل ١٠ دقايق، ومكانش فيه فهرس على `at`
-- فكل تنضيف كان بيقرا الجدول كله. الحد المجاني ٥ مليون صف/يوم ووصلناه مرة.
CREATE INDEX IF NOT EXISTS msg_log_at ON msg_log(at);
CREATE INDEX IF NOT EXISTS msg_text_at ON msg_text(at);
CREATE INDEX IF NOT EXISTS whispers_created ON whispers(created_at);
-- 2027-01-01 · الكرون بيسأل «فيه رسالة في آخر ساعة؟» لكل جروب كل دقيقة، والفهرس
-- الموجود (chat_id, message_id) بيخلي الاستعلام يلف على كل رسايل الجروب. الفهرس
-- المركّب ده بيخليه بحث مباشر.
CREATE INDEX IF NOT EXISTS msg_log_chat_at ON msg_log(chat_id, at);
