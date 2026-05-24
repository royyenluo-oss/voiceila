import type { AppDbClient } from "@/lib/app-db/client";
import { flattenLinesForSave } from "@/lib/inbound-merge";
import type { InboundLineDraft } from "@/lib/inbound-types";
import { syncLineLegacyFromDict } from "@/lib/inbound-field-dict";

export async function persistInboundLines(
  supabase: AppDbClient,
  storeId: string,
  lines: InboundLineDraft[]
): Promise<void> {
  const synced = lines.map((line) => {
    syncLineLegacyFromDict(line);
    return line;
  });
  const rows = flattenLinesForSave(synced);
  if (rows.length === 0) return;

  const inboundRows = rows.map((r) => ({
    store_id: storeId,
    product_code: r.productCode,
    style: r.style,
    product_type_id: r.productTypeId,
    color: r.color,
    size: r.size,
    quantity: r.quantity,
    cost_price: r.costPrice,
    sale_price: r.salePrice,
    member_sale_price: r.memberSalePrice > 0 ? r.memberSalePrice : null,
  }));

  const { error } = await supabase.from("inbound_items").insert(inboundRows);
  if (error) throw new Error(error.message);

  const nowIso = new Date().toISOString();
  for (const item of rows) {
    const { data: existing, error: findError } = await supabase
      .from("inventory_items")
      .select("id,current_stock")
      .eq("store_id", storeId)
      .eq("product_code", item.productCode)
      .eq("color", item.color)
      .eq("size", item.size)
      .maybeSingle();

    if (findError) throw new Error(findError.message);

    if (existing?.id) {
      const currentStock = Number((existing as { current_stock?: number }).current_stock ?? 0);
      const { error: updateError } = await supabase
        .from("inventory_items")
        .update({
          current_stock: currentStock + item.quantity,
          cost_price: item.costPrice,
          sale_price: item.salePrice,
          product_type_id: item.productTypeId,
          style: item.style,
          member_sale_price: item.memberSalePrice > 0 ? item.memberSalePrice : null,
          last_inbound_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", (existing as { id: string }).id);
      if (updateError) throw new Error(updateError.message);
      await supabase.from("inventory_batches").insert({
        store_id: storeId,
        inventory_item_id: (existing as { id: string }).id,
        qty_initial: item.quantity,
        qty_remaining: item.quantity,
        unit_cost: item.costPrice,
        received_at: nowIso,
        note: "入库",
      });
    } else {
      const { data: created, error: createError } = await supabase
        .from("inventory_items")
        .insert({
          store_id: storeId,
          product_code: item.productCode,
          style: item.style,
          product_type_id: item.productTypeId,
          color: item.color,
          size: item.size,
          current_stock: item.quantity,
          safe_stock: 0,
          cost_price: item.costPrice,
          sale_price: item.salePrice,
          member_sale_price: item.memberSalePrice > 0 ? item.memberSalePrice : null,
          last_inbound_at: nowIso,
          updated_at: nowIso,
        })
        .select("id")
        .single();
      if (createError || !created) throw new Error(createError?.message ?? "创建库存失败");
      await supabase.from("inventory_batches").insert({
        store_id: storeId,
        inventory_item_id: (created as { id: string }).id,
        qty_initial: item.quantity,
        qty_remaining: item.quantity,
        unit_cost: item.costPrice,
        received_at: nowIso,
        note: "首单入库",
      });
    }
  }
}
