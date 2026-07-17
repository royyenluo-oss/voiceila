/** 浏览器 BarcodeDetector 识别图片中的条码/二维码 */
export async function detectBarcodeFromBlob(blob: Blob): Promise<string | null> {
  type BarcodeDetectorClass = new (opts: { formats: string[] }) => {
    detect: (source: ImageBitmap) => Promise<{ rawValue: string }[]>;
  };
  const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
  if (!BD) return null;
  try {
    const bitmap = await createImageBitmap(blob);
    const detector = new BD({
      formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code", "upc_a", "upc_e"],
    });
    const codes = await detector.detect(bitmap);
    bitmap.close();
    const value = codes[0]?.rawValue?.trim();
    return value || null;
  } catch {
    return null;
  }
}
