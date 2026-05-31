export type DetectedImageFormat = {
  ext: "jpg" | "png" | "webp";
  contentType: "image/jpeg" | "image/png" | "image/webp";
};

/** 根据文件头识别真实图片格式（避免 HEIC 等被误标为 jpg 导致前端白框） */
export function detectImageFormat(buf: Buffer, mimeHint?: string): DetectedImageFormat | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", contentType: "image/png" };
  }
  if (
    buf.length >= 12 &&
    buf.slice(0, 4).toString("ascii") === "RIFF" &&
    buf.slice(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }

  const mime = mimeHint?.toLowerCase() ?? "";
  if (mime.includes("png")) return { ext: "png", contentType: "image/png" };
  if (mime.includes("webp")) return { ext: "webp", contentType: "image/webp" };
  if (mime.includes("jpeg") || mime.includes("jpg")) return { ext: "jpg", contentType: "image/jpeg" };

  return null;
}

export function contentTypeFromFilename(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}
