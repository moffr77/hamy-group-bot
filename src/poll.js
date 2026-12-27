// استفتاء حقيقي في تيليجرام (poll / quiz) من رسالة واحدة:
//   تصويت السؤال؟ | خيار | خيار
//   كويز السؤال؟ | خيار | خيار*
// النجمة بتحدد الإجابة الصح — من غيرها البوت مش هيخمّن.
import { normalise } from './text.js';

export const POLL_USAGE =
  'اكتب الاستفتاء كده:\n'
  + '«تصويت السؤال؟ | خيار | خيار»\n'
  + 'وللكويز: «كويز السؤال؟ | خيار | الإجابة الصح*» — حطّ * جنب الإجابة الصح.';

const MAX_QUESTION = 255;
const MAX_OPTION = 100;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

/** بيقرا الأمر من نص الرسالة. بيرجع null لو مش استفتاء، أو { error } لو الصيغة غلط. */
export function parsePoll(text) {
  const original = String(text || '').trim();
  const firstSpace = original.search(/\s/);
  const head = normalise(firstSpace === -1 ? original : original.slice(0, firstSpace));
  const kind = head === 'تصويت' ? 'poll' : head === 'كويز' ? 'quiz' : null;
  if (!kind) return null;

  const body = firstSpace === -1 ? '' : original.slice(firstSpace + 1).trim();
  // 2026-12-27 · «كويز» لوحدها = ابدأ لعبة الكويز، مش استفتاء ناقص.
  // الاستفتاء محتاج سؤال واختيارات، فمن غيرهم الكلمة بتعدّي للعبة.
  if (!body) return kind === 'quiz' ? null : { error: POLL_USAGE };

  const parts = body.split(/[|｜]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < MIN_OPTIONS + 1) return { error: POLL_USAGE };

  const question = parts[0].slice(0, MAX_QUESTION);
  let options = parts.slice(1, MAX_OPTIONS + 1).map((o) => o.replace(/\*+\s*$/, '').slice(0, MAX_OPTION));

  let correct = -1;
  if (kind === 'quiz') {
    const marked = parts.slice(1, MAX_OPTIONS + 1).findIndex((o) => /\*\s*$/.test(o));
    if (marked === -1) {
      return { error: 'للكويز لازم تحدد الإجابة الصح بـ * في آخرها، مثلاً:\n«كويز ٢+٢ كام؟ | ٤* | ٥ | ٦»' };
    }
    correct = marked;
  }

  // تيليجرام بيرفض خيارات مكررة
  const seen = new Set();
  options = options.filter((o) => {
    const key = o.toLowerCase();
    if (!o || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (options.length < MIN_OPTIONS) return { error: 'محتاج خيارين مختلفين على الأقل.' };
  if (kind === 'quiz' && correct >= options.length) correct = -1;
  if (kind === 'quiz' && correct === -1) return { error: 'الإجابة الصح اتلغت لأنها مكررة. اكتب الخيارات مختلفة.' };

  return { kind, question, options, correct };
}
