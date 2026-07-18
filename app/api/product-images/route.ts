import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { assertImageUpload, UploadPolicyError } from "@/lib/uploads/policy";
import {
  deleteProductImage,
  insertProductImage,
  listProductImages,
  saveProductImageFile,
} from "@/lib/product-images/storage";
import { resolveProductImageUrl } from "@/lib/product-images/resolve-url";

const MAX_IMAGES = 9;

function withPublicUrl<T extends { image_path: string }>(row: T) {
  return { ...row, image_url: resolveProductImageUrl(row.image_path) };
}

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  const storeId = req.nextUrl.searchParams.get("storeId")?.trim();
  const productCode = req.nextUrl.searchParams.get("productCode")?.trim();
  if (!storeId || !productCode) {
    return NextResponse.json({ ok: false, error: "缺少 storeId 或 productCode" }, { status: 400 });
  }
  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return NextResponse.json({ ok: false, error: "无权访问该门店" }, { status: 403 });
  }
  const images = (await listProductImages(pool, storeId, productCode)).map(withPublicUrl);
  return NextResponse.json({ ok: true, images });
}

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "无效表单" }, { status: 400 });
  }

  const storeId = String(form.get("storeId") ?? "").trim();
  const productCode = String(form.get("productCode") ?? "").trim();
  const barcode = String(form.get("barcode") ?? "").trim();
  const file = form.get("file");

  if (!storeId || !productCode) {
    return NextResponse.json({ ok: false, error: "缺少 storeId 或 productCode" }, { status: 400 });
  }
  if (!file || !(file instanceof Blob)) {
    return NextResponse.json({ ok: false, error: "缺少图片 file" }, { status: 400 });
  }

  try {
    await assertImageUpload(file as Blob, { maxSizeBytes: 8 * 1024 * 1024 });
  } catch (e) {
    if (e instanceof UploadPolicyError) {
      return NextResponse.json({ ok: false, error: e.code }, { status: e.status });
    }
    throw e;
  }

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return NextResponse.json({ ok: false, error: "无权访问该门店" }, { status: 403 });
  }

  const existing = await listProductImages(pool, storeId, productCode);
  if (existing.length >= MAX_IMAGES) {
    return NextResponse.json({ ok: false, error: `单商品最多 ${MAX_IMAGES} 张图片` }, { status: 400 });
  }

  const imageIndex = existing.length;
  try {
    const saved = await saveProductImageFile(storeId, productCode, file, imageIndex);
    const row = await insertProductImage(pool, {
      storeId,
      productCode,
      barcode,
      imagePath: saved.imagePath,
      imageIndex,
    });
    return NextResponse.json({ ok: true, image: withPublicUrl(row) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "图片保存失败";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id")?.trim();
  const storeId = req.nextUrl.searchParams.get("storeId")?.trim();
  if (!id || !storeId) {
    return NextResponse.json({ ok: false, error: "缺少 id 或 storeId" }, { status: 400 });
  }
  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return NextResponse.json({ ok: false, error: "无权访问该门店" }, { status: 403 });
  }
  await deleteProductImage(pool, id, storeId);
  return NextResponse.json({ ok: true });
}
