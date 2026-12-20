import test from 'node:test';
import assert from 'node:assert/strict';

import { CARD, GROUP_WELCOME, groupsCard, bannerBytes } from '../src/cards.js';
import { MENU, menuRoutes, privateKeyboard } from '../src/features.js';
import { menuKey } from '../src/text.js';

const KINDS = ['main', 'add', 'games', 'whisper', 'confess', 'protect', 'points', 'all', 'how', 'about'];

test('كل كارت: كابشن تحت حد تيليجرام 1024، وأزرار سليمة', () => {
  for (const kind of KINDS) {
    const card = CARD[kind]();
    assert.ok(card.caption.length <= 1024, kind + ' caption ' + card.caption.length);
    assert.ok(card.caption.includes('<b>'), kind + ' has bold formatting');
    assert.ok(Array.isArray(card.buttons) && card.buttons.length, kind + ' has buttons');
    for (const row of card.buttons) {
      assert.ok(row.length <= 3, kind + ' row is not too wide');
      for (const b of row) {
        assert.ok(b.text.length <= 64, kind + ' button text');
        if (b.callback_data) assert.ok(b.callback_data.length <= 64, kind + ' callback data');
        assert.ok(b.callback_data || b.url || b.web_app, kind + ' button does something');
      }
    }
  }
});

test('كارت الترحيب في الجروب فيه الاعدادات والألعاب', () => {
  const card = GROUP_WELCOME('جروب المذاكرة');
  assert.ok(card.caption.length <= 1024);
  assert.match(card.caption, /جروب المذاكرة/);
  const callbacks = card.buttons.flat().map((b) => b.callback_data);
  assert.ok(callbacks.includes('g:panel'));
  assert.ok(callbacks.includes('c:games'));
});

test('كارت جروباتي: زرار لكل جروب + ضيفني + رجوع', () => {
  const card = groupsCard([{ chat_id: -100123, title: 'احا' }]);
  assert.equal(card.buttons[0][0].callback_data, 'dg:-100123');
  assert.match(card.buttons.at(-1)[0].text, /رجوع/);
  assert.match(card.buttons[0][0].text, /احا/);
});

test('menuKey يشيل الإيموجي ويوحّد الحروف', () => {
  assert.equal(menuKey(MENU.groups), menuKey('جروباتي'));
  assert.equal(menuKey(MENU.all), 'كل المميزات');
  assert.equal(menuKey('🛡 الحماية'), 'الحمايه');
  assert.equal(menuKey('/start'), 'start');
});

test('مفيش كيبورد تحت الشات: القايمة إنلاين بس، والكيبورد القديم بيتمسح', () => {
  // القايمة بقت إنلاين زي الأصل، فبنبعت remove_keyboard لأي حد عنده الكيبورد القديم.
  assert.deepEqual(privateKeyboard(), { remove_keyboard: true });
  const routes = menuRoutes();
  for (const label of [MENU.home, MENU.games, MENU.points, MENU.groups, MENU.all, MENU.panel]) {
    assert.ok(routes.has(menuKey(label)), label + ' has a route');
  }
  assert.equal(routes.get(menuKey(MENU.home)), 'home');
  assert.equal(routes.get(menuKey(MENU.groups)), 'groups');
  assert.equal(routes.get(menuKey(MENU.all)), 'all');
  assert.equal(routes.get(menuKey(MENU.panel)), 'panel');
});

test('بانر كل قسم موجود كصورة PNG', () => {
  for (const kind of ['main', 'protect', 'settings', 'games', 'points', 'whisper', 'confess']) {
    const bytes = bannerBytes(kind);
    assert.ok(bytes.length > 1000, kind + ' banner has bytes');
    assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], kind + ' is a PNG');
  }
});
