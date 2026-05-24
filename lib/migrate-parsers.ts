import { parseInboundItemsFromOcrText } from "@/lib/inbound-ocr";

export type ConflictMode = "skip" | "overwrite" | "new";

export type MigrateInventoryRow = {
  product_type_name: string;
  style: string;
  product_code: string;
  color: string;
  size: string;
  quantity: number;
  cost_price: number;
  sale_price: number;
};

export type MigrateMemberRow = {
  member_no: string;
  name: string;
  phone: string;
  gender: string;
  birthday: string;
  level: string;
  balance: number;
  points_balance: number;
};

export type MigrateOrderRow = {
  order_no: string;
  customer_name: string;
  line_summary: string;
  total_amount: number;
  pay_method: string;
  order_time: string;
};

function extractNumber(text: string) {
  const m = String(text).replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function normalizeLine(line: string) {
  return line.replace(/[：:]/g, ":").replace(/\s+/g, " ").trim();
}

function parseKeyValue(line: string, keys: string[]) {
  for (const key of keys) {
    const re = new RegExp(`^${key}\\s*:\\s*(.+)$`, "i");
    const m = line.match(re);
    if (m) return m[1].trim();
  }
  return "";
}

/** 从 OCR 文本解析库存行（在 inbound-ocr 规则基础上补充类型名；售价默认等于成本可在预览中改） */
export function parseInventoryFromOcrText(rawText: string): MigrateInventoryRow[] {
  const base = parseInboundItemsFromOcrText(rawText);
  const lines = rawText.split(/\r?\n/).map(normalizeLine).filter(Boolean);
  let typeName = "";
  let globalSale = 0;

  for (const line of lines) {
    if (/^(商品)?类型[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["商品类型", "类型"]);
      if (v) typeName = v;
      continue;
    }
    if (/^(售价|零售价|销售价)[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["售价", "零售价", "销售价"]);
      globalSale = extractNumber(v);
      continue;
    }
  }

  return base.map((b) => {
    const cost = Number(b.costPrice) || 0;
    const sale = globalSale > 0 ? globalSale : cost;
    return {
      product_type_name: typeName,
      style: b.style,
      product_code: (b.productCode || "").trim() || `SKU-${Math.random().toString(36).slice(2, 9)}`,
      color: b.color || "默认",
      size: b.size || "均码",
      quantity: Math.max(1, Math.trunc(b.quantity || 1)),
      cost_price: cost,
      sale_price: Math.max(0, sale),
    };
  });
}

/** 从 OCR 文本解析会员（键值对 + 简单行） */
export function parseMembersFromOcrText(rawText: string): MigrateMemberRow[] {
  const lines = rawText.split(/\r?\n/).map(normalizeLine).filter(Boolean);
  const rows: MigrateMemberRow[] = [];
  let cur: Partial<MigrateMemberRow> = {};

  const flush = () => {
    const no = (cur.member_no || cur.phone || "").trim();
    if (!no && !cur.name) return;
    rows.push({
      member_no: no || `M${Date.now().toString(36)}`,
      name: (cur.name || "").trim(),
      phone: (cur.phone || "").replace(/\s/g, ""),
      gender: (cur.gender || "").trim(),
      birthday: (cur.birthday || "").trim().slice(0, 10),
      level: (cur.level || "普通").trim(),
      balance: Number(cur.balance) || 0,
      points_balance: Math.trunc(Number(cur.points_balance) || 0),
    });
    cur = {};
  };

  for (const line of lines) {
    if (/^会员编号|^卡号|^编号[:\s]/i.test(line)) {
      const v = parseKeyValue(line, ["会员编号", "卡号", "编号"]);
      if (v) cur.member_no = v;
      continue;
    }
    if (/^(姓名|名字)[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["姓名", "名字"]);
      if (v) cur.name = v;
      continue;
    }
    if (/^(手机|电话|手机号)[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["手机", "电话", "手机号"]);
      if (v) cur.phone = v.replace(/\s/g, "");
      continue;
    }
    if (/^性别[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["性别"]);
      if (v) cur.gender = v;
      continue;
    }
    if (/^生日[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["生日"]);
      if (v) cur.birthday = v.replace(/\//g, "-").slice(0, 10);
      continue;
    }
    if (/^等级[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["等级"]);
      if (v) cur.level = v;
      continue;
    }
    if (/^(余额|储值)[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["余额", "储值"]);
      cur.balance = extractNumber(v);
      continue;
    }
    if (/^积分[:\s]/.test(line)) {
      const v = parseKeyValue(line, ["积分"]);
      cur.points_balance = extractNumber(v);
      continue;
    }
    if (/^(---|===|下一页)/.test(line)) {
      flush();
    }
  }
  flush();

  if (rows.length === 0 && lines.length) {
    const joined = lines.join(" ");
    const phoneM = joined.match(/1\d{10}/);
    if (phoneM) {
      rows.push({
        member_no: phoneM[0],
        name: "",
        phone: phoneM[0],
        gender: "",
        birthday: "",
        level: "普通",
        balance: 0,
        points_balance: 0,
      });
    }
  }
  return rows;
}

/** 从 OCR 文本解析历史订单（弱规则，务必在预览中核对） */
export function parseOrdersFromOcrText(rawText: string): MigrateOrderRow[] {
  const lines = rawText.split(/\r?\n/).map(normalizeLine).filter(Boolean);
  const rows: MigrateOrderRow[] = [];
  let order_no = "";
  let customer_name = "";
  let line_summary = "";
  let total_amount = 0;
  let pay_method = "现金";
  let order_time = new Date().toISOString().slice(0, 19).replace("T", " ");

  const flush = () => {
    if (!order_no && total_amount <= 0 && !line_summary.trim()) return;
    rows.push({
      order_no: order_no || `OCR-${Date.now()}-${rows.length}`,
      customer_name: customer_name || "散客",
      line_summary: line_summary || "（OCR 汇总）",
      total_amount: Math.max(0, total_amount),
      pay_method: pay_method || "现金",
      order_time,
    });
    order_no = "";
    customer_name = "";
    line_summary = "";
    total_amount = 0;
    pay_method = "现金";
  };

  for (const line of lines) {
    if (/订单(号|编号)?[:\s]/i.test(line)) {
      if (order_no || total_amount > 0 || line_summary.trim()) flush();
      const v = parseKeyValue(line, ["订单号", "订单编号", "单号"]);
      if (v) order_no = v.replace(/\s/g, "");
      continue;
    }
    if (/客户|会员名[:\s]/i.test(line)) {
      const v = parseKeyValue(line, ["客户", "客户名称", "会员名"]);
      if (v) customer_name = v;
      continue;
    }
    if (/明细|商品|货号/i.test(line) && /:/.test(line)) {
      const v = line.split(/:/).slice(1).join(":").trim();
      if (v) line_summary = v.slice(0, 500);
      continue;
    }
    if (/金额|实付|合计/i.test(line)) {
      const v = parseKeyValue(line, ["订单金额", "金额", "实付", "合计"]);
      const n = extractNumber(v);
      if (n > 0) total_amount = n;
      continue;
    }
    if (/支付/i.test(line)) {
      const v = parseKeyValue(line, ["支付方式", "支付"]);
      if (v) pay_method = v;
      continue;
    }
    if (/开单|时间|日期/i.test(line)) {
      const v = parseKeyValue(line, ["开单时间", "时间", "日期"]);
      if (v) order_time = v.replace(/\//g, "-").slice(0, 19);
      continue;
    }
  }
  flush();
  if (rows.length === 0) {
    const joined = lines.join(" ");
    const amt = extractNumber(joined.match(/(\d+(\.\d+)?)\s*元/)?.[0] ?? "");
    if (amt > 0) {
      rows.push({
        order_no: `OCR-${Date.now()}`,
        customer_name: "散客",
        line_summary: joined.slice(0, 400),
        total_amount: amt,
        pay_method: "现金",
        order_time,
      });
    }
  }
  return rows;
}
