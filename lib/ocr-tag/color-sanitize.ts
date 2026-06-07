/** 清洗颜色字段：去除首尾分号、冒号、空格及常见脏字符 */
export function sanitizeColorField(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^[\s;；:：,，]+/, "").replace(/[\s;；:：,，]+$/, "");
  return s.trim();
}

const BAD_COLOR = /^(等级|合格|检验|执行|标准|安全|类别|产地|品名|货号|款号|编码|设计)/;

/** 合并色号+色名，如 105 + 军绿 → 105军绿 */
export function mergeColorCodeAndName(code: string, name: string): string {
  const c = code.trim();
  const n = name.trim();
  if (!c && !n) return "";
  if (!c) return sanitizeColorField(n);
  if (!n) return sanitizeColorField(c);
  if (n.includes(c) || c.includes(n)) return sanitizeColorField(n.length >= c.length ? n : `${c}${n}`);
  return sanitizeColorField(`${c}${n}`);
}

export function isValidColorText(s: string): boolean {
  const t = sanitizeColorField(s);
  if (!t || t.length > 40) return false;
  if (BAD_COLOR.test(t)) return false;
  if (/^等级[：:]?$/.test(t)) return false;
  return true;
}

/** 从 OCR 全文提取颜色（色号+色名组合） */
export function extractColorFromOcrText(full: string): string {
  const lines = full
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const line of lines) {
    const m = line.match(/(?:颜色|色号|COLOR|Colour)[:：\s]*(.+)$/i);
    if (m?.[1]) {
      const v = sanitizeColorField(m[1]);
      if (isValidColorText(v)) return v;
    }
  }

  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i];
    const b = lines[i + 1];
    if (/^颜色[:：]?$/.test(a) && isValidColorText(b)) return sanitizeColorField(b);
    if (/^\d{2,4}$/.test(a) && /[\u4e00-\u9fff]{1,12}/.test(b) && isValidColorText(b)) {
      return mergeColorCodeAndName(a, b);
    }
  }

  for (const line of lines) {
    const m = line.match(/^(\d{2,4})\s*([\u4e00-\u9fff]{1,12})$/);
    if (m && isValidColorText(m[2])) return mergeColorCodeAndName(m[1], m[2]);
  }

  return "";
}
