export function mergeBarcodes(existing: string[], ...incoming: string[]): string[] {
  const set = new Set<string>();
  for (const b of existing) {
    const t = b.trim();
    if (t) set.add(t);
  }
  for (const b of incoming) {
    const t = b.trim();
    if (t) set.add(t);
  }
  return [...set];
}

export function primaryBarcode(barcodes: string[]): string {
  return barcodes[0]?.trim() ?? "";
}

export function buildProductImageFilename(storeId: string, productCode: string, ts = Date.now()) {
  const safeCode = productCode.replace(/[^\w\-./]/g, "_").slice(0, 64) || "unknown";
  return `${storeId}_${safeCode}_${ts}`;
}
