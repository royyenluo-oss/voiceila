import {
  validateDictValue,
  type InboundFieldDictItem,
} from "@/lib/inbound-field-dict";
import type { InboundLineDraft } from "@/lib/inbound-types";
import { totalInboundQty, lineHasInboundQty } from "@/lib/inbound-size-grid";

export type InboundFieldError = {
  rowId: string;
  fieldKey: string;
  message: string;
};

export function inboundFieldDomId(rowId: string, fieldKey: string): string {
  return `inbound-field-${rowId}-${fieldKey}`;
}

function lineHasContent(line: InboundLineDraft): boolean {
  if (line.productCode.trim() || line.productName.trim() || line.style.trim()) return true;
  if (Object.values(line.dictFields).some((v) => String(v).trim())) return true;
  return lineHasInboundQty(line);
}

function totalQty(line: InboundLineDraft): number {
  return totalInboundQty(line);
}

/** 入库提交前校验，返回字段级错误（可锚点定位） */
export function validateInboundSubmit(
  lines: InboundLineDraft[],
  dictConfig: InboundFieldDictItem[]
): InboundFieldError[] {
  const errors: InboundFieldError[] = [];
  const active = lines.filter(lineHasContent);

  if (active.length === 0) {
    errors.push({ rowId: "", fieldKey: "_global", message: "请至少填写一条有数量的商品" });
    return errors;
  }

  for (const line of active) {
    const sku = line.productCode.trim() || String(line.dictFields.sku ?? "").trim();
    if (!sku) {
      errors.push({ rowId: line.rowId, fieldKey: "sku", message: "请填写商品编号" });
    }

    const name = line.productName.trim() || String(line.dictFields.name ?? "").trim();
    if (!name) {
      errors.push({ rowId: line.rowId, fieldKey: "name", message: "请填写商品名称" });
    }

    const color = line.color.trim() || String(line.dictFields.color ?? "").trim();
    if (!color) {
      errors.push({ rowId: line.rowId, fieldKey: "color", message: "请填写颜色" });
    }

    if (totalQty(line) <= 0) {
      errors.push({ rowId: line.rowId, fieldKey: "size_qty", message: "请至少填写一个尺码数量" });
    }

    const cost = line.costPrice || Number(String(line.dictFields.cost_price ?? "").replace(/,/g, ""));
    if (!Number.isFinite(cost) || cost < 0) {
      errors.push({ rowId: line.rowId, fieldKey: "cost_price", message: "请填写成本价" });
    } else if (totalQty(line) > 0 && cost === 0) {
      errors.push({ rowId: line.rowId, fieldKey: "cost_price", message: "请填写成本价" });
    }

    for (const cfg of dictConfig) {
      if (cfg.data_type === "image" || cfg.field_key === "image") continue;
      const val = String(line.dictFields[cfg.field_key] ?? "").trim();
      const fmtErr = validateDictValue(cfg.data_type, val);
      if (fmtErr) {
        errors.push({ rowId: line.rowId, fieldKey: cfg.field_key, message: fmtErr });
      }
    }
  }

  return errors;
}

export function scrollToInboundFieldError(errors: InboundFieldError[]): void {
  const first = errors.find((e) => e.rowId && e.fieldKey !== "_global");
  if (!first) return;
  const el = document.getElementById(inboundFieldDomId(first.rowId, first.fieldKey));
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.focus({ preventScroll: true });
  }
}

const SUBMIT_FIELD_HINTS: Record<string, string> = {
  sku: "商品编号",
  name: "商品名称",
  color: "颜色",
  size_qty: "尺码数量",
  cost_price: "成本价",
  sale_price: "售价",
  member_sale_price: "会员价",
  barcode: "条码",
};

function fieldLabel(fieldKey: string, dictConfig: InboundFieldDictItem[]): string {
  if (SUBMIT_FIELD_HINTS[fieldKey]) return SUBMIT_FIELD_HINTS[fieldKey];
  return dictConfig.find((c) => c.field_key === fieldKey)?.field_label ?? fieldKey;
}

/** 入库校验 / 系统报错 → 用户可执行的短提示（页面 + 小助手） */
export function formatInboundSubmitUserMessage(
  errors: InboundFieldError[],
  dictConfig: InboundFieldDictItem[],
  lines: InboundLineDraft[]
): string {
  const first = errors[0];
  if (!first) return "提交未通过，请检查表单后重试";

  if (first.fieldKey === "_global") {
    return "请先添加至少一条有数量的商品，再完成入库。";
  }

  const label = fieldLabel(first.fieldKey, dictConfig);
  const lineIdx = lines.findIndex((l) => l.rowId === first.rowId);
  const linePrefix = lineIdx >= 0 ? `商品 ${lineIdx + 1}：` : "";

  if (first.message.includes("须为数字")) {
    return `${linePrefix}请在完成入库前将「${label}」改为正确数字。`;
  }

  return `${linePrefix}请在完成入库前填写${label}。`;
}

/** 接口 / 持久化异常 → 口语化说明 */
export function formatInboundSystemErrorMessage(raw: string): string {
  const t = raw.trim();
  if (!t) return "入库未完成，请稍后重试。";
  if (/duplicate|unique|唯一|已存在|重复/i.test(t)) {
    return "入库未完成：商品编号或条码可能重复，请修改后再提交。";
  }
  if (/未选择门店|门店/i.test(t)) return "请先在顶部选择门店，再完成入库。";
  if (/请/.test(t) && t.length < 80) return t;
  return `入库未完成：${t}，请修改后重试。`;
}
