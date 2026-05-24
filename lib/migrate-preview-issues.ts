import type { MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

export type PreviewIssue = { rowIndex: number; messages: string[] };

function invKey(r: MigrateInventoryRow) {
  return `${r.product_code.trim()}|${(r.color || "默认").trim()}|${(r.size || "均码").trim()}`;
}

function memKey(r: MigrateMemberRow) {
  const no = r.member_no.trim();
  const ph = r.phone.replace(/\s/g, "");
  return no || ph;
}

function ordKey(r: MigrateOrderRow) {
  return r.order_no.trim();
}

/** 行级校验（不含库内重复，库内由 precheck 合并） */
export function validateInventoryPreview(rows: MigrateInventoryRow[]): PreviewIssue[] {
  const issues: PreviewIssue[] = [];
  const seen = new Map<string, number>();
  rows.forEach((r, idx) => {
    const msgs: string[] = [];
    if (!r.style?.trim()) msgs.push("缺少商品名称");
    if (!r.product_code?.trim()) msgs.push("缺少条码");
    if (!Number.isFinite(r.quantity) || r.quantity < 1) msgs.push("数量须≥1");
    if (!Number.isFinite(r.sale_price) || r.sale_price < 0) msgs.push("售价无效");
    const k = invKey(r);
    if (k.replace(/\|/g, "")) {
      const first = seen.get(k);
      if (first !== undefined) msgs.push(`与第 ${first + 1} 行重复（条码+颜色+尺码）`);
      else seen.set(k, idx);
    }
    if (msgs.length) issues.push({ rowIndex: idx, messages: msgs });
  });
  return issues;
}

export function validateMemberPreview(rows: MigrateMemberRow[]): PreviewIssue[] {
  const issues: PreviewIssue[] = [];
  const seen = new Map<string, number>();
  rows.forEach((r, idx) => {
    const msgs: string[] = [];
    const id = memKey(r);
    if (!id) msgs.push("缺少会员编号与手机号");
    if (msgs.length === 0) {
      const first = seen.get(id);
      if (first !== undefined) msgs.push(`与第 ${first + 1} 行重复（编号或手机）`);
      else seen.set(id, idx);
    }
    if (msgs.length) issues.push({ rowIndex: idx, messages: msgs });
  });
  return issues;
}

export function validateOrderPreview(rows: MigrateOrderRow[]): PreviewIssue[] {
  const issues: PreviewIssue[] = [];
  const seen = new Map<string, number>();
  rows.forEach((r, idx) => {
    const msgs: string[] = [];
    if (!r.order_no?.trim()) msgs.push("缺少订单编号");
    if (!Number.isFinite(r.total_amount) || r.total_amount < 0) msgs.push("订单金额无效");
    if (!r.order_time?.trim()) msgs.push("缺少开单时间");
    const k = ordKey(r);
    if (k) {
      const first = seen.get(k);
      if (first !== undefined) msgs.push(`与第 ${first + 1} 行订单号重复`);
      else seen.set(k, idx);
    }
    if (msgs.length) issues.push({ rowIndex: idx, messages: msgs });
  });
  return issues;
}

export function mergePreviewIssues(base: PreviewIssue[], extra: Map<number, string>): PreviewIssue[] {
  const map = new Map<number, string[]>();
  for (const p of base) {
    map.set(p.rowIndex, [...p.messages]);
  }
  extra.forEach((msg, idx) => {
    const cur = map.get(idx) ?? [];
    cur.push(msg);
    map.set(idx, cur);
  });
  return [...map.entries()]
    .map(([rowIndex, messages]) => ({ rowIndex, messages }))
    .sort((a, b) => a.rowIndex - b.rowIndex);
}

export function issuesToRowSet(issues: PreviewIssue[]) {
  return new Set(issues.map((i) => i.rowIndex));
}

export function issueMessageForRow(issues: PreviewIssue[], rowIndex: number) {
  return issues.find((i) => i.rowIndex === rowIndex)?.messages.join("；") ?? "";
}
