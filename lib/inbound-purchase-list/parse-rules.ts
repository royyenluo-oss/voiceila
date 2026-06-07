import type { PurchaseListItem } from "./types";

const SKIP_LINE =
  /运费|合计|总计|小计|计\s*[（(]|大写|送货单位|制单|要货单位|^产品名称$|^数量$|^单价$|^金额$|^单位$|销货清单|No\s*\d|^\d{1,4}$|^\|?\s*[-—]{2,}|^\+|^\-|^[\d+\-\s]{4,}$/i;

const SUPPLEMENT =
  /(?:补(?:货|给|：|:)?|补给|补了|补)\s*[：:]?\s*(.+)/;

function extractNums(line: string): number[] {
  return (line.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n));
}

function isNameLine(line: string): boolean {
  const t = line.replace(/\|/g, "").trim();
  if (t.length < 2 || SKIP_LINE.test(t)) return false;
  if (/^[\d+\-\s.]+$/.test(t)) return false;
  return /[\u4e00-\u9fff]{2,}/.test(t) && extractNums(t).length <= 1;
}

function parseMarkdownRow(line: string): PurchaseListItem | null {
  const cells = line
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cells.length < 3) return null;
  const name = cells[0];
  if (!/[\u4e00-\u9fff]{2,}/.test(name) || SKIP_LINE.test(name)) return null;

  const nums = cells.slice(1).flatMap((c) => extractNums(c));
  if (nums.length < 2) return null;

  let quantity = 0;
  let costPrice = 0;
  if (nums.length >= 3) {
    quantity = Math.floor(nums[nums.length - 3]);
    costPrice = nums[nums.length - 2];
  } else {
    quantity = Math.floor(nums[0]);
    costPrice = nums[1];
  }
  if (quantity <= 0 || costPrice <= 0) return null;
  return { sku: "", name, size: "", quantity, costPrice };
}

function parseInlineRow(line: string): PurchaseListItem | null {
  const clean = line.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
  if (!/[\u4e00-\u9fff]{2,}/.test(clean) || SKIP_LINE.test(clean)) return null;

  const nameMatch = clean.match(/^([\u4e00-\u9fffA-Za-z0-9·（）()\-]+)/);
  const name = nameMatch?.[1]?.trim() ?? "";
  if (name.length < 2) return null;

  const nums = extractNums(clean.slice(name.length));
  if (nums.length < 2) return null;

  const quantity = Math.floor(nums[0]);
  const costPrice = nums[1];
  if (quantity <= 0 || costPrice <= 0 || costPrice > 99999) return null;
  return { sku: "", name, size: "", quantity, costPrice };
}

function parseSupplement(line: string, knownNames: string[]): PurchaseListItem | null {
  const m = SUPPLEMENT.exec(line);
  if (!m) return null;
  const body = m[1].trim();

  const sizeMatch = body.match(/(\d{2,3})\s*码?/);
  const size = sizeMatch?.[1] ?? "";

  const qtyMatch = body.match(/(\d+)\s*[套件]/);
  const quantity = qtyMatch ? Math.floor(Number(qtyMatch[1])) : 1;

  let name = body
    .replace(/\d{2,3}\s*码?/g, " ")
    .replace(/\d+\s*[套件]/g, " ")
    .replace(/[补给了纳了套：:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const fuzzy = knownNames.find((n) => body.includes(n) || name.includes(n));
  if (fuzzy) name = fuzzy;
  else {
    const parts = body.match(/[\u4e00-\u9fff]{2,10}/g) ?? [];
    name = parts.find((p) => !/补货|补给|裤子|裙子|套装/.test(p) && p.length >= 4) ?? parts[0] ?? name;
    // re-match known
    const hit = knownNames.find((n) => body.includes(n.slice(0, 3)) || n.includes(name));
    if (hit) name = hit;
  }

  if (!name || name.length < 2) return null;
  return { sku: "", name, size, quantity, costPrice: 0 };
}

/** 百度 OCR 常把「名称 / 数量 / 单价 / 金额」拆成多行 */
function parseMultilineRows(lines: string[]): PurchaseListItem[] {
  const items: PurchaseListItem[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!isNameLine(line)) {
      i++;
      continue;
    }
    const name = line.replace(/\|/g, "").trim();
    const n1 = lines[i + 1]?.trim() ?? "";
    const n2 = lines[i + 2]?.trim() ?? "";
    const n3 = lines[i + 3]?.trim() ?? "";

    const q1 = extractNums(n1);
    const q2 = extractNums(n2);
    const q3 = extractNums(n3);

    if (q1.length === 1 && q2.length === 1 && q3.length === 1 && q1[0] > 0 && q2[0] > 0) {
      const quantity = Math.floor(q1[0]);
      const costPrice = q2[0];
      const amount = q3[0];
      if (Math.abs(quantity * costPrice - amount) < 2 || amount > costPrice) {
        items.push({ sku: "", name, size: "", quantity, costPrice });
        i += 4;
        continue;
      }
    }
    i++;
  }
  return items;
}

/** OCR 规则兜底：从清单文本解析多行商品 */
export function parsePurchaseListFromOcrText(raw: string): PurchaseListItem[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items: PurchaseListItem[] = [];
  const knownNames: string[] = [];

  for (const line of lines) {
    if (SKIP_LINE.test(line)) continue;

    const sup = parseSupplement(line, knownNames);
    if (sup) {
      const prev = [...items].reverse().find((i) => i.name === sup.name || i.name.includes(sup.name) || sup.name.includes(i.name));
      if (prev && !sup.costPrice) sup.costPrice = prev.costPrice;
      if (prev && (!sup.name || sup.name.length < 3)) sup.name = prev.name;
      items.push(sup);
      continue;
    }

    if (line.includes("|")) {
      const md = parseMarkdownRow(line);
      if (md) {
        items.push(md);
        knownNames.push(md.name);
      }
      continue;
    }

    const inline = parseInlineRow(line);
    if (inline) {
      items.push(inline);
      knownNames.push(inline.name);
    }
  }

  if (items.length < 2) {
    const multi = parseMultilineRows(lines);
    if (multi.length > items.length) return multi;
  }

  return items;
}
