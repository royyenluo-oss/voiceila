import type { Pool } from "pg";
import type { OcrTagJson } from "@/lib/ocr-tag/tag-json";

export async function logOcrRecognition(
  pool: Pool,
  opts: {
    storeId: string;
    userId: string;
    productCode: string;
    barcode: string;
    ocrText: string;
    structuredJson: OcrTagJson;
    imagePath: string;
    source: "inbound" | "sales" | "inventory";
    inventoryItemId?: string | null;
  }
) {
  await pool.query(
    `INSERT INTO ocr_recognition_logs
      (store_id, user_id, product_code, inventory_item_id, barcode, ocr_text, structured_json, image_path, source)
     VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7::jsonb, $8, $9)`,
    [
      opts.storeId,
      opts.userId,
      opts.productCode,
      opts.inventoryItemId ?? null,
      opts.barcode,
      opts.ocrText,
      JSON.stringify(opts.structuredJson),
      opts.imagePath,
      opts.source,
    ]
  );
}
