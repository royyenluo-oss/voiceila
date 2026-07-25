import type {
  InboundDictControlType,
  InboundDictDataType,
  InboundFieldDictItem,
} from "@/lib/inbound-field-dict";
import packsData from "./industry-field-packs.json";

export const DEFAULT_INDUSTRY_CODE = "clothing" as const;

export type IndustryCode =
  | "clothing"
  | "hardware"
  | "beauty"
  | "snacks"
  | "digital_3c"
  | "general"
  | "building"
  | "maternity";

type FieldCatalogItem = {
  key: string;
  label: string;
  control: InboundDictControlType;
  data_type: InboundDictDataType;
  persist: string;
};

type IndustryPackJson = {
  code: string;
  name: string;
  fit_score?: string;
  scenes?: string;
  default_visible_keys: string[];
  full_keys: string[];
  variant?: Record<string, unknown>;
  presets?: Record<string, string[]>;
  notes?: string | null;
};

type PacksFile = {
  core_fixed_keys: string[];
  field_catalog: FieldCatalogItem[];
  industry_packs: Record<string, IndustryPackJson>;
};

const DATA = packsData as PacksFile;

/** 注册可选行业（顺序与产品表一致；服装默认排第一） */
export const INDUSTRY_OPTIONS: { code: IndustryCode; label: string; scenes?: string }[] = [
  { code: "clothing", label: "服装饰品", scenes: DATA.industry_packs.clothing?.scenes },
  { code: "hardware", label: "五金", scenes: DATA.industry_packs.hardware?.scenes },
  { code: "beauty", label: "日化美妆", scenes: DATA.industry_packs.beauty?.scenes },
  { code: "snacks", label: "休闲食品", scenes: DATA.industry_packs.snacks?.scenes },
  { code: "digital_3c", label: "3C数码配件", scenes: DATA.industry_packs.digital_3c?.scenes },
  { code: "general", label: "日用百货", scenes: DATA.industry_packs.general?.scenes },
  { code: "building", label: "建材管材", scenes: DATA.industry_packs.building?.scenes },
  { code: "maternity", label: "母婴用品", scenes: DATA.industry_packs.maternity?.scenes },
];

const VALID = new Set<string>(INDUSTRY_OPTIONS.map((o) => o.code));

const catalogByKey = new Map(DATA.field_catalog.map((f) => [f.key, f]));

/** 旧值 other → 日用百货；非法/空 → 服装 */
export function normalizeIndustryCode(raw: string | null | undefined): IndustryCode {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "other") return "general";
  if (VALID.has(v)) return v as IndustryCode;
  return DEFAULT_INDUSTRY_CODE;
}

export function isValidIndustryCode(raw: string | null | undefined): boolean {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  return VALID.has(v);
}

export function getIndustryPack(code: string | null | undefined): IndustryPackJson {
  const normalized = normalizeIndustryCode(code);
  const pack = DATA.industry_packs[normalized];
  if (!pack) {
    return DATA.industry_packs[DEFAULT_INDUSTRY_CODE]!;
  }
  return pack;
}

function stringifyPool(values: string[] | undefined): string {
  if (!values?.length) return "";
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))].join(",");
}

/** 按行业简化字段生成门店 inbound_field_dict 行（仅 default_visible） */
export function buildDictItemsFromIndustryPack(
  storeId: string,
  industryCode: string | null | undefined
): InboundFieldDictItem[] {
  const pack = getIndustryPack(industryCode);
  const presets = pack.presets ?? {};
  const items: InboundFieldDictItem[] = [];

  pack.default_visible_keys.forEach((key, idx) => {
    const meta = catalogByKey.get(key);
    const label = meta?.label ?? key;
    const control = (meta?.control ?? "input") as InboundDictControlType;
    const dataType = (meta?.data_type ?? "text") as InboundDictDataType;
    const pool = stringifyPool(presets[key]);
    let defaultValue = "";
    if (key === "color" && presets.color?.[0]) defaultValue = presets.color[0];
    if (key === "category" && presets.category?.[0]) defaultValue = presets.category[0];

    items.push({
      id: `seed-${key}`,
      store_id: storeId,
      sort_order: idx + 1,
      field_key: key,
      field_label: label,
      control_type: control,
      default_value: defaultValue,
      option_pool: pool,
      data_type: dataType,
    });
  });

  return items;
}

export function industryLabel(code: string | null | undefined): string {
  const normalized = normalizeIndustryCode(code);
  return INDUSTRY_OPTIONS.find((o) => o.code === normalized)?.label ?? normalized;
}
