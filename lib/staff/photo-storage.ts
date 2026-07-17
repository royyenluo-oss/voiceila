import fs from "fs/promises";
import path from "path";
import { detectImageFormat } from "@/lib/product-images/image-format";

const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads", "staff");
const MAX_BYTES = 5 * 1024 * 1024;
const STAFF_PHOTO_NAME = /^[0-9a-f-]{36}_\d+\.(jpg|jpeg|png|webp)$/i;

export function staffPhotoPublicUrl(filename: string): string {
  return `/api/staff/photos/${encodeURIComponent(filename)}`;
}

/** 将 DB 中旧路径 /uploads/staff/... 转为 API 访问路径 */
export function resolveStaffPhotoUrl(stored: string | null | undefined): string | null {
  if (!stored?.trim()) return null;
  const p = stored.trim();
  if (p.startsWith("/api/staff/photos/")) return p;
  const legacy = p.match(/^\/uploads\/staff\/([^/?#]+)$/i);
  if (legacy?.[1]) return staffPhotoPublicUrl(legacy[1]);
  return p;
}

export function isSafeStaffPhotoFilename(filename: string): boolean {
  return STAFF_PHOTO_NAME.test(filename);
}

export function staffPhotoAbsPath(filename: string): string | null {
  if (!isSafeStaffPhotoFilename(filename)) return null;
  const abs = path.normalize(path.join(UPLOAD_ROOT, filename));
  const root = path.normalize(UPLOAD_ROOT);
  if (!abs.startsWith(root + path.sep)) return null;
  return abs;
}

export async function saveStaffPhotoFile(
  staffId: string,
  file: Blob
): Promise<{ photoUrl: string; contentType: string }> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > MAX_BYTES) {
    throw new Error("图片不能超过 5MB");
  }
  const mimeHint = "type" in file && typeof file.type === "string" ? file.type : undefined;
  const detected = detectImageFormat(buf, mimeHint);
  if (!detected) {
    throw new Error("不支持的图片格式，请上传 JPG / PNG / WebP");
  }

  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
  const filename = `${staffId}_${Date.now()}.${detected.ext}`;
  const abs = path.join(UPLOAD_ROOT, filename);
  await fs.writeFile(abs, buf);
  return {
    photoUrl: staffPhotoPublicUrl(filename),
    contentType: detected.contentType,
  };
}
