import test from 'node:test';
import assert from 'node:assert/strict';

import { CARD, GROUP_WELCOME, PRIVATE_QUICK, groupsCard } from '../src/cards.js';
import { HELP_TEXT } from '../src/features.js';
import { dashboardCaption, groupCaption } from '../src/panel.js';
import { menuText } from '../src/quran.js';
import { ZAKHRAFA_HELP } from '../src/zakhrafa.js';
import { V } from '../src/voice.js';
import { defaultSettings } from '../src/store.js';

/** يشيل الأجزاء اللي مسموح فيها لاتيني: الأكواد (معرفات) واللينكات. */
function strip(text) {
  return String(text)
    .replace(/<code>[\s\S]*?<\/code>/g, '')
    .replace(/https?:\/\/\S+/g, '');
}

function latinDigits(text) {
  return (strip(text).match(/[0-9]/g) || []).length;
}

const settings = defaultSettings();
settings.locks.links = true;
settings.welcome.enabled = true;

const samples = {
  'كارت البداية': CARD.main().caption,
  'كارت الإضافة': CARD.add().caption,
  'كارت الألعاب': CARD.games().caption,
  'كارت الترحيب': GROUP_WELCOME('جروب').caption,
  'كارت جروباتي': groupsCard([{ chat_id: -100, title: 'جروب' }]).caption,
  'كارت جروباتي فاضي': groupsCard([]).caption,
  'الكيبورد السريع': PRIVATE_QUICK.caption,
  'كل المميزات': HELP_TEXT,
  'لوحة التحكم': dashboardCaption({ groups: [{ chat_id: -100, title: 'جروب' }], statuses: { '-100': { locks: 3, penalty: 'mute', welcome: true } }, page: 0, cap: 70 }),
  'كارت الجروب': groupCaption({ title: 'جروب', chatId: -100, settings, stats: { members: 5, warnings: 1, mutes: 2, top: [{ first_name: 'سارة', points: 12 }] }, tab: 'home' }),
  'إحصاءات الجروب': groupCaption({ title: 'جروب', chatId: -100, settings, stats: { members: 5, warnings: 1, mutes: 2, top: [{ first_name: 'سارة', points: 12 }] }, tab: 'stats' }),
  'قايمة السور': menuText(0),
  'الزخرفة': ZAKHRAFA_HELP,
  'رسالة الإنذار': V.warnGiven('سارة', 2, 3),
  'رسالة العقوبة': V.warnLimit(3, 'طرد'),
};

// القاعدة اتغيّرت بطلب المستخدم: الأرقام بقت لاتينية في كل النصوص (5 مش ٥).
test('كل نص بيوصل للمستخدم فيه أرقام لاتينية بس', () => {
  const bad = [];
  for (const [name, text] of Object.entries(samples)) {
    const arabic = strip(text).match(/[٠-٩]+/g);
    if (arabic) bad.push(name + ' → ' + arabic.join(','));
  }
  assert.deepEqual(bad, [], 'نصوص فيها أرقام عربي-هندي: ' + bad.join(' | '));
});
