// حارس الشكل: أي قايمة من غير «رجوع»، أو أي زرار من غير اسم عربي، أو أي كارت فيه جدار نص،
// أو أي حاجة محتاجة أكتر من ضغطتين — الاختبار ده بيفشل.
import test from 'node:test';
import assert from 'node:assert/strict';

import { CARD, groupsCard } from '../src/cards.js';
import { dashboardCaption, dashboardKeyboard, groupCaption, groupKeyboard } from '../src/panel.js';
import { menuText, surahKeyboard } from '../src/quran.js';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN_DIGITS = /[0-9]/;
const ROOT = 'main';
const BACK_WORD = 'رجوع';

const settings = {
  locks: { links: true, forwards: false, words: true },
  penalty: 'mute',
  warn_limit: 3,
  warn_action: 'kick',
  welcome: { enabled: true },
  whisper: { enabled: false },
  games: { enabled: true },
  points: { enabled: true },
  quran: { enabled: true },
  zakhrafa: { enabled: true },
  gate: { enabled: false },
  tags: { min_role: 'creator' },
};

const groups = [
  { chat_id: -100123, title: 'جروب المذاكرة' },
  { chat_id: -100124, title: 'جروب تاني خالص' },
];

/** كل قايمة في البوت — أي قايمة جديدة لازم تتضاف هنا، والحارس هيمشي عليها. */
export function menus() {
  const list = Object.keys(CARD).map((kind) => ({ name: 'c:' + kind, card: CARD[kind]() }));
  list.push({ name: 'groups', card: groupsCard(groups) });
  list.push({ name: 'groups-empty', card: groupsCard([]) });
  list.push({
    name: 'dashboard',
    card: {
      caption: dashboardCaption({ groups, statuses: { [-100123]: { locks: 3 } }, page: 0, cap: 75 }),
      buttons: dashboardKeyboard(groups, 0),
    },
  });
  for (const tab of ['home', 'locks', 'punish', 'features', 'stats']) {
    list.push({
      name: 'panel:' + tab,
      card: {
        caption: groupCaption({ title: 'جروب المذاكرة', chatId: -100123, settings, stats: { members: 12, warnings: 2, mutes: 1, whispers: 4, top: [{ first_name: 'سارة', points: 12 }] }, tab }),
        buttons: groupKeyboard(-100123, settings, tab),
      },
    });
  }
  for (let page = 0; page < 12; page += 1) {
    list.push({ name: 'quran:' + page, card: { caption: menuText(page), buttons: surahKeyboard(page).inline_keyboard } });
  }
  return list;
}

function rows(card) {
  return Array.isArray(card.buttons) ? card.buttons : [];
}

function buttons(card) {
  return rows(card).flat();
}

test('كل قايمة آخر صف فيها «رجوع» — ماعدا القايمة الرئيسية هي الجذر', () => {
  const bad = [];
  for (const menu of menus()) {
    const last = rows(menu.card).at(-1) || [];
    const hasBack = last.some((b) => String(b.text || '').includes(BACK_WORD));
    if (menu.name === 'c:' + ROOT) {
      if (hasBack) bad.push('القايمة الرئيسية فيها رجوع لنفسها');
      if (!last.some((b) => String(b.text || '').includes('اقفل'))) bad.push('القايمة الرئيسية من غير «اقفل»');
      continue;
    }
    if (!hasBack) bad.push(menu.name + ' من غير «رجوع» في آخر صف');
    for (const b of last) {
      if (String(b.text || '').includes(BACK_WORD) && !b.callback_data) bad.push(menu.name + ': زرار الرجوع من غير مسار');
    }
  }
  assert.deepEqual(bad, [], 'قوايم مكسورة: ' + bad.join(' | '));
});

test('كل زرار اسمه عربي واضح، من غير أرقام لاتيني، وباين بيعمل إيه', () => {
  const bad = [];
  for (const menu of menus()) {
    for (const b of buttons(menu.card)) {
      const text = String(b.text || '');
      if (!ARABIC.test(text)) bad.push(menu.name + ': «' + text + '» من غير حروف عربية');
      if (LATIN_DIGITS.test(text)) bad.push(menu.name + ': «' + text + '» فيه أرقام لاتيني');
      if (text.length > 40) bad.push(menu.name + ': «' + text + '» أطول من ٤٠ حرف');
      if (!b.callback_data && !b.url && !b.web_app) bad.push(menu.name + ': «' + text + '» مش بيعمل حاجة');
      if (b.url && !String(b.url).startsWith('https://')) bad.push(menu.name + ': «' + text + '» لينك مش آمن');
    }
  }
  assert.deepEqual(bad, [], 'أزرار مكسورة: ' + bad.join(' | '));
});

test('اتنين في السطر، ومفيش زرار مكرر في نفس القايمة', () => {
  const bad = [];
  for (const menu of menus()) {
    const seen = new Set();
    for (const row of rows(menu.card)) {
      if (row.length > 2) bad.push(menu.name + ': صف فيه ' + row.length + ' أزرار');
      for (const b of row) {
        const key = b.callback_data || b.url || (b.web_app && b.web_app.url);
        if (seen.has(key)) bad.push(menu.name + ': «' + b.text + '» مكرر');
        seen.add(key);
      }
    }
  }
  assert.deepEqual(bad, [], 'صفوف مكسورة: ' + bad.join(' | '));
});

test('مفيش جدار نص: هيدر + سطر حالة + ٣ سطور كحد أقصى + فوتر', () => {
  const bad = [];
  for (const menu of menus()) {
    const caption = String(menu.card.caption || '');
    const lines = caption.split('\n');
    if (!/<b>/.test(caption)) bad.push(menu.name + ': من غير عنوان');
    if (!/^.*<b>/.test(lines[0])) bad.push(menu.name + ': أول سطر مش عنوان');
    if (!/^<i>.*<\/i>$/.test(lines[1] || '')) bad.push(menu.name + ': سطر الحالة مش موجود');
    if (lines.length > 8) bad.push(menu.name + ': ' + lines.length + ' سطر');
    const body = lines.slice(2).filter((line) => line && !line.startsWith('━') && !line.startsWith('↳'));
    if (body.length > 3) bad.push(menu.name + ': الجسم ' + body.length + ' سطور');
    for (const line of lines) {
      // على شاشة ٣٩٠ بكسل السطر الطويل بيلف ويكسر الشكل، فنسيبه قصير.
      const plain = line.replace(/<[^>]+>/g, '');
      if (plain.length > 46) bad.push(menu.name + ': سطر طويل (' + plain.length + ') «' + plain.slice(0, 30) + '…»');
    }
  }
  assert.deepEqual(bad, [], 'كروت مكسورة: ' + bad.join(' | '));
});

test('كل قسم في البوت بيوصل من القايمة الرئيسية في ضغطتين', () => {
  const map = new Map();
  for (const kind of Object.keys(CARD)) map.set('c:' + kind, CARD[kind]());
  map.set('c:groups', groupsCard(groups));
  map.set('c:quran', { caption: menuText(0), buttons: surahKeyboard(0).inline_keyboard });
  map.set('p:dash:0', {
    caption: dashboardCaption({ groups, statuses: {}, page: 0, cap: 75 }),
    buttons: dashboardKeyboard(groups, 0),
  });

  const depth = new Map([['c:' + ROOT, 0]]);
  const queue = ['c:' + ROOT];
  const actions = [];
  while (queue.length) {
    const key = queue.shift();
    const card = map.get(key);
    if (!card) continue;
    for (const b of buttons(card)) {
      const next = b.callback_data;
      if (!next) continue;
      if (map.has(next)) {
        if (!depth.has(next)) {
          depth.set(next, depth.get(key) + 1);
          queue.push(next);
        }
      } else {
        actions.push({ from: key, to: next, text: b.text, depth: depth.get(key) + 1 });
      }
    }
  }

  const tooDeep = actions.filter((a) => a.depth > 2 && !a.to.startsWith('p:'));
  assert.deepEqual(tooDeep.map((a) => a.text + ' (' + a.depth + ')'), [], 'أزرار محتاجة أكتر من ضغطتين');
  const topLevel = ['main', 'games', 'quran', 'protect', 'points', 'whisper', 'confess', 'all', 'about', 'groups', 'panel'];
  for (const kind of Object.keys(CARD)) {
    assert.ok(depth.has('c:' + kind), 'القسم c:' + kind + ' مش موصول من القايمة الرئيسية');
    assert.ok(depth.get('c:' + kind) <= 2, 'القسم c:' + kind + ' محتاج أكتر من ضغطتين');
    if (topLevel.includes(kind)) {
      assert.ok(depth.get('c:' + kind) <= 1, 'القسم الرئيسي c:' + kind + ' لازم يكون في ضغطة واحدة');
    }
  }
  assert.ok(depth.get('c:quran') <= 1, 'القرآن لازم يكون في ضغطة من القايمة');
  assert.ok(depth.get('c:groups') <= 1, 'جروباتي لازم تكون في ضغطة');
  assert.ok(depth.has('c:groups'), 'جروباتي مش موصولة');
  assert.ok(depth.get('p:dash:0') <= 1, 'لوحة التحكم مش في ضغطة');
});
