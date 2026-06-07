/** 吊牌 OCR 特征（出现多项则优先走吊牌单条解析） */
export function isTagOcrText(raw: string): boolean {
  const t = raw.replace(/\s+/g, "");
  if (!t) return false;

  const signals = [
    /品名[：:]/,
    /款号[：:]/,
    /货号[：:]/,
    /吊牌价/,
    /零售价/,
    /统一零售价/,
    /RMB/i,
    /执行标准/,
    /安全类别/,
    /检验员/,
    /GB31701/,
    /GB18401/,
    /水洗唛/,
    /成分[：:]/,
    /产品等级/,
  ];
  const hits = signals.filter((re) => re.test(raw) || re.test(t)).length;
  return hits >= 2;
}

/** 判断 OCR 文本是否更像采购/销货清单（严格，避免吊牌误判） */
export function isPurchaseListOcrText(raw: string): boolean {
  const t = raw.replace(/\s+/g, "");
  if (!t) return false;

  // 吊牌特征明显 → 绝不走清单
  if (isTagOcrText(raw)) return false;

  if (/销货清单|采购清单|进货清单|要货清单/.test(t)) return true;

  const hasListHeader =
    (/产品名称|商品名称/.test(t) && /单价/.test(t) && (/数量/.test(t) || /金额/.test(t))) ||
    (/要货单位/.test(t) && /单价/.test(t));

  if (hasListHeader) return true;

  // Markdown / 表格行：至少 2 行「名称 + 数量 + 单价 (+ 金额)」
  let tableProductRows = 0;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /产品名称|商品名称|----/.test(trimmed)) continue;
    if (/运费|合计|总计|小计|要货单位|制单|送货单位/.test(trimmed)) continue;

    if (trimmed.includes("|")) {
      const cells = trimmed.split("|").map((c) => c.trim()).filter(Boolean);
      if (cells.length >= 4 && /[\u4e00-\u9fff]{2,}/.test(cells[0])) {
        const nums = cells.slice(1).join(" ").match(/\d+(?:\.\d+)?/g) ?? [];
        if (nums.length >= 2) tableProductRows++;
      }
      continue;
    }

    // 单行：中文名 + 至少两个独立数字（数量、单价），且不像吊牌标签行
    if (/品名[：:]|款号[：:]|尺码[：:]|颜色[：:]/.test(trimmed)) continue;
    if (/[\u4e00-\u9fff]{2,}/.test(trimmed)) {
      const nums = trimmed.match(/\d+(?:\.\d+)?/g) ?? [];
      if (nums.length >= 2 && nums.length <= 4) tableProductRows++;
    }
  }

  return tableProductRows >= 2;
}
