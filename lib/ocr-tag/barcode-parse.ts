/** 条码：EAN 纯数字 8–13 位，或 Code128 等字母数字混合码 */
export const BARCODE_MIN_LEN = 6;
export const BARCODE_MAX_LEN = 32;
export const EAN_MIN_LEN = 8;
export const EAN_MAX_LEN = 13;

export function normalizeBarcodeToken(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s/g, "")
    .replace(/[^A-Za-z0-9\-]/g, "");
}

/** 是否为有效条码 token（数字 EAN 或字母数字混合） */
export function isValidBarcodeToken(raw: string): boolean {
  const t = normalizeBarcodeToken(raw);
  if (!t || t.length < BARCODE_MIN_LEN || t.length > BARCODE_MAX_LEN) return false;
  if (!/^[A-Za-z0-9\-]+$/.test(t)) return false;

  const digits = t.replace(/\D/g, "");
  if (/^\d+$/.test(t)) {
    return t.length >= EAN_MIN_LEN && t.length <= EAN_MAX_LEN;
  }

  const letters = t.replace(/[^A-Za-z]/g, "");
  return letters.length >= 1 && digits.length >= 1;
}

export function isNumericEanBarcode(raw: string): boolean {
  const t = normalizeBarcodeToken(raw);
  return /^\d{8,13}$/.test(t);
}

/** 款号/条码下方印刷的 SKU 扩展码，非 EAN 扫描值 */
export function isLikelyStyleSkuBarcode(raw: string): boolean {
  const s = normalizeBarcodeToken(raw);
  if (!s || isNumericEanBarcode(s)) return false;
  if (/^[A-Za-z0-9]+-[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(s) && /[A-Za-z]/.test(s)) return true;
  return false;
}

/** 吊牌页脚批次噪声，如 R00054F0 */
export function isLikelyFooterNoiseBarcode(raw: string): boolean {
  const s = normalizeBarcodeToken(raw);
  return /^R\d{4,}[A-Z]?\d*$/i.test(s);
}

/** OCR 独立一行上的 EAN 数字条码（扫码枪可读） */
export function collectEanBarcodesFromText(full: string): string[] {
  const seen = new Set<string>();
  for (const line of full.split(/\r?\n/)) {
    const compact = line.replace(/\s/g, "").trim();
    if (/^\d{8,13}$/.test(compact)) seen.add(compact);
  }
  return [...seen];
}

/** 多个候选：优先 EAN 纯数字（扫码值），否则有效字母数字码 */
export function pickBestBarcodeCandidate(...candidates: string[]): string {
  const normalized = candidates.map(normalizeBarcodeToken).filter(Boolean);

  const eans = normalized.filter(isNumericEanBarcode);
  if (eans.length > 0) {
    eans.sort((a, b) => {
      const score = (x: string) => (x.length >= 12 ? 100 + x.length : x.length);
      return score(b) - score(a);
    });
    return eans[0]!;
  }

  let best = "";
  for (const t of normalized) {
    if (!isValidBarcodeToken(t)) continue;
    if (isLikelyStyleSkuBarcode(t)) continue;
    if (isLikelyFooterNoiseBarcode(t)) continue;
    if (t.length > best.length || (t.length === best.length && t > best)) best = t;
  }
  return best;
}

/** 从 OCR 全文 + LLM/规则候选合并条码 */
export function pickBestBarcodeFromOcrText(full: string, ...candidates: string[]): string {
  const eans = collectEanBarcodesFromText(full);
  if (eans.length > 0) return pickBestBarcodeCandidate(...eans);
  return pickBestBarcodeCandidate(...candidates);
}
