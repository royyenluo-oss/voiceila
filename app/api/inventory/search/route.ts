import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  }

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim();
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const productCode = req.nextUrl.searchParams.get("productCode")?.trim();
  const inStockOnly = req.nextUrl.searchParams.get("inStock") !== "0";

  if (!storeId) {
    return NextResponse.json({ ok: false, error: "缺少 storeId" }, { status: 400 });
  }

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return NextResponse.json({ ok: false, error: "无权访问该门店" }, { status: 403 });
  }

  if (productCode) {
    const stockClause = inStockOnly ? "AND current_stock > 0" : "";
    const r = await pool.query(
      `SELECT id, product_code, style, color, size, sale_price, member_sale_price, current_stock, barcode, barcodes
       FROM inventory_items
       WHERE store_id = $1::uuid AND product_code = $2 ${stockClause}
       ORDER BY size, color`,
      [storeId, productCode]
    );
    return NextResponse.json({ ok: true, items: r.rows });
  }

  if (!q || q.length < 1) {
    return NextResponse.json({ ok: true, items: [] });
  }

  const pattern = `%${q.replace(/[%_\\]/g, "")}%`;
  const exact = q.replace(/[^\dA-Za-z\-_/]/g, "");
  const stockClause = inStockOnly ? "AND current_stock > 0" : "";

  const r = await pool.query(
    `SELECT id, product_code, style, color, size, sale_price, member_sale_price, current_stock, barcode, barcodes
     FROM inventory_items
     WHERE store_id = $1::uuid ${stockClause}
       AND (
         product_code ILIKE $2 OR style ILIKE $2 OR color ILIKE $2
         OR barcode = $3 OR $3 = ANY(barcodes)
         OR barcode ILIKE $2
       )
     ORDER BY product_code, size
     LIMIT 30`,
    [storeId, pattern, exact]
  );

  return NextResponse.json({ ok: true, items: r.rows });
}
