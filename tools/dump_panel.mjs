import fs from 'node:fs';
import { dashboardCaption, dashboardKeyboard, groupCaption, groupKeyboard } from '../src/panel.js';
import { defaultSettings } from '../src/store.js';

const settings = defaultSettings();
settings.locks.links = true;
settings.locks.words = true;
settings.locks.raid = true;
settings.welcome.enabled = true;
settings.penalty = 'mute';
settings.warn_limit = 3;
settings.warn_action = 'kick';

const groups = [
  { chat_id: -1005763170680, title: 'احا' },
  { chat_id: -1001111111111, title: 'جروب المذاكرة' },
  { chat_id: -1002222222222, title: 'جروب الصحاب' },
];
const statuses = {
  [-1005763170680]: { locks: 3, penalty: 'mute', welcome: true },
  [-1001111111111]: { locks: 5, penalty: 'delete', welcome: false },
  [-1002222222222]: { locks: 0, penalty: 'warn', welcome: true },
};
const stats = { members: 148, active_week: 63, warnings: 12, mutes: 2, whispers: 31, actions: 57, top: [
  { first_name: 'سارة', points: 240 },
  { first_name: 'ميسي', points: 180 },
  { first_name: 'عمر', points: 95 },
] };

const flat = (rows) => rows.map((r) => r.map((b) => b.text));
const out = {
  dashboard: {
    caption: dashboardCaption({ groups, statuses, page: 0, cap: 70 }),
    buttons: flat(dashboardKeyboard(groups, 0)),
  },
  group_home: {
    caption: groupCaption({ title: 'احا', chatId: -1005763170680, settings, stats, tab: 'home' }),
    buttons: flat(groupKeyboard(-1005763170680, settings, 'home')),
  },
  group_locks: {
    caption: groupCaption({ title: 'احا', chatId: -1005763170680, settings, stats, tab: 'locks' }),
    buttons: flat(groupKeyboard(-1005763170680, settings, 'locks')),
  },
  group_stats: {
    caption: groupCaption({ title: 'احا', chatId: -1005763170680, settings, stats, tab: 'stats' }),
    buttons: flat(groupKeyboard(-1005763170680, settings, 'stats')),
  },
};
fs.writeFileSync('/tmp/panel-captions.json', JSON.stringify(out, null, 1));
console.log('ok', Object.keys(out));
