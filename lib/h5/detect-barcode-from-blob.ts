import { decodeBarcodeFromRgba } from "@/lib/h5/decode-barcode-rgba";

const BD_FORMATS = ["ean_13", "ean_8", "code_128", "code_39", "qr_code", "upc_a", "upc_e"] as const;

type BarcodeDetectorLike = {
  detect: (source: ImageBitmap | HTMLCanvasElement | HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};

function getBarcodeDetector(): BarcodeDetectorLike | null {
  type BD = new (opts: { formats: string[] }) => BarcodeDetectorLike;
  const Ctor = (typeof window !== "undefined"
    ? (window as unknown as { BarcodeDetector?: BD }).BarcodeDetector
    : undefined);
  if (!Ctor) return null;
  try {
    return new Ctor({ formats: [...BD_FORMATS] });
  } catch {
    return null;
  }
}

async function detectWithBarcodeDetector(
  source: ImageBitmap | HTMLCanvasElement | HTMLVideoElement
): Promise<string | null> {
  const detector = getBarcodeDetector();
  if (!detector) return null;
  try {
    const codes = await detector.detect(source);
    const value = codes[0]?.rawValue?.trim();
    return value || null;
  } catch {
    return null;
  }
}

function canvasImageData(canvas: HTMLCanvasElement): ImageData | null {
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || canvas.width < 8 || canvas.height < 8) return null;
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
}

export async function detectBarcodeFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  const fromBd = await detectWithBarcodeDetector(canvas);
  if (fromBd) return fromBd;
  const imageData = canvasImageData(canvas);
  if (!imageData) return null;
  return decodeBarcodeFromRgba(imageData.data, imageData.width, imageData.height);
}

/** 从视频当前帧抓取并识别（优先扫框中部区域，失败再整帧） */
export async function detectBarcodeFromVideoFrame(
  video: HTMLVideoElement,
  scratch?: HTMLCanvasElement
): Promise<string | null> {
  if (!video || video.readyState < 2 || video.videoWidth < 8) return null;
  const canvas = scratch ?? document.createElement("canvas");
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const ctxFactory = () => canvas.getContext("2d", { willReadFrequently: true });

  async function drawAndDetect(sx: number, sy: number, sw: number, sh: number): Promise<string | null> {
    canvas.width = sw;
    canvas.height = sh;
    const ctx = ctxFactory();
    if (!ctx) return null;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
    const fromBd = await detectWithBarcodeDetector(canvas);
    if (fromBd) return fromBd;
    const imageData = canvasImageData(canvas);
    if (!imageData) return null;
    return decodeBarcodeFromRgba(imageData.data, imageData.width, imageData.height);
  }

  // 中部扫码带
  const cropW = Math.floor(vw * 0.92);
  const cropH = Math.floor(vh * 0.42);
  const sx = Math.floor((vw - cropW) / 2);
  const sy = Math.floor((vh - cropH) / 2);
  const mid = await drawAndDetect(sx, sy, cropW, cropH);
  if (mid) return mid;

  const fromVideo = await detectWithBarcodeDetector(video);
  if (fromVideo) return fromVideo;

  // 整帧缩小，控制算力
  const maxW = 960;
  const scale = vw > maxW ? maxW / vw : 1;
  const fw = Math.max(8, Math.floor(vw * scale));
  const fh = Math.max(8, Math.floor(vh * scale));
  canvas.width = fw;
  canvas.height = fh;
  const ctx = ctxFactory();
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, fw, fh);
  const fromBdFull = await detectWithBarcodeDetector(canvas);
  if (fromBdFull) return fromBdFull;
  const imageData = canvasImageData(canvas);
  if (!imageData) return null;
  return decodeBarcodeFromRgba(imageData.data, imageData.width, imageData.height);
}

/** 浏览器 BarcodeDetector + ZXing 识别图片中的条码/二维码 */
export async function detectBarcodeFromBlob(blob: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const fromBd = await detectWithBarcodeDetector(bitmap);
      if (fromBd) return fromBd;

      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0);
      return detectBarcodeFromCanvas(canvas);
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
