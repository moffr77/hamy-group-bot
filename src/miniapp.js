// واجهة Cyborg جوه تيليجرام (Mini App): صفحة واحدة أسود وذهبي، والتحقق من initData على الوركر.
// مفيش أي مفتاح في المتصفح، والصلاحيات بتتأكد من تيليجرام نفسها.

import { call } from './tg.js';
import { getSettings, saveSettings, all, first } from './store.js';
import { PRESETS, LOCK_LABELS, PENALTY_LABELS, PENALTIES } from './panel.js';

const enc = new TextEncoder();

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(message));
}

/** يتحقق من initData بتاع تيليجرام ويرجّع بيانات المستخدم أو null. */
export async function verifyInitData(botToken, initData) {
  if (!botToken || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  const signature = toHex(await hmac(secret, checkString));
  if (signature !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (authDate && Date.now() / 1000 - authDate > 24 * 60 * 60) return null;
  try {
    return JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
}

/** عدد الأعضاء من تيليجرام نفسه، متكاش ١٠ دقايق — مبيتاخدش أبدًا من جدول البوت. */
async function memberCount(env, chatId) {
  const key = 'mc:' + chatId;
  try {
    const hit = await env.SETTINGS.get(key);
    if (hit != null) return Number(hit);
  } catch {}
  try {
    const res = await call(env, 'getChatMemberCount', { chat_id: chatId });
    const total = res?.result;
    if (typeof total === 'number') {
      try { await env.SETTINGS.put(key, String(total), { expirationTtl: 600 }); } catch {}
      return total;
    }
  } catch {}
  return null;
}

async function isAdminOf(env, chatId, userId) {
  if (String(userId) === String(env.OWNER_ID || 0)) return true;
  const res = await call(env, 'getChatMember', { chat_id: chatId, user_id: userId });
  const status = res?.result?.status;
  return status === 'creator' || status === 'administrator';
}

function activePreset(locks) {
  for (const [key, preset] of Object.entries(PRESETS)) {
    const same = Object.keys(preset).every((k) => Boolean(locks?.[k]) === Boolean(preset[k]));
    if (same) return key;
  }
  return null;
}

export function summary(settings) {
  return {
    preset: activePreset(settings.locks),
    locks: Object.fromEntries(Object.keys(LOCK_LABELS).map((key) => [key, Boolean(settings.locks?.[key])])),
    penalty: settings.penalty,
    warn_limit: settings.warn_limit,
    warn_action: settings.warn_action,
    features: Object.fromEntries(
      ['welcome', 'gate', 'whisper', 'games', 'points', 'quran', 'zakhrafa'].map((key) => [key, Boolean(settings[key]?.enabled)]),
    ),
  };
}

export async function handleAppApi(env, request) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const user = await verifyInitData(env.BOT_TOKEN, body.initData);
  if (!user) return Response.json({ ok: false, error: 'bad_auth' }, { status: 401 });
  const userId = user.id;

  if (body.action === 'me') {
    const rows = await all(env, 'SELECT chat_id, title FROM groups WHERE active = 1 ORDER BY created_at DESC LIMIT 50', []);
    const mine = [];
    for (const row of rows) {
      if (mine.length >= 20) break;
      if (!(await isAdminOf(env, row.chat_id, userId))) continue;
      const settings = await getSettings(env, row.chat_id);
      mine.push({ chat_id: row.chat_id, title: row.title || String(row.chat_id), locks: Object.values(settings.locks || {}).filter(Boolean).length });
    }
    const points = await first(env, 'SELECT COALESCE(SUM(points),0) AS points, COALESCE(SUM(reputation),0) AS rep FROM members WHERE user_id = ?', [userId]);
    const myPoints = Number(points?.points || 0);
    const rankRow = await first(env, 'SELECT COUNT(*) AS n FROM (SELECT user_id, SUM(points) AS p FROM members GROUP BY user_id HAVING SUM(points) > ?) t', [myPoints]);
    const totalRow = await first(env, 'SELECT COUNT(*) AS n FROM (SELECT user_id FROM members GROUP BY user_id) t', []);
    const myRank = Number(rankRow?.n || 0) + 1;
    const ahead = myRank > 1
      ? await first(env, 'SELECT p FROM (SELECT user_id, SUM(points) AS p FROM members GROUP BY user_id) t ORDER BY p DESC LIMIT 1 OFFSET ?', [myRank - 2])
      : null;
    const top = await all(env, 'SELECT user_id, first_name, SUM(points) AS points FROM members WHERE points > 0 GROUP BY user_id ORDER BY points DESC LIMIT 5', []);
    return Response.json({
      ok: true,
      user: { id: userId, name: [user.first_name, user.last_name].filter(Boolean).join(' ') || 'صاحبنا' },
      groups: mine,
      points: myPoints,
      reputation: points?.rep || 0,
      rank: myRank,
      players: Math.max(Number(totalRow?.n || 0), myRank),
      next_points: ahead ? Number(ahead.p) : null,
      top: top.map((row) => ({ name: row.first_name || 'عضو', points: row.points, me: String(row.user_id) === String(userId) })),
      total_locks: mine.reduce((sum, g) => sum + (g.locks || 0), 0),
    });
  }

  const chatId = Number(body.chatId);
  if (!chatId) return Response.json({ ok: false, error: 'no_chat' }, { status: 400 });
  if (!(await isAdminOf(env, chatId, userId))) return Response.json({ ok: false, error: 'not_admin' }, { status: 403 });

  const settings = await getSettings(env, chatId);
  const row = await first(env, 'SELECT title FROM groups WHERE chat_id = ?', [chatId]);

  if (body.action === 'group') {
    const members = await memberCount(env, chatId);
    return Response.json({ ok: true, chatId, title: row?.title || String(chatId), settings: summary(settings), members });
  }

  if (body.action === 'toggle_lock') {
    const key = String(body.key || '');
    if (!(key in LOCK_LABELS)) return Response.json({ ok: false, error: 'bad_key' }, { status: 400 });
    settings.locks[key] = !settings.locks[key];
    await saveSettings(env, chatId, settings);
    return Response.json({ ok: true, settings: summary(settings), toast: `${LOCK_LABELS[key]} ${settings.locks[key] ? 'مقفول' : 'مفتوح'}` });
  }

  if (body.action === 'preset') {
    const preset = PRESETS[String(body.key || '')];
    if (!preset) return Response.json({ ok: false, error: 'bad_key' }, { status: 400 });
    settings.locks = { ...settings.locks, ...preset };
    await saveSettings(env, chatId, settings);
    return Response.json({ ok: true, settings: summary(settings), toast: 'ظبطت الحماية' });
  }

  if (body.action === 'toggle_feature') {
    const key = String(body.key || '');
    if (!settings[key] || typeof settings[key] !== 'object') return Response.json({ ok: false, error: 'bad_key' }, { status: 400 });
    settings[key].enabled = !settings[key].enabled;
    await saveSettings(env, chatId, settings);
    return Response.json({ ok: true, settings: summary(settings), toast: settings[key].enabled ? 'شغّلته' : 'قفلته' });
  }

  if (body.action === 'cycle_penalty') {
    const index = PENALTIES.indexOf(settings.penalty);
    settings.penalty = PENALTIES[(index + 1) % PENALTIES.length];
    await saveSettings(env, chatId, settings);
    return Response.json({ ok: true, settings: summary(settings), toast: `العقوبة: ${PENALTY_LABELS[settings.penalty]}` });
  }

  return Response.json({ ok: false, error: 'unknown_action' }, { status: 400 });
}

export const MINI_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Cyborg</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  :root{--bg:#08080a;--card:#121214;--line:#2a2418;--gold:#c9a64e;--gold-l:#f3dfa2;--text:#ede6d6;--muted:#9a8f79}
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  body{margin:0;color:var(--text);font-family:"Noto Kufi Arabic","Segoe UI",Tahoma,sans-serif;padding-bottom:76px;
    background:
      linear-gradient(180deg,#0e0d0b 0%,#0a0a0c 38%,#0a0a0c 100%),
      var(--bg);}
  .top{position:sticky;top:0;z-index:5;background:linear-gradient(180deg,#0d0d10,#08080a);border-bottom:1px solid var(--line);padding:14px 16px 12px;display:flex;align-items:center;gap:12px}
  .mark{width:42px;height:42px;border-radius:12px;border:1px solid var(--gold);display:grid;place-items:center;background:radial-gradient(circle at 30% 20%,#241d0e,#0c0c0e)}
  .mark svg{width:24px;height:24px}
  .who b{display:block;font-size:15px;color:var(--gold-l)}
  .who span{display:block;font-size:11px;color:var(--muted);margin-top:2px}
  main{padding:14px 14px 10px}
  .hero{position:relative;border:1px solid var(--line);border-radius:16px;padding:13px 16px 14px;background:linear-gradient(160deg,#171307,#0c0c0e);margin-bottom:14px;overflow:hidden}
  .hero::before{content:"";position:absolute;inset:0 0 auto 0;height:1px;background:linear-gradient(90deg,transparent,var(--gold),transparent);opacity:.7}
  .hero h1{margin:0 0 3px;font-size:19px;color:var(--gold-l)}
  .hero p{margin:0;font-size:12px;color:var(--muted);line-height:1.7}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .tile{border:1px solid var(--line);border-radius:14px;padding:14px 12px;background:var(--card);display:flex;flex-direction:column;gap:6px;min-height:96px;justify-content:space-between;cursor:pointer}
  .tile .n{font-size:22px;color:var(--gold-l);font-weight:700}
  .tile .t{font-size:12px;color:var(--muted)}
  .tile .i{font-size:18px}
  .row{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--card);margin-bottom:8px;cursor:pointer}
  .row .name{font-size:14px}
  .row .sub{font-size:11px;color:var(--muted);margin-top:3px}
  .chip{font-size:11px;color:var(--gold);border:1px solid var(--line);border-radius:999px;padding:4px 9px;background:#0f0e0a}
  .section{margin:16px 0 8px;font-size:12px;color:var(--muted);letter-spacing:.3px}
  .seg{display:flex;gap:8px;margin-bottom:10px}
  .seg button{flex:1;background:var(--card);border:1px solid var(--line);color:var(--text);border-radius:12px;padding:11px 6px;font-size:12px;font-family:inherit}
  .seg button.on{border-color:var(--gold);color:var(--gold-l);background:#161208}
  .sw{width:44px;height:26px;border-radius:999px;background:#2a2519;position:relative;flex:none;transition:.15s}
  .sw::after{content:"";position:absolute;top:3px;right:3px;width:20px;height:20px;border-radius:50%;background:#6d6250;transition:.15s}
  .sw.on{background:#3a2f14}
  .sw.on::after{right:21px;background:var(--gold)}
  .back{display:inline-flex;align-items:center;gap:6px;color:var(--gold);font-size:13px;margin:2px 0 12px;cursor:pointer}
  .row.me{border-color:var(--gold);background:#151107}
  .row.rank{cursor:default}
  .tail{height:88px}
  nav .ic svg{width:20px;height:20px;display:block}
  .empty{border:1px dashed var(--line);border-radius:14px;padding:22px 16px;text-align:center;color:var(--muted);font-size:12px;line-height:1.8}
  nav{position:fixed;inset:auto 0 0 0;display:flex;background:#0b0b0e;border-top:1px solid var(--line);padding:8px 6px 10px}
  nav button{flex:1;background:none;border:0;color:var(--muted);font-family:inherit;font-size:11px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px}
  nav button.on{color:var(--gold)}
  nav .ic{font-size:17px}
  .toast{position:fixed;bottom:88px;right:50%;transform:translateX(50%);background:#1b1710;border:1px solid var(--gold);color:var(--gold-l);font-size:12px;padding:9px 16px;border-radius:999px;opacity:0;transition:.2s;pointer-events:none}
  .toast.show{opacity:1}
</style>
</head>
<body>
<div class="top">
  <div class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="#c9a64e" stroke-width="1.6"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg></div>
  <div class="who"><b>سايبرج</b><span id="who">بوت جروبات مصري</span></div>
</div>
<main id="app"></main>
<nav>
  <button data-tab="home" class="on"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/></svg></span>الرئيسية</button>
  <button data-tab="groups"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6"/><path d="M17.5 14.8c2.1.6 3.5 2.4 3.5 5.2"/></svg></span>جروباتي</button>
  <button data-tab="points"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H5.5v1.5A3.5 3.5 0 0 0 9 10"/><path d="M16 5h2.5v1.5A3.5 3.5 0 0 1 15 10"/><path d="M12 13v4"/><path d="M8.5 20h7"/><path d="M10 20l.6-3h2.8l.6 3"/></svg></span>نقاطي</button>
  <button data-tab="games"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7.5 10.5v3"/><path d="M6 12h3"/><circle cx="16" cy="11" r="1"/><circle cx="18" cy="13.5" r="1"/></svg></span>الألعاب</button>
</nav>
<div class="toast" id="toast"></div>
<script>
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) { try { tg.ready(); tg.expand(); tg.setHeaderColor('#08080a'); tg.setBackgroundColor('#08080a'); } catch (e) {} }
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const state = { tab: 'home', data: null, group: null };

const DEMO_DATA = { ok:true, user:{ id:1, name:'محمد' },
  groups:[{chat_id:-100123,title:'احا',locks:3},{chat_id:-100124,title:'جروب المذاكرة',locks:1}],
  points:1240, reputation:18, rank:1, players:214, next_points:null,
  top:[{name:'محمد',points:1240,me:true},{name:'سارة',points:980},{name:'أحمد',points:745},{name:'منة',points:520}],
  total_locks:4 };
const DEMO_GROUP = { ok:true, title:'احا', members:128, settings:{
  preset:'light',
  locks:{links:true,forwards:false,mentions:false,words:true,flood:true,media:false,stickers:false,gifs:false,raid:false,fake:false},
  penalty:'mute', warn_limit:3, warn_action:'kick',
  features:{welcome:true,gate:true,whisper:true,games:true,points:true,quran:true,zakhrafa:false} } };

const LOCK_NAMES = { links:'الروابط', forwards:'التوجيه', mentions:'المنشن', words:'الكلام الوسخ', flood:'التكرار', media:'الصور والفيديو', stickers:'الملصقات', gifs:'المتحركة', raid:'درع الجروب', fake:'كشف التنكر' };
const FEATURE_NAMES = { welcome:'👋 الترحيب', gate:'🚪 بوابة الانضمام', whisper:'🤫 الهمسة', games:'🎮 الألعاب', points:'🏆 النقاط', quran:'📖 القرآن', zakhrafa:'✨ الزخرفة' };
const PEN = { delete:'مسح بس', warn:'إنذار', mute:'كتم', kick:'طرد', ban:'حظر' };
const GAMES = [['🪢','المشنقة','hangman'],['✊','حجر ورقة مقص','rps'],['🔢','خمّن الرقم','num'],['⚡','تحدي سريع','fast'],['❓','أسئلة ثقافية','quiz'],['🎲','لودو','ludo'],['🧱','دومينو','domino'],['🕵️','مافيا','mafia'],['🔑','كلمة السر','password'],['🎯','اوصف وخمن','describe']];

function el(html){ const t=document.createElement('template'); t.innerHTML=html.trim(); return t.content.firstElementChild; }
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),1400); }
function num(n){ return String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]); }

async function api(action, extra){
  if (DEMO) {
    if (action === 'me') return DEMO_DATA;
    if (action === 'group') return DEMO_GROUP;
    if (action === 'toggle_lock') { const s=DEMO_GROUP.settings; s.locks[extra.key]=!s.locks[extra.key]; return {ok:true,settings:s,toast:'تم'}; }
    if (action === 'toggle_feature') { const s=DEMO_GROUP.settings; s.features[extra.key]=!s.features[extra.key]; return {ok:true,settings:s,toast:'تم'}; }
    if (action === 'preset') { const s=DEMO_GROUP.settings; Object.keys(s.locks).forEach(k=>s.locks[k]=true); return {ok:true,settings:s,toast:'ظبطت الحماية'}; }
    if (action === 'cycle_penalty') { const s=DEMO_GROUP.settings; s.penalty='kick'; return {ok:true,settings:s,toast:'العقوبة: طرد'}; }
    return { ok:false };
  }
  const initData = tg ? tg.initData : '';
  const res = await fetch('/app/api', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify(Object.assign({ initData, action }, extra||{})) });
  return res.json();
}

function renderHome(){
  const d = state.data;
  const box = el('<div></div>');
  box.appendChild(el('<div class="hero"><h1>أهلاً ' + d.user.name + '</h1><p>جروباتك، نقاطك، والحماية — من مكان واحد.</p></div>'));
  const grid = el('<div class="grid"></div>');
  grid.appendChild(el('<div class="tile" data-go="groups"><span class="i">⚙️</span><span class="n">' + num(d.groups.length) + '</span><span class="t">جروب بتديره</span></div>'));
  grid.appendChild(el('<div class="tile" data-go="points"><span class="i">🏆</span><span class="n">' + num(d.points) + '</span><span class="t">نقطة ليك</span></div>'));
  grid.appendChild(el('<div class="tile" data-go="games"><span class="i">🎮</span><span class="n">' + num(GAMES.length) + '</span><span class="t">لعبة</span></div>'));
  grid.appendChild(el('<div class="tile" data-go="groups"><span class="i">🛡</span><span class="n">' + num(d.total_locks) + '</span><span class="t">قفل شغال</span></div>'));
  box.appendChild(grid);
  if (d.top && d.top.length) {
    box.appendChild(el('<div class="section">أول ' + num(Math.min(3, d.top.length)) + ' في النقط</div>'));
    d.top.slice(0, 3).forEach((row, i) => box.appendChild(el('<div class="row"><div><div class="name">' + num(i + 1) + '. ' + row.name + '</div></div><span class="chip">' + num(row.points) + ' نقطة</span></div>')));
  }
  box.querySelectorAll('[data-go]').forEach(n => n.onclick = () => setTab(n.dataset.go));
  document.getElementById('app').replaceChildren(box);
}

function renderGroups(){
  const d = state.data;
  const box = el('<div></div>');
  if (!d.groups.length) {
    box.appendChild(el('<div class="empty">لسه مفيش جروب بتديره.<br>ضيف البوت في جروبك وارفعني مشرف، وهتلاقيه هنا.</div>'));
  } else {
    box.appendChild(el('<div class="section">اختار جروب عشان تظبطه</div>'));
    d.groups.forEach(g => {
      const row = el('<div class="row"><div><div class="name">' + g.title + '</div><div class="sub">الحماية شغالة · ' + num(g.locks) + ' أقفال</div></div><span class="chip">ظبط</span></div>');
      row.onclick = () => openGroup(g.chat_id);
      box.appendChild(row);
    });
  }
  document.getElementById('app').replaceChildren(box);
}

async function openGroup(chatId){
  state.group = await api('group', { chatId });
  state.group.chat_id = chatId;
  state.tab = 'group';
  renderGroup();
  paintNav();
}

function renderGroup(){
  const g = state.group;
  const box = el('<div></div>');
  const back = el('<div class="back">‹ رجوع لجروباتي</div>');
  back.onclick = () => setTab('groups');
  box.appendChild(back);
  box.appendChild(el('<div class="hero"><h1>' + g.title + '</h1><p>' + (g.members == null ? '—' : num(g.members)) + ' عضو · العقوبة الحالية: ' + (PEN[g.settings.penalty] || 'مسح') + '</p></div>'));
  box.appendChild(el('<div class="section">حماية جاهزة</div>'));
  const active = g.settings.preset || '';
  const seg = el('<div class="seg"><button data-preset="light" class="' + (active === 'light' ? 'on' : '') + '">خفيفة</button><button data-preset="medium" class="' + (active === 'medium' ? 'on' : '') + '">متوسطة</button><button data-preset="strong" class="' + (active === 'strong' ? 'on' : '') + '">قوية</button></div>');
  seg.querySelectorAll('[data-preset]').forEach(b => b.onclick = async () => { const r = await api('preset', { chatId: g.chat_id, key: b.dataset.preset }); if (r.ok) { g.settings = r.settings; renderGroup(); toast(r.toast || 'تم'); } });
  box.appendChild(seg);
  box.appendChild(el('<div class="section">الأقفال</div>'));
  Object.keys(LOCK_NAMES).forEach(key => {
    const on = g.settings.locks[key];
    const row = el('<div class="row"><div><div class="name">' + LOCK_NAMES[key] + '</div><div class="sub">' + (on ? 'مقفول' : 'مفتوح') + '</div></div><div class="sw ' + (on ? 'on' : '') + '"></div></div>');
    row.onclick = async () => { const r = await api('toggle_lock', { chatId: g.chat_id, key }); if (r.ok) { g.settings = r.settings; renderGroup(); toast(r.toast || 'تم'); } };
    box.appendChild(row);
  });
  box.appendChild(el('<div class="section">المميزات</div>'));
  Object.keys(FEATURE_NAMES).forEach(key => {
    const on = g.settings.features[key];
    const row = el('<div class="row"><div><div class="name">' + FEATURE_NAMES[key] + '</div></div><div class="sw ' + (on ? 'on' : '') + '"></div></div>');
    row.onclick = async () => { const r = await api('toggle_feature', { chatId: g.chat_id, key }); if (r.ok) { g.settings = r.settings; renderGroup(); toast(r.toast || 'تم'); } };
    box.appendChild(row);
  });
  box.appendChild(el('<div class="section">العقوبة</div>'));
  const pen = el('<div class="row"><div><div class="name">' + (PEN[g.settings.penalty] || 'مسح') + '</div><div class="sub">دوس «تغيير» تلف بين الخيارات</div></div><span class="chip">تغيير</span></div>');
  pen.onclick = async () => { const r = await api('cycle_penalty', { chatId: g.chat_id }); if (r.ok) { g.settings = r.settings; renderGroup(); toast(r.toast || 'تم'); } };
  box.appendChild(pen);
  box.appendChild(el('<div class="tail"></div>'));
  document.getElementById('app').replaceChildren(box);
}

function renderPoints(){
  const d = state.data;
  const box = el('<div></div>');
  const gap = d.next_points == null ? null : Math.max(0, Number(d.next_points) - Number(d.points) + 1);
  box.appendChild(el('<div class="hero"><h1>' + num(d.points) + ' نقطة</h1><p>سمعتك ' + num(d.reputation) + ' · النقط بتتجمع من الألعاب والدردشة.</p></div>'));
  if (!d.points) {
    box.appendChild(el('<div class="row rank"><div><div class="name">لسه معندكش نقط</div><div class="sub">العب في جروبك أو اتكلم، وأنا هحسبلك.</div></div></div>'));
  } else {
    box.appendChild(el('<div class="row rank"><div><div class="name">ترتيبك ' + num(d.rank || 1) + ' من ' + num(d.players || 0) + ' لاعب</div><div class="sub">' + (gap == null ? 'إنت الأول في النقط' : 'فاضلك ' + num(gap) + ' نقطة تعدي اللي قبلك') + '</div></div><span class="chip">' + num(d.rank || 1) + '</span></div>'));
  }
  box.appendChild(el('<div class="section">أول ' + num(Math.min(5, d.top.length || 0)) + ' في النقط</div>'));
  if (!d.top.length) box.appendChild(el('<div class="empty">لسه مفيش نقط. اتكلم في جروبك وأنا هحسب.</div>'));
  d.top.forEach((row, i) => box.appendChild(el('<div class="row' + (row.me ? ' me' : '') + '"><div><div class="name">' + num(i+1) + '. ' + row.name + (row.me ? ' (إنت)' : '') + '</div></div><span class="chip">' + num(row.points) + ' نقطة</span></div>')));
  document.getElementById('app').replaceChildren(box);
}

function renderGames(){
  const box = el('<div></div>');
  box.appendChild(el('<div class="hero"><h1>الألعاب</h1><p>اختار لعبة وأنا أفتحهالك في الجروب. كل لعبة بنقاط.</p></div>'));
  const grid = el('<div class="grid"></div>');
  GAMES.forEach(g => {
    const tile = el('<div class="tile"><span class="i">' + g[0] + '</span><span class="t">' + g[1] + '</span></div>');
    tile.onclick = () => { const url = 'https://t.me/HamyGroupBot?start=' + g[2]; if (tg && tg.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank'); };
    grid.appendChild(tile);
  });
  box.appendChild(grid);
  document.getElementById('app').replaceChildren(box);
}

function paintNav(){
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab || (state.tab === 'group' && b.dataset.tab === 'groups')));
}

function setTab(tab){
  state.tab = tab;
  if (tab === 'home') renderHome();
  else if (tab === 'groups') renderGroups();
  else if (tab === 'points') renderPoints();
  else if (tab === 'games') renderGames();
  paintNav();
}

document.querySelectorAll('nav button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

(async function start(){
  state.data = DEMO ? DEMO_DATA : await api('me');
  if (!state.data || !state.data.ok) {
    document.getElementById('app').innerHTML = '<div class="empty">افتح الواجهة من جوه تيليجرام — من زرار «الواجهة» في البوت.</div>';
    return;
  }
  document.getElementById('who').textContent = state.data.user.name;
  const hash = (location.hash || '').replace('#','');
  if (DEMO && hash === 'group') { await openGroup(-100123); return; }
  setTab(['home','groups','points','games'].includes(hash) ? hash : 'home');
})();
</script>
</body>
</html>`;
