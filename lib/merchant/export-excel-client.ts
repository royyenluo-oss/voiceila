import { isWechatBrowser } from "@/lib/merchant/is-wechat-browser";

type Sheet = { name: string; rows: Record<string, unknown>[] };

/** 客户端导出 Excel；微信内置浏览器给出提示 */
export async function exportExcelClient(
  filename: string,
  sheets: Sheet[],
  onHint?: (message: string) => void
): Promise<void> {
  if (isWechatBrowser()) {
    onHint?.("微信内下载可能无反馈，请用浏览器打开或在 PC 端导出");
  }
  const { exportWorkbook } = await import("@/lib/excel-export");
  exportWorkbook(filename, sheets);
}
