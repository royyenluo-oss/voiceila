export type DetectedImageFormat = "jpeg" | "png" | "webp";

export type UploadLimits = {
  maxSizeBytes: number;
  allowedFormats?: readonly DetectedImageFormat[];
};

export class UploadPolicyError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number
  ) {
    super(code);
    this.name = "UploadPolicyError";
  }
}

const MAGIC_BYTES: { format: DetectedImageFormat; bytes: number[] }[] = [
  { format: "jpeg", bytes: [0xff, 0xd8, 0xff] },
  { format: "png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];

export function detectImageFormat(head: Buffer): DetectedImageFormat | null {
  for (const { format, bytes } of MAGIC_BYTES) {
    if (head.length < bytes.length) continue;
    if (bytes.every((b, i) => head[i] === b)) return format;
  }
  if (
    head.length >= 12 &&
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export async function assertImageUpload(
  file: Blob,
  limits: UploadLimits
): Promise<DetectedImageFormat> {
  if (file.size <= 0) {
    throw new UploadPolicyError("EMPTY_FILE", 400);
  }
  if (file.size > limits.maxSizeBytes) {
    throw new UploadPolicyError("FILE_TOO_LARGE", 413);
  }
  const head = Buffer.from(await file.slice(0, 32).arrayBuffer());
  const detected = detectImageFormat(head);
  if (!detected) {
    throw new UploadPolicyError("UNSUPPORTED_IMAGE", 415);
  }
  if (limits.allowedFormats && !limits.allowedFormats.includes(detected)) {
    throw new UploadPolicyError("UNSUPPORTED_IMAGE", 415);
  }
  return detected;
}

export function assertBatchLimits(
  files: File[],
  limits: { maxFiles: number; maxTotalBytes: number }
): void {
  if (files.length > limits.maxFiles) {
    throw new UploadPolicyError("TOO_MANY_FILES", 413);
  }
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > limits.maxTotalBytes) {
    throw new UploadPolicyError("BATCH_TOO_LARGE", 413);
  }
}
