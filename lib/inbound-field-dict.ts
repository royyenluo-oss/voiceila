/** 商品入库字典配置（系统设置 → 字典配置 → 商品入库） */

export type InboundDictDataType = "text" | "number" | "image";
export type InboundDictControlType = "combobox" | "input" | "image";

export type InboundFieldDictItem = {
  id: string;
  store_id: string;
  sort_order: number;
  field_key: string;
  field_label: string;
  control_type: InboundDictControlType;
  default_value: string;
  option_pool: string;
  data_type: InboundDictDataType;
};

export const INBOUND_DICT_SCOPE = "inbound";

const SIZE_POOL_DEFAULT = "80,90,100,110,120,130";

/** 内置默认 11 条（与商品入库页字段一致；按门店保存后全店账号共享） */
export function defaultInboundFieldDict(storeId: string): InboundFieldDictItem[] {
  const base = (
    sort: number,
    key: string,
    label: string,
    control: InboundDictControlType,
    def: string,
    pool: string,
    dt: InboundDictDataType
  ): InboundFieldDictItem => ({
    id: `default-${key}`,
    store_id: storeId,
    sort_order: sort,
    field_key: key,
    field_label: label,
    control_type: control,
    default_value: def,
    option_pool: pool,
    data_type: dt,
  });
  return [
    base(1, "image", "图片", "image", "", "", "image"),
    base(2, "barcode", "条码", "input", "", "", "text"),
    base(3, "sku", "商品编号SKU", "input", "", "", "text"),
    base(4, "name", "商品名称", "combobox", "", "", "text"),
    base(5, "style", "款式", "combobox", "", "", "text"),
    base(6, "color", "颜色", "combobox", "花灰", "花灰,黑色,白色,粉色", "text"),
    base(7, "category", "商品类型", "combobox", "套装", "套装,上衣,裤子,连衣裙,外套", "text"),
    base(8, "size", "尺码", "combobox", "", SIZE_POOL_DEFAULT, "text"),
    base(9, "cost_price", "成本价", "input", "", "", "number"),
    base(10, "sale_price", "售价", "input", "", "", "number"),
    base(11, "member_sale_price", "会员价", "input", "", "", "number"),
  ];
}

export function parseOptionPool(pool: string): string[] {
  if (!pool.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of pool.split(/[,，、\n|]/g)) {
    const t = part.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

export function stringifyOptionPool(values: string[]): string {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))].join(",");
}

export function appendToOptionPool(pool: string, newValues: string[]): string {
  const merged = [...parseOptionPool(pool)];
  const seen = new Set(merged);
  for (const v of newValues) {
    const t = v.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    merged.push(t);
  }
  return stringifyOptionPool(merged);
}

export function sortDictItems(items: InboundFieldDictItem[]): InboundFieldDictItem[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order || a.field_key.localeCompare(b.field_key));
}

/** 校验单值是否符合数据类型 */
export function validateDictValue(dataType: InboundDictDataType, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (dataType === "number") {
    if (!/^-?\d+(\.\d+)?$/.test(v.replace(/,/g, ""))) return "须为数字";
  }
  if (dataType === "image") return null;
  return null;
}

/** 从字典行生成空白 dictFields */
export function emptyDictFieldsFromConfig(config: InboundFieldDictItem[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of sortDictItems(config)) {
    out[c.field_key] = c.default_value.trim();
  }
  return out;
}

/** 将 dictFields 同步到 InboundLineDraft 固定字段 */
export function syncLineLegacyFromDict(line: {
  dictFields: Record<string, string>;
  productCode: string;
  productName: string;
  style: string;
  color: string;
  barcode?: string;
  costPrice?: number;
  salePrice?: number;
  memberSalePrice?: number;
}): void {
  if (line.dictFields.sku !== undefined) line.productCode = String(line.dictFields.sku).trim();
  if (line.dictFields.name !== undefined) line.productName = String(line.dictFields.name).trim();
  if (line.dictFields.style !== undefined) line.style = String(line.dictFields.style).trim();
  if (line.dictFields.color !== undefined) line.color = String(line.dictFields.color).trim();
  if (line.barcode !== undefined && line.dictFields.barcode !== undefined) {
    line.barcode = String(line.dictFields.barcode).trim();
  }
  const cost = line.dictFields.cost_price?.trim();
  if (cost && line.costPrice !== undefined) line.costPrice = Number(cost.replace(/,/g, "")) || 0;
  const sale = line.dictFields.sale_price?.trim();
  if (sale && line.salePrice !== undefined) line.salePrice = Number(sale.replace(/,/g, "")) || 0;
  const member = line.dictFields.member_sale_price?.trim();
  if (member && line.memberSalePrice !== undefined) {
    line.memberSalePrice = Number(member.replace(/,/g, "")) || 0;
  }
}

/** 入库成功后收集需写入可选值池的新值 */
export function collectLearnValues(
  config: InboundFieldDictItem[],
  lines: { dictFields: Record<string, string> }[]
): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const c of config) {
    if (c.control_type !== "combobox") continue;
    map.set(c.field_key, new Set(parseOptionPool(c.option_pool)));
  }
  for (const line of lines) {
    for (const c of config) {
      if (c.control_type !== "combobox") continue;
      const v = String(line.dictFields[c.field_key] ?? "").trim();
      if (!v) continue;
      map.get(c.field_key)?.add(v);
    }
  }
  const out = new Map<string, string[]>();
  for (const c of config) {
    const set = map.get(c.field_key);
    if (!set) continue;
    const pool = parseOptionPool(c.option_pool);
    const added = [...set].filter((v) => !pool.includes(v));
    if (added.length) out.set(c.field_key, added);
  }
  return out;
}

export function exportDictJson(items: InboundFieldDictItem[]): string {
  return JSON.stringify(
    sortDictItems(items).map(({ id: _id, store_id: _sid, ...rest }) => rest),
    null,
    2
  );
}

function normalizeControlType(v: unknown): InboundDictControlType {
  if (v === "image") return "image";
  if (v === "input") return "input";
  return "combobox";
}

function normalizeDataType(v: unknown): InboundDictDataType {
  if (v === "number") return "number";
  if (v === "image") return "image";
  return "text";
}

export function importDictJson(
  storeId: string,
  raw: string,
  existingIds?: Map<string, string>
): InboundFieldDictItem[] {
  const parsed = JSON.parse(raw) as Partial<InboundFieldDictItem>[];
  if (!Array.isArray(parsed)) throw new Error("JSON 须为数组");
  return parsed.map((row, i) => ({
    id: existingIds?.get(String(row.field_key)) ?? `import-${i}-${row.field_key}`,
    store_id: storeId,
    sort_order: Number(row.sort_order) || i + 1,
    field_key: String(row.field_key ?? "").trim(),
    field_label: String(row.field_label ?? row.field_key ?? "").trim(),
    control_type: normalizeControlType(row.control_type),
    default_value: String(row.default_value ?? ""),
    option_pool: String(row.option_pool ?? ""),
    data_type: normalizeDataType(row.data_type),
  }));
}
