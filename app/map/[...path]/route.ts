import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";

const MAP_ROOT = path.join(process.cwd(), "map");

/** 仅允许访问功能地图 XML，防止任意文件读取 */
function resolveSafeMapFile(segments: string[]): string | null {
  if (segments.length === 0) return null;
  const joined = segments.join("/").replace(/\\/g, "/");
  if (joined === "system-function-map.xml") {
    return path.join(MAP_ROOT, "system-function-map.xml");
  }
  if (segments[0] === "snapshots" && segments.length === 2 && /^V\d+\.\d+-system-function-map\.xml$/i.test(segments[1]!)) {
    return path.join(MAP_ROOT, "snapshots", segments[1]!);
  }
  return null;
}

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await ctx.params;
  const filePath = resolveSafeMapFile(segments);
  if (!filePath) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const body = await readFile(filePath, "utf8");
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
