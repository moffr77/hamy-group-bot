// فحص دخان للأوامر: بيسأل البوت عن كل أمر في جروب الاختبار ويقول مين رد ومين سكت.
// القراءة من /diag (مفيش رسالة بتطلع لأي جروب حقيقي)، والمفتاح من البيئة:
//
//   DIAG_KEY=... node scripts/smoke-commands.mjs
//   DIAG_KEY=... node scripts/smoke-commands.mjs "كت" "مشاهير"
//
// الخروج بكود ١ لو أي أمر ماردش خالص.
const BASE = process.env.BOT_BASE || 'https://hamy-group-bot.moffr77.workers.dev';
const KEY = process.env.DIAG_KEY || '';
const OWNER = process.env.SMOKE_AS || '8368500979';

// أوامر الأعضاء الأساسية. الألعاب بتفتح وتقفل بالغاء بين كل واحد.
const DEFAULT_COMMANDS = [
  'كلمه اليوم', 'المشنقه', 'فزوره', 'معاني', 'دين', 'المربعات',
  'المليون', 'تحدي المعلومات', 'لو خيروك', 'كت', 'الختمه', 'نقاطي', 'الالعاب',
];

if (!KEY) {
  console.error('محتاج DIAG_KEY في البيئة');
  process.exit(2);
}

const list = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_COMMANDS;

async function ask(text) {
  const url = `${BASE}/diag?key=${encodeURIComponent(KEY)}&pgrp=${encodeURIComponent(text)}&as=${OWNER}&awaitbg=1`;
  const res = await fetch(url).then((r) => r.json()).catch((e) => ({ error: String(e) }));
  const calls = res.calls || [];
  return { calls, error: res.error || null, ms: res.total_ms ?? null, first: calls[0]?.text || null };
}

let bad = 0;
for (const cmd of list) {
  // eslint-disable-next-line no-await-in-loop
  await ask('الغاء');
  // eslint-disable-next-line no-await-in-loop
  const out = await ask(cmd);
  const ok = out.calls.length > 0 && !out.error;
  if (!ok) bad += 1;
  const head = String(out.first || '').replace(/\s+/g, ' ').slice(0, 60);
  console.log(`${ok ? '✔' : '✘'} ${cmd} — ${out.calls.length} نداء · ${out.ms ?? '?'}ms${head ? ` · ${head}` : ''}${out.error ? ` · خطأ: ${out.error}` : ''}`);
}

console.log(bad ? `\n${bad} أمر ماردش` : '\nكل الأوامر ردّت');
process.exit(bad ? 1 : 0);
