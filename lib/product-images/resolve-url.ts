/** 将库内存储路径转为可访问 URL（走 API 读盘，避免 public 静态路径在生产环境 404） */
export function resolveProductImageUrl(storedPath: string | null | undefined): string {
  const p = storedPath?.trim();
  if (!p) return "";
  if (p.startsWith("blob:") || p.startsWith("data:") || /^https?:\/\//i.test(p)) return p;
  if (p.startsWith("/api/product-images/raw/")) return p;

  const m = p.match(/^\/uploads\/products\/([^/]+)\/([^/?#]+)$/i);
  if (m) {
    const [, storeId, filename] = m;
    return `/api/product-images/raw/${encodeURIComponent(storeId)}/${encodeURIComponent(filename)}`;
  }

  return p.startsWith("/") ? p : `/${p}`;
}

export function resolveProductImageUrls(paths: string[]): string[] {
  return paths.map((p) => resolveProductImageUrl(p)).filter(Boolean);
}
