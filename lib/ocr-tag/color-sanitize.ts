/** 清洗颜色字段：去除首尾分号、冒号、空格及常见脏字符 */
export function sanitizeColorField(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^[\s;；:：,，]+/, "").replace(/[\s;；:：,，]+$/, "");
  return s.trim();
}
