import fs from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { detectImageFormat } from "./image-format";
import { buildProductImageFilename } from "./storage-utils";

export { mergeBarcodes, primaryBarcode, buildProductImageFilename } from "./storage-utils";
export { resolveProductImageUrl } from "./resolve-url";

export type ProductImageRow = {
  id: string;
  store_id: string;
  product_code: string;
  barcode: string;
  image_path: string;
  image_index: number;
  uploaded_at: string;
};

const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads", "products");

export async function ensureUploadDir(storeId: string) {
  const dir = path.join(UPLOAD_ROOT, storeId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function saveProductImageFile(
  storeId: string,
  productCode: string,
  file: Blob,
  imageIndex: number
): Promise<{ imagePath: string; filename: string; contentType: string }> {
  const buf = Buffer.from(await file.arrayBuffer());
  const mimeHint = "type" in file && typeof file.type === "string" ? file.type : undefined;
  const detected = detectImageFormat(buf, mimeHint);
  if (!detected) {
    throw new Error("不支持的图片格式，请上传 JPG / PNG / WebP（iPhone 请在相册中选择「兼容性最佳」或先用其他格式）");
  }

  const dir = await ensureUploadDir(storeId);
  const ts = Date.now();
  const base = buildProductImageFilename(storeId, productCode, ts);
  const filename = `${base}_${imageIndex}.${detected.ext}`;
  const abs = path.join(dir, filename);
  await fs.writeFile(abs, buf);
  return {
    imagePath: `/uploads/products/${storeId}/${filename}`,
    filename,
    contentType: detected.contentType,
  };
}

export async function insertProductImage(
  pool: Pool,
  row: {
    storeId: string;
    productCode: string;
    barcode: string;
    imagePath: string;
    imageIndex: number;
  }
): Promise<ProductImageRow> {
  const r = await pool.query<ProductImageRow>(
    `INSERT INTO product_images (store_id, product_code, barcode, image_path, image_index)
     VALUES ($1::uuid, $2, $3, $4, $5)
     RETURNING *`,
    [row.storeId, row.productCode, row.barcode, row.imagePath, row.imageIndex]
  );
  return r.rows[0];
}

export async function listProductImages(
  pool: Pool,
  storeId: string,
  productCode: string
): Promise<ProductImageRow[]> {
  const r = await pool.query<ProductImageRow>(
    `SELECT * FROM product_images
     WHERE store_id = $1::uuid AND product_code = $2
     ORDER BY image_index ASC, uploaded_at ASC`,
    [storeId, productCode]
  );
  return r.rows;
}

export async function deleteProductImage(pool: Pool, id: string, storeId: string) {
  const r = await pool.query<{ image_path: string }>(
    `DELETE FROM product_images WHERE id = $1::uuid AND store_id = $2::uuid RETURNING image_path`,
    [id, storeId]
  );
  const rel = r.rows[0]?.image_path;
  if (rel?.startsWith("/uploads/")) {
    const abs = path.join(process.cwd(), "public", rel.replace(/^\//, ""));
    await fs.unlink(abs).catch(() => undefined);
  }
}
