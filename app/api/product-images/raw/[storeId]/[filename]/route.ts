import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { contentTypeFromFilename } from "@/lib/product-images/image-format";

const UUID = /^[0-9a-f-]{36}$/i;
const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads", "products");

type RouteParams = { params: Promise<{ storeId: string; filename: string }> };

export async function GET(req: NextRequest, ctx: RouteParams) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return new NextResponse("未登录", { status: 401 });
  }

  const { storeId, filename: rawFilename } = await ctx.params;
  const storeIdDecoded = decodeURIComponent(storeId).trim();
  const filename = decodeURIComponent(rawFilename).trim();

  if (!UUID.test(storeIdDecoded) || !filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return new NextResponse("无效路径", { status: 400 });
  }

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeIdDecoded);
  } catch {
    return new NextResponse("无权访问该门店", { status: 403 });
  }

  const storeDir = path.join(UPLOAD_ROOT, storeIdDecoded);
  const abs = path.join(storeDir, filename);
  const normalizedStore = path.normalize(storeDir);
  const normalizedAbs = path.normalize(abs);
  if (!normalizedAbs.startsWith(normalizedStore + path.sep) && normalizedAbs !== normalizedStore) {
    return new NextResponse("无效路径", { status: 400 });
  }

  try {
    const buf = await readFile(normalizedAbs);
    if (!buf.length) {
      return new NextResponse("空文件", { status: 404 });
    }
    return new NextResponse(buf, {
      headers: {
        "Content-Type": contentTypeFromFilename(filename),
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return new NextResponse("图片不存在", { status: 404 });
  }
}
