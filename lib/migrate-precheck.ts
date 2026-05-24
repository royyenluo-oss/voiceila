import type { AppDbClient } from "@/lib/app-db/client";
import type { ConflictMode, MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** 在「跳过重复」策略下，标记预览中与系统已存在记录冲突的行 */
export async function precheckInventoryDuplicates(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateInventoryRow[],
  conflictMode: ConflictMode
): Promise<Map<number, string>> {
  const warn = new Map<number, string>();
  if (conflictMode !== "skip" || !rows.length) return warn;
  const codes = [...new Set(rows.map((r) => r.product_code.trim()).filter(Boolean))];
  const existing = new Set<string>();
  for (const part of chunk(codes, 60)) {
    if (!part.length) continue;
    const { data } = await supabase
      .from("inventory_items")
      .select("product_code,color,size")
      .eq("store_id", storeId)
      .in("product_code", part);
    for (const row of (data as { product_code: string; color: string; size: string }[]) ?? []) {
      existing.add(`${row.product_code}|${(row.color || "").trim() || "默认"}|${(row.size || "").trim() || "均码"}`);
    }
  }
  rows.forEach((r, i) => {
    const k = `${r.product_code.trim()}|${(r.color || "默认").trim()}|${(r.size || "均码").trim()}`;
    if (r.product_code.trim() && existing.has(k)) {
      warn.set(i, "系统中已存在相同条码+颜色+尺码，当前为「跳过重复」将不会导入该行");
    }
  });
  return warn;
}

export async function precheckMemberDuplicates(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateMemberRow[],
  conflictMode: ConflictMode
): Promise<Map<number, string>> {
  const warn = new Map<number, string>();
  if (conflictMode !== "skip" || !rows.length) return warn;
  const nos = [...new Set(rows.map((r) => r.member_no.trim()).filter(Boolean))];
  const phones = [...new Set(rows.map((r) => r.phone.replace(/\s/g, "")).filter((p) => p.length >= 8))];
  const noHit = new Set<string>();
  const phoneHit = new Set<string>();
  for (const part of chunk(nos, 80)) {
    if (!part.length) continue;
    const { data } = await supabase.from("members").select("member_no").eq("store_id", storeId).in("member_no", part);
    for (const r of (data as { member_no: string }[]) ?? []) noHit.add(r.member_no.trim());
  }
  for (const part of chunk(phones, 80)) {
    if (!part.length) continue;
    const { data } = await supabase.from("members").select("phone").eq("store_id", storeId).in("phone", part);
    for (const r of (data as { phone: string }[]) ?? []) phoneHit.add((r.phone || "").replace(/\s/g, ""));
  }
  rows.forEach((r, i) => {
    const no = r.member_no.trim();
    const ph = r.phone.replace(/\s/g, "");
    if (no && noHit.has(no)) warn.set(i, "会员编号已在系统中存在（跳过重复）");
    else if (ph.length >= 8 && phoneHit.has(ph)) warn.set(i, "手机号已在系统中存在（跳过重复）");
  });
  return warn;
}

export async function precheckOrderDuplicates(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateOrderRow[],
  conflictMode: ConflictMode
): Promise<Map<number, string>> {
  const warn = new Map<number, string>();
  if (conflictMode !== "skip" || !rows.length) return warn;
  const onos = [...new Set(rows.map((r) => r.order_no.trim()).filter(Boolean))];
  const hit = new Set<string>();
  for (const part of chunk(onos, 80)) {
    if (!part.length) continue;
    const { data } = await supabase.from("sales_orders").select("order_no").eq("store_id", storeId).in("order_no", part);
    for (const r of (data as { order_no: string }[]) ?? []) hit.add(r.order_no.trim());
  }
  rows.forEach((r, i) => {
    const o = r.order_no.trim();
    if (o && hit.has(o)) warn.set(i, "订单号已在系统中存在（跳过重复）");
  });
  return warn;
}
