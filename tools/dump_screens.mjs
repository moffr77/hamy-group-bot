// يطلّع الكروت كـJSON عشان أداة المعاينة ترسمها على مقاس موبايل.
import fs from 'node:fs';
import { CARD, groupsCard } from '../src/cards.js';
import { menuText, surahKeyboard } from '../src/quran.js';
import { dashboardCaption, dashboardKeyboard, groupCaption, groupKeyboard } from '../src/panel.js';

const settings = {
  locks: { links: true, forwards: false, mentions: false, words: true, flood: true, media: false, stickers: false, gifs: false, raid: false, fake: false },
  penalty: 'mute',
  warn_limit: 3,
  warn_action: 'kick',
  welcome: { enabled: true },
  whisper: { enabled: true },
  games: { enabled: true },
  points: { enabled: true },
  quran: { enabled: true },
  zakhrafa: { enabled: true },
  gate: { enabled: true },
  tags: { min_role: 'creator' },
};

const groups = [
  { chat_id: -100123, title: 'احا' },
  { chat_id: -100124, title: 'جروب المذاكرة' },
];
const stats = { members: 128, active_week: 41, warnings: 6, mutes: 2, whispers: 9, actions: 14, top: [{ first_name: 'سارة', points: 320 }, { first_name: 'أحمد', points: 275 }] };

const main = CARD.main();
const games = CARD.games();
const protect = CARD.protect();
const points = CARD.points();
const groupsCardOut = groupsCard(groups);

const screens = [
  { id: 'main', banner: main.banner || 'main', caption: main.caption, buttons: main.buttons, label: 'القايمة الرئيسية' },
  { id: 'games', banner: games.banner || 'games', caption: games.caption, buttons: games.buttons, label: 'الألعاب' },
  { id: 'protect', banner: protect.banner || 'protect', caption: protect.caption, buttons: protect.buttons, label: 'الحماية' },
  { id: 'quran', banner: 'quran', caption: menuText(0), buttons: surahKeyboard(0).inline_keyboard, label: 'القرآن' },
  { id: 'points', banner: points.banner || 'points', caption: points.caption, buttons: points.buttons, label: 'النقط' },
  { id: 'groups', banner: groupsCardOut.banner || 'settings', caption: groupsCardOut.caption, buttons: groupsCardOut.buttons, label: 'جروباتي' },
  { id: 'dashboard', banner: 'settings', caption: dashboardCaption({ groups, statuses: { [-100123]: { locks: 3 }, [-100124]: { locks: 1 } }, page: 0, cap: 75 }), buttons: dashboardKeyboard(groups, 0), label: 'لوحة التحكم' },
  { id: 'panel', banner: 'settings', caption: groupCaption({ title: 'احا', chatId: -100123, settings, stats, tab: 'home' }), buttons: groupKeyboard(-100123, settings, 'home'), label: 'لوحة الجروب' },
];

fs.writeFileSync(process.argv[2] || '/tmp/screens.json', JSON.stringify(screens, null, 1));
console.log('screens', screens.length, '->', process.argv[2]);
