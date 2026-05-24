import * as XLSX from "xlsx-js-style";
import type { MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

const redHeader = {
  font: { bold: true, color: { rgb: "FFFF0000" } },
};

function styleHeaderRow(ws: XLSX.WorkSheet, redCol0Based: number[]) {
  for (const c of redCol0Based) {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    const cell = ws[addr];
    if (!cell) continue;
    cell.s = redHeader as XLSX.CellStyle;
  }
}

function appendSheet(wb: XLSX.WorkBook, name: string, ws: XLSX.WorkSheet) {
  const safe = name.replace(/[:\\/?*[\]]/g, "_").slice(0, 31) || "Sheet";
  XLSX.utils.book_append_sheet(wb, ws, safe);
}

export function downloadMigrateInventoryTemplate() {
  const wb = XLSX.utils.book_new();
  const ins = XLSX.utils.aoa_to_sheet([
    ["项", "说明"],
    ["必填字段", "商品名称、条码、颜色、尺码、数量、售价（模板表头已标红）；商品类型、成本价选填"],
    ["唯一性", "同一门店 条码+颜色+尺码 唯一；重复时由「跳过重复 / 覆盖更新 / 仅新增」处理"],
    ["工作表", "请在「库存导入」Sheet 中从第 2 行开始填写；勿改第 1 列表头关键字"],
  ]);
  appendSheet(wb, "填写说明", ins);

  const data: (string | number)[][] = [
    ["商品类型", "商品名称", "条码", "颜色", "尺码", "数量", "成本价", "售价"],
    ["上衣", "示例-T恤", "6900000000001", "白色", "M", 10, 39, 99],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  styleHeaderRow(ws, [1, 2, 3, 4, 5, 7]);
  ws["!cols"] = [{ wch: 12 }, { wch: 20 }, { wch: 18 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 10 }];
  appendSheet(wb, "库存导入", ws);
  XLSX.writeFile(wb, `Voiceila库存导入模板_${Date.now()}.xlsx`);
}

export function downloadMigrateOrderTemplate() {
  const wb = XLSX.utils.book_new();
  const ins = XLSX.utils.aoa_to_sheet([
    ["项", "说明"],
    ["用途", "导入历史订单档案，不扣减当前库存"],
    ["必填", "订单编号、订单金额、开单时间（标红）；客户/明细/支付选填"],
    ["支付", "支持：现金、微信、支付宝、银行卡（含关键字即可）"],
  ]);
  appendSheet(wb, "填写说明", ins);
  const data: (string | number)[][] = [
    ["订单编号", "客户名称", "商品明细", "订单金额", "支付方式", "开单时间"],
    ["HS20250101001", "张三", "连衣裙×1；外套×1", 368, "微信", "2025-01-10 15:20:00"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  styleHeaderRow(ws, [0, 3, 5]);
  ws["!cols"] = [{ wch: 18 }, { wch: 12 }, { wch: 36 }, { wch: 12 }, { wch: 12 }, { wch: 20 }];
  appendSheet(wb, "订单导入", ws);
  XLSX.writeFile(wb, `Voiceila订单导入模板_${Date.now()}.xlsx`);
}

export function downloadMigrateMemberTemplate() {
  const wb = XLSX.utils.book_new();
  const ins = XLSX.utils.aoa_to_sheet([
    ["项", "说明"],
    ["必填其一", "会员编号 或 手机号（标红列至少填一列）"],
    ["冲突", "与系统中会员编号或手机号重复时按策略处理"],
    ["生日", "YYYY-MM-DD"],
  ]);
  appendSheet(wb, "填写说明", ins);
  const data: (string | number)[][] = [
    ["会员编号", "姓名", "手机号", "性别", "生日", "等级", "余额", "积分"],
    ["VIP001", "李四", "13800138000", "女", "1990-05-01", "普通", 0, 100],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  styleHeaderRow(ws, [0, 2]);
  ws["!cols"] = [{ wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 8 }];
  appendSheet(wb, "会员导入", ws);
  XLSX.writeFile(wb, `Voiceila会员导入模板_${Date.now()}.xlsx`);
}

/** 将当前预览导出为与模板列一致的多 Sheet 工作簿（便于二次编辑） */
export function downloadMigratePreviewWorkbook(
  filename: string,
  kind: "inventory" | "order" | "member",
  inv: MigrateInventoryRow[],
  ord: MigrateOrderRow[],
  mem: MigrateMemberRow[]
) {
  const wb = XLSX.utils.book_new();
  if (kind === "inventory") {
    const rows = inv.map((r) => ({
      商品类型: r.product_type_name,
      商品名称: r.style,
      条码: r.product_code,
      颜色: r.color,
      尺码: r.size,
      数量: r.quantity,
      成本价: r.cost_price,
      售价: r.sale_price,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 商品名称: "" }]);
    appendSheet(wb, "库存导入", ws);
  } else if (kind === "order") {
    const rows = ord.map((r) => ({
      订单编号: r.order_no,
      客户名称: r.customer_name,
      商品明细: r.line_summary,
      订单金额: r.total_amount,
      支付方式: r.pay_method,
      开单时间: r.order_time,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 订单编号: "" }]);
    appendSheet(wb, "订单导入", ws);
  } else {
    const rows = mem.map((r) => ({
      会员编号: r.member_no,
      姓名: r.name,
      手机号: r.phone,
      性别: r.gender,
      生日: r.birthday,
      等级: r.level,
      余额: r.balance,
      积分: r.points_balance,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 会员编号: "" }]);
    appendSheet(wb, "会员导入", ws);
  }
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
