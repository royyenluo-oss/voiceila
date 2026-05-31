"use client";

import { resolveProductImageUrl } from "@/lib/product-images/resolve-url";

/** 上传前将任意图片转为 JPEG，避免 HEIC 等格式保存后无法显示 */
export async function normalizeImageFileForUpload(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }

  try {
    const bitmap = await createImageBitmap(file);
    const longEdge = Math.max(bitmap.width, bitmap.height);
    const scale = longEdge > 1600 ? 1600 / longEdge : 1;
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("浏览器不支持 Canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", 0.88));
    if (!blob) throw new Error("图片处理失败");
    return blob;
  } catch {
    if (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") {
      return file;
    }
    throw new Error("无法解析该图片，请改用 JPG / PNG 格式");
  }
}

export function pickImageDisplayUrl(input: {
  image_url?: string;
  image_path?: string;
  previewUrl?: string;
  savedPath?: string;
}): string {
  if (input.previewUrl?.startsWith("blob:")) return input.previewUrl;
  if (input.image_url) return input.image_url;
  if (input.savedPath) return resolveProductImageUrl(input.savedPath);
  if (input.image_path) return resolveProductImageUrl(input.image_path);
  return input.previewUrl ?? "";
}
