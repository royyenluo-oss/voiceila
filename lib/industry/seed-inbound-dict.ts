import type { Pool } from "pg";
import { buildDictItemsFromIndustryPack } from "@/lib/industry/field-packs";

/** 入驻完成后按行业写入门店入库字段字典（整表替换） */
export async function seedInboundFieldDictForStore(
  pool: Pool,
  storeId: string,
  industryCode: string
): Promise<number> {
  const items = buildDictItemsFromIndustryPack(storeId, industryCode);
  if (items.length === 0) return 0;

  await pool.query(`DELETE FROM inbound_field_dict WHERE store_id = $1::uuid`, [storeId]);

  for (const item of items) {
    await pool.query(
      `INSERT INTO inbound_field_dict (
         store_id, sort_order, field_key, field_label, control_type, default_value, option_pool, data_type
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
      [
        storeId,
        item.sort_order,
        item.field_key,
        item.field_label,
        item.control_type,
        item.default_value,
        item.option_pool,
        item.data_type,
      ]
    );
  }
  return items.length;
}
