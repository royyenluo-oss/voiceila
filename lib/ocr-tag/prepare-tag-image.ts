const OCR_MAX_EDGE = 1024;
const OCR_JPEG_QUALITY = 0.85;

/** 入库/开单拍照识别共用：压缩为 OCR 可接受的 JPEG */
export async function prepareTagImageForOcr(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const longEdge = Math.max(bitmap.width, bitmap.height);
  const scale = longEdge > OCR_MAX_EDGE ? OCR_MAX_EDGE / longEdge : 1;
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
  let quality = OCR_JPEG_QUALITY;
  for (let i = 0; i < 8; i++) {
    const blob: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", quality));
    if (blob && blob.size <= 900_000) return blob;
    quality -= 0.05;
  }
  const last: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", 0.75));
  if (!last) throw new Error("图片处理失败");
  return last;
}
