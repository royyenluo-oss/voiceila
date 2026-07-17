import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { contentTypeFromFilename } from "@/lib/product-images/image-format";
import { isSafeStaffPhotoFilename, staffPhotoAbsPath } from "@/lib/staff/photo-storage";

type Ctx = { params: Promise<{ filename: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  if (!(await isAdminPortalLoggedIn(req))) {
    return new NextResponse("未登录", { status: 401 });
  }

  const { filename: raw } = await ctx.params;
  const filename = decodeURIComponent(raw).trim();
  if (!filename || !isSafeStaffPhotoFilename(filename)) {
    return new NextResponse("无效路径", { status: 400 });
  }

  const abs = staffPhotoAbsPath(filename);
  if (!abs) return new NextResponse("无效路径", { status: 400 });

  try {
    const buf = await readFile(abs);
    if (!buf.length) return new NextResponse("空文件", { status: 404 });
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
