import type { InboundFieldDictItem } from "@/lib/inbound-field-dict";
import {
  buildDictItemsFromIndustryPack,
  getIndustryPack,
  normalizeIndustryCode,
} from "@/lib/industry/field-packs";
import packsData from "./industry-field-packs.json";

type FieldCatalogItem = {
  key: string;
  label: string;
  control: string;
  data_type: string;
  persist: string;
};

type PacksFile = {
  core_fixed_keys: string[];
  field_catalog: FieldCatalogItem[];
  industry_packs: Record<string, { full_keys: string[]; default_visible_keys: string[] }>;
};

const DATA = packsData as PacksFile;
const catalogByKey = new Map(DATA.field_catalog.map((f) => [f.key, f]));

export type TemplateChip = {
  key: string;
  label: string;
  selected: boolean;
  locked: boolean;
};

export function getCoreFixedKeys(): string[] {
  return [...DATA.core_fixed_keys];
}

export function getFieldLabel(key: string): string {
  if (key === "style") return catalogByKey.get(key)?.label ?? "款式";
  return catalogByKey.get(key)?.label ?? key;
}

/** 行业全量字段芯片：核心固定始终 selected+locked；其余按选中态 */
export function listTemplateChips(
  industryCode: string | null | undefined,
  selectedKeys: string[]
): TemplateChip[] {
  const pack = getIndustryPack(industryCode);
  const core = new Set(getCoreFixedKeys());
  const selected = new Set(selectedKeys);
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const k of getCoreFixedKeys()) {
    if (seen.has(k)) continue;
    seen.add(k);
    ordered.push(k);
  }
  for (const k of pack.full_keys) {
    if (seen.has(k)) continue;
    seen.add(k);
    ordered.push(k);
  }
  for (const k of selectedKeys) {
    if (seen.has(k)) continue;
    seen.add(k);
    ordered.push(k);
  }

  return ordered.map((key) => {
    const locked = core.has(key);
    return {
      key,
      label: getFieldLabel(key),
      locked,
      selected: locked || selected.has(key),
    };
  });
}

/** 切换可选字段；核心字段不可取消 */
export function toggleTemplateKey(selectedKeys: string[], key: string): string[] {
  const core = new Set(getCoreFixedKeys());
  if (core.has(key)) {
    const ensured = new Set([...selectedKeys, ...getCoreFixedKeys()]);
    return [...ensured];
  }
  const set = new Set(selectedKeys);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  for (const c of getCoreFixedKeys()) set.add(c);
  return [...set];
}

/**
 * 按选中 keys 生成字典行。
 * 优先复用行业包 seed（含 presets）；再补自定义/额外 key。
 */
export function buildDictFromSelectedKeys(
  storeId: string,
  industryCode: string | null | undefined,
  selectedKeys: string[],
  labelOverrides?: Record<string, string>
): InboundFieldDictItem[] {
  const core = getCoreFixedKeys();
  const wanted = [...new Set([...core, ...selectedKeys])];
  const seed = buildDictItemsFromIndustryPack(storeId, industryCode);
  const byKey = new Map(seed.map((r) => [r.field_key, r]));

  const pack = getIndustryPack(industryCode);
  const presets = (pack as { presets?: Record<string, string[]> }).presets ?? {};

  const rows: InboundFieldDictItem[] = [];
  wanted.forEach((key, idx) => {
    const existing = byKey.get(key);
    if (existing) {
      rows.push({
        ...existing,
        sort_order: idx + 1,
        id: existing.id.startsWith("seed-") ? `seed-${key}` : existing.id,
        field_label: labelOverrides?.[key] ?? existing.field_label,
      });
      return;
    }
    const meta = catalogByKey.get(key);
    const pool = presets[key]?.length
      ? [...new Set(presets[key]!.map((v) => v.trim()).filter(Boolean))].join(",")
      : "";
    rows.push({
      id: `seed-${key}`,
      store_id: storeId,
      sort_order: idx + 1,
      field_key: key,
      field_label: labelOverrides?.[key] ?? meta?.label ?? key,
      control_type: (meta?.control as InboundFieldDictItem["control_type"]) ?? "input",
      default_value: "",
      option_pool: pool,
      data_type: (meta?.data_type as InboundFieldDictItem["data_type"]) ?? "text",
    });
  });
  return rows;
}

/** 应用行业默认简化模板 */
export function applyIndustryDefaultKeys(industryCode: string | null | undefined): string[] {
  const pack = getIndustryPack(industryCode);
  return [...new Set([...getCoreFixedKeys(), ...pack.default_visible_keys])];
}

export function industryCodeOf(raw: string | null | undefined) {
  return normalizeIndustryCode(raw);
}
