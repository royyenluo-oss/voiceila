import * as XLSX from "xlsx";

export function exportWorkbook(filename: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeName = sheet.name.replace(/[:\\/?*[\]]/g, "_").slice(0, 31) || "Sheet";
    const data = sheet.rows.length > 0 ? sheet.rows : [{ 说明: "暂无数据" }];
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
