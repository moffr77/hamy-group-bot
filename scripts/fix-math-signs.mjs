// إصلاح علامات الحساب في بنك الأسئلة: بنكتب العملية بكلمة بدل الرمز،
// لأن الرمز بين رقمين في نص عربي بيتقلب في العرض (RTL) فالعضو يقرا السؤال بالعكس.
// السكربت بياخد نسخة من الملف قبل التعديل، وبيطبع اللي اتغيّر.
import fs from 'node:fs';

const file = new URL('../src/bank-data.js', import.meta.url);
const backupPath = process.env.BACKUP || '/tmp/bank-data.before.js';

const src = fs.readFileSync(file, 'utf8');
const before = {
  plus: (src.match(/ \+ /g) || []).length,
  times: (src.match(/ × /g) || []).length,
  minus: (src.match(/ − /g) || []).length,
  divide: (src.match(/ ÷ /g) || []).length,
  questionRows: (src.match(/^ {4}\["(?:ما ناتج|كام )/gm) || []).length,
};

const out = src
  .replace(/ \+ /g, ' زائد ')
  .replace(/ × /g, ' في ')
  .replace(/ − /g, ' ناقص ')
  .replace(/ ÷ /g, ' على ');

if (out === src) {
  console.log('مفيش حاجة تتغير.');
  process.exit(0);
}

fs.writeFileSync(backupPath, src);
fs.writeFileSync(file, out);

const after = {
  plus: (out.match(/ \+ /g) || []).length,
  times: (out.match(/ × /g) || []).length,
  minus: (out.match(/ − /g) || []).length,
  divide: (out.match(/ ÷ /g) || []).length,
  questionRows: (out.match(/^ {4}\["(?:ما ناتج|كام )/gm) || []).length,
};

console.log(JSON.stringify({ backup: backupPath, before, after, sameQuestionCount: before.questionRows === after.questionRows }, null, 2));
