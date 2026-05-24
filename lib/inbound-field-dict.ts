/** 商品入库字典配置（系统设置 → 字典配置 → 商品入库） */

export type InboundDictDataType = "text" | "number";
export type InboundDictControlType = "combobox";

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

/** 内置默认 5 条（序号决定入库页展示顺序） */
export function defaultInboundFieldDict(storeId: string): InboundFieldDictItem[] {
  const base = (sort: number, key: string, label: string, def: string, pool: string, dt: InboundDictDataType): InboundFieldDictItem => ({
    id: `default-${key}`,
    store_id: storeId,
    sort_order: sort,
    field_key: key,
    field_label: label,
    control_type: "combobox",
    default_value: def,
    option_pool: pool,
    data_type: dt,
  });
  return [
    base(1, "sku", "商品编号SKU", "", "", "number"),
    base(2, "name", "商品名称", "", "", "text"),
    base(3, "style", "款式", "", "", "text"),
    base(4, "color", "颜色", "花灰", "花灰,黑色,白色,粉色", "text"),
    base(5, "category", "商品类型", "套装", "套装,上衣,裤子,连衣裙,外套", "text"),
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
}): void {
  if (line.dictFields.sku !== undefined) line.productCode = String(line.dictFields.sku).trim();
  if (line.dictFields.name !== undefined) line.productName = String(line.dictFields.name).trim();
  if (line.dictFields.style !== undefined) line.style = String(line.dictFields.style).trim();
  if (line.dictFields.color !== undefined) line.color = String(line.dictFields.color).trim();
}

/** 入库成功后收集需写入可选值池的新值 */
export function collectLearnValues(
  config: InboundFieldDictItem[],
  lines: { dictFields: Record<string, string> }[]
): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const c of config) {
    map.set(c.field_key, new Set(parseOptionPool(c.option_pool)));
  }
  for (const line of lines) {
    for (const c of config) {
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
    control_type: "combobox",
    default_value: String(row.default_value ?? ""),
    option_pool: String(row.option_pool ?? ""),
    data_type: row.data_type === "number" ? "number" : "text",
  }));
}
