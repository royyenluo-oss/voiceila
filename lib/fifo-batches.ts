import type { AppDbClient } from "@/lib/app-db/client";

/** 销售出库按 received_at 先进先出扣减批次剩余数量 */
export async function consumeFifoBatches(
  supabase: AppDbClient,
  inventoryItemId: string,
  qty: number
): Promise<{ ok: boolean; error?: string; leftover: number }> {
  if (qty <= 0) return { ok: true, leftover: 0 };
  let need = qty;
  const { data: batches, error: qe } = await supabase
    .from("inventory_batches")
    .select("id, qty_remaining")
    .eq("inventory_item_id", inventoryItemId)
    .gt("qty_remaining", 0)
    .order("received_at", { ascending: true });
  if (qe) return { ok: false, error: qe.message, leftover: need };
  for (const b of (batches ?? []) as { id: string; qty_remaining: number }[]) {
    if (need <= 0) break;
    const take = Math.min(b.qty_remaining, need);
    const next = b.qty_remaining - take;
    const { error: ue } = await supabase.from("inventory_batches").update({ qty_remaining: next }).eq("id", b.id);
    if (ue) return { ok: false, error: ue.message, leftover: need };
    need -= take;
  }
  return { ok: true, leftover: need };
}

/** 退货入库：增加一条新批次（后进作为新层） */
export async function addReturnBatch(
  supabase: AppDbClient,
  storeId: string,
  inventoryItemId: string,
  qty: number,
  unitCost: number,
  note: string
): Promise<{ ok: boolean; error?: string }> {
  if (qty <= 0) return { ok: true };
  const { error } = await supabase.from("inventory_batches").insert({
    store_id: storeId,
    inventory_item_id: inventoryItemId,
    qty_initial: qty,
    qty_remaining: qty,
    unit_cost: unitCost,
    received_at: new Date().toISOString(),
    note,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
