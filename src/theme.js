// هوية Cyborg: أسود وذهبي. كل رسالة ليها هيدر (عنوان + سطر حالة) وفوتر،
// وأي قايمة ليها «رجوع» في آخرها. الملف ده هو المصدر الوحيد لشكل الكروت.

export const BRAND = 'Cyborg';
export const RULE = '━━━━━━━━━━━━';
export const BACK = 'رجوع';
export const DEFAULT_BACK = 'c:main';

/** هيدر: سطر عنوان بسطر حالة تحته. اسم البوت في الصورة، مش كلمة في النص. */
export function header(title, status) {
  return `🛡 <b>${title}</b>\n<i>${status}</i>`;
}

/** فوتر: خط + سطر واحد يقول للواحد يعمل إيه. */
export function footer(text = 'اختار من الأزرار تحت') {
  return `${RULE}\n↳ ${text}`;
}

/** كارت كامل: هيدر + جسم (3 سطور كحد أقصى) + فوتر. */
export function card({ title, status, body = [], foot = 'اختار من الأزرار تحت' }) {
  const lines = [header(title, status), RULE];
  for (const line of body) if (line) lines.push(line);
  if (foot) lines.push(footer(foot));
  return lines.join('\n');
}

export const STYLES = { red: 'danger', green: 'success', blue: 'primary' };

export function btn(text, data, style) {
  const out = { text, callback_data: data };
  if (style && STYLES[style]) out.style = STYLES[style];
  return out;
}

export function linkBtn(text, url, style) {
  const out = { text, url };
  if (style && STYLES[style]) out.style = STYLES[style];
  return out;
}

/** صف الرجوع — آخر صف في كل قايمة، من غير استثناء. */
export function backRow(data = DEFAULT_BACK, label = BACK) {
  return [btn(label, data)];
}

/** أي عناصر زيادة: اتنين في السطر. */
export function pairs(items) {
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

export function isBackButton(button) {
  return typeof button?.text === 'string' && button.text.includes(BACK);
}

/** اسم مقصوص للأزرار الطويلة (أسماء الجروبات مثلًا). */
export function shortName(name, max = 18) {
  const value = String(name || '').trim();
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}
