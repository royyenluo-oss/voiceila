import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from "@zxing/library";

const FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
];

function createReader() {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

let sharedReader: MultiFormatReader | null = null;

function getReader() {
  if (!sharedReader) sharedReader = createReader();
  return sharedReader;
}

function luminanceFromRgba(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    out[j] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
  }
  return out;
}

function tryDecodeRegion(
  reader: MultiFormatReader,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  cw: number,
  ch: number
): string | null {
  if (cw < 8 || ch < 8) return null;
  const cropped = new Uint8ClampedArray(cw * ch * 4);
  for (let row = 0; row < ch; row++) {
    const src = ((y + row) * width + x) * 4;
    cropped.set(data.subarray(src, src + cw * 4), row * cw * 4);
  }
  const lum = luminanceFromRgba(cropped, cw, ch);
  try {
    reader.reset();
    const result = reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, cw, ch))));
    const text = result.getText()?.trim();
    return text || null;
  } catch {
    return null;
  }
}

/** 纯 RGBA 像素解码（Node/浏览器均可），优先全图再尝试中部裁剪 */
export function decodeBarcodeFromRgba(data: Uint8ClampedArray, width: number, height: number): string | null {
  if (!data?.length || width <= 0 || height <= 0) return null;
  const reader = getReader();
  const full = tryDecodeRegion(reader, data, width, height, 0, 0, width, height);
  if (full) return full;

  const crops: Array<[number, number, number, number]> = [
    [0, Math.floor(height * 0.2), width, Math.floor(height * 0.6)],
    [Math.floor(width * 0.05), Math.floor(height * 0.3), Math.floor(width * 0.9), Math.floor(height * 0.4)],
    [Math.floor(width * 0.1), Math.floor(height * 0.4), Math.floor(width * 0.8), Math.floor(height * 0.2)],
  ];
  for (const [x, y, cw, ch] of crops) {
    const hit = tryDecodeRegion(reader, data, width, height, x, y, cw, ch);
    if (hit) return hit;
  }
  return null;
}
