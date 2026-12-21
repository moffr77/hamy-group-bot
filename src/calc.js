// حاسبة آمنة: مفيش eval خالص — محلّل تعبيرات صغير.
// «احسب 25*4+10» · «احسب (12+8)/4» · «احسب 15% من 200»
import { toLatinNumbers } from './school.js';

const MAX_LEN = 120;

/** بيوحّد الرموز والأرقام العربية لأشكال الحساب. */
export function normaliseExpression(text) {
  return toLatinNumbers(String(text || ''))
    .replace(/[×✕xX]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/[٪]/g, '%')
    .replace(/[,\u066C\s]/g, '')
    .replace(/من/g, '*')
    .replace(/=+\s*$/, '');
}

/** بيقرا الأمر: «احسب ...» أو «احسبلي ...» — بيرجع التعبير أو null. */
export function parseCalcCommand(text) {
  const clean = String(text || '').trim();
  if (/^(?:احسب|احسبلي|احسب لي)$/.test(clean)) return ''; // أمر لوحده: نطلب العملية
  const m = clean.match(/^(?:احسب|احسبلي|احسب لى|احسب لي)\s+([\s\S]+)$/);
  return m ? m[1].trim() : null;
}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\d|\./.test(c)) {
      let j = i;
      while (j < src.length && /[\d.]/.test(src[j])) j += 1;
      const raw = src.slice(i, j);
      if ((raw.match(/\./g) || []).length > 1) throw new Error('رقم غلط');
      tokens.push({ type: 'num', value: Number(raw) });
      i = j;
      continue;
    }
    if ('+-*/^()%'.includes(c)) {
      tokens.push({ type: c });
      i += 1;
      continue;
    }
    throw new Error('رمز مش مفهوم');
  }
  return tokens;
}

/** بيحسب تعبير رياضي. بيرجع { value } أو { error }. */
export function evaluate(expression) {
  const src = normaliseExpression(expression);
  if (!src) return { error: 'اكتب العملية بعد «احسب»، مثلاً: احسب 25*4+10' };
  if (src.length > MAX_LEN) return { error: 'العملية طويلة أوي، اختصرها شوية.' };
  if (!/\d/.test(src)) return { error: 'مفيش أرقام في العملية.' };

  let tokens;
  try {
    tokens = tokenize(src);
  } catch {
    return { error: 'العملية فيها حاجة مش مفهومة. مثال شغال: احسب (12+8)/4' };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const eat = (type) => {
    if (peek()?.type === type) {
      pos += 1;
      return true;
    }
    return false;
  };

  const parseExpr = () => {
    let value = parseTerm();
    for (;;) {
      if (eat('+')) value += parseTerm();
      else if (eat('-')) value -= parseTerm();
      else return value;
    }
  };
  const parseTerm = () => {
    let value = parsePower();
    for (;;) {
      if (eat('*')) value *= parsePower();
      else if (eat('/')) {
        const d = parsePower();
        if (d === 0) throw new Error('قسمة على صفر');
        value /= d;
      } else if (eat('%')) {
        // النسبة بتتحسب من المية: «15% من 200» = 0.15 * 200
        value /= 100;
      } else return value;
    }
  };
  const parsePower = () => {
    const base = parseUnary();
    if (eat('^')) return base ** parsePower();
    return base;
  };
  const parseUnary = () => {
    if (eat('-')) return -parseUnary();
    if (eat('+')) return parseUnary();
    return parsePrimary();
  };
  const parsePrimary = () => {
    if (eat('(')) {
      const value = parseExpr();
      if (!eat(')')) throw new Error('قوس ناقص');
      return value;
    }
    const token = peek();
    if (token?.type === 'num') {
      pos += 1;
      return token.value;
    }
    throw new Error('العملية ناقصة');
  };

  try {
    const value = parseExpr();
    if (pos !== tokens.length) return { error: 'العملية فيها جزء زيادة. مثال: احسب 25*4+10' };
    if (!Number.isFinite(value)) return { error: 'الناتج مش رقم منطقي.' };
    return { value };
  } catch (e) {
    if (/قسمة على صفر/.test(String(e.message))) return { error: 'القسمة على صفر مش ممكنة 🙃' };
    return { error: 'مش عارف أحسبها. مثال شغال: احسب (12+8)/4' };
  }
}

/** تنسيق الناتج: من غير كسور زايدة. */
export function formatNumber(value) {
  if (Number.isInteger(value)) return String(value);
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

/** الأمر كامل: بيرجع نص الرد أو null لو مش أمر حساب. */
export function calcReply(text) {
  const expr = parseCalcCommand(text);
  if (expr === null) return null;
  const result = evaluate(expr);
  if (result.error) return result.error;
  return `🧮 ${expr} = <b>${formatNumber(result.value)}</b>`;
}
