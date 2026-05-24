export type OcrInboundItem = {
  productCode: string;
  style: string;
  color: string;
  size: string;
  quantity: number;
  costPrice: number;
};

function extractNumber(text: string) {
  const m = text.match(/-?\d+(\.\d+)?/);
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

export function parseInboundItemsFromOcrText(rawText: string) {
  const lines = rawText
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter(Boolean);

  const items: OcrInboundItem[] = [];
  let current: OcrInboundItem = {
    productCode: "",
    style: "",
    color: "",
    size: "",
    quantity: 0,
    costPrice: 0,
  };

  const flush = () => {
    if (!current.style && !current.productCode) return;
    if (current.quantity <= 0) current.quantity = 1;
    items.push({ ...current });
    current = {
      productCode: "",
      style: "",
      color: "",
      size: "",
      quantity: 0,
      costPrice: 0,
    };
  };

  for (const line of lines) {
    if (/^(商品|货品)?名称[:\s]/.test(line) || /^款式[:\s]/.test(line)) {
      const value = parseKeyValue(line, ["商品名称", "货品名称", "名称", "款式"]);
      if (value) current.style = value;
      continue;
    }
    if (/^(商品)?编号[:\s]/.test(line) || /^SKU[:\s]/i.test(line)) {
      const value = parseKeyValue(line, ["商品编号", "编号", "SKU", "sku"]);
      if (value) current.productCode = value;
      continue;
    }
    if (/^颜色[:\s]/.test(line)) {
      const value = parseKeyValue(line, ["颜色"]);
      if (value) current.color = value;
      continue;
    }
    if (/^(尺码|码数)[:\s]/.test(line)) {
      const value = parseKeyValue(line, ["尺码", "码数"]);
      if (value) current.size = value;
      continue;
    }
    if (/^(数量|件数)[:\s]/.test(line)) {
      const value = parseKeyValue(line, ["数量", "件数"]);
      current.quantity = extractNumber(value);
      continue;
    }
    if (/^(成本价|成本|进价)[:\s]/.test(line)) {
      const value = parseKeyValue(line, ["成本价", "成本", "进价"]);
      current.costPrice = extractNumber(value);
      continue;
    }

    // Common split lines: style code color size qty cost
    const tokens = line.split(/\s+/);
    if (tokens.length >= 5 && /\d/.test(tokens[0] + tokens[1] + tokens[2] + tokens[3] + tokens[4])) {
      const maybeQty = extractNumber(tokens[tokens.length - 2] ?? "");
      const maybeCost = extractNumber(tokens[tokens.length - 1] ?? "");
      if (maybeQty > 0 || maybeCost > 0) {
        current.productCode = current.productCode || tokens[0];
        current.style = current.style || tokens[1] || "";
        current.color = current.color || tokens[2] || "";
        current.size = current.size || tokens[3] || "";
        current.quantity = current.quantity || maybeQty || 1;
        current.costPrice = current.costPrice || maybeCost || 0;
      }
    }

    if (/^(合计|总计|小计)/.test(line) || /^-{3,}$/.test(line)) {
      flush();
    }
  }

  flush();
  return items;
}
