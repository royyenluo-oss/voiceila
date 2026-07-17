import { regionData } from "element-china-area-data";

export type RegionTriple = { province: string; city: string; district: string };

/** 与旧版页面默认一致：广东省 / 广州市 / 天河区；若数据集中不存在则退回首条省市区 */
export function getPreferredDefaultRegion(): RegionTriple {
  const gd = regionData.find((p) => p.label === "广东省");
  const gz = gd?.children?.find((c) => c.label === "广州市");
  const th = gz?.children?.find((a) => a.label === "天河区");
  if (gd && gz && th) {
    return { province: gd.label, city: gz.label, district: th.label };
  }
  const p0 = regionData[0];
  const c0 = p0?.children?.[0];
  const d0 = c0?.children?.[0];
  if (p0 && c0 && d0) {
    return { province: p0.label, city: c0.label, district: d0.label };
  }
  return { province: "", city: "", district: "" };
}

function norm(s: string) {
  return s.replace(/\s+/g, "").replace(/省|市|自治区|壮族自治区|回族自治区|维吾尔自治区|特别行政区|区|县|旗|自治县|自治旗|林区/g, "");
}

function labelMatch(a: string, b: string) {
  const A = a.trim();
  const B = b.trim();
  if (!A || !B) return false;
  if (A === B) return true;
  if (A.includes(B) || B.includes(A)) return true;
  return norm(A) === norm(B);
}

export function listProvinceLabels(): string[] {
  return regionData.map((p) => p.label);
}

export function listCityLabels(provinceLabel: string): string[] {
  const p = regionData.find((x) => x.label === provinceLabel);
  return (p?.children ?? []).map((c) => c.label);
}

export function listDistrictLabels(provinceLabel: string, cityLabel: string): string[] {
  const p = regionData.find((x) => x.label === provinceLabel);
  const c = p?.children?.find((x) => x.label === cityLabel);
  return (c?.children ?? []).map((a) => a.label);
}

export type ParsedChinaAddress =
  | { matched: true; province: string; city: string; district: string; detail: string }
  | { matched: false; detail: string };

const MUNICIPALITIES = new Set(["北京市", "上海市", "天津市", "重庆市"]);

function isMunicipality(label: string) {
  return MUNICIPALITIES.has(label.trim());
}

/** 将地图返回的省市区对齐到 element-china-area-data 标准标签 */
export function resolveRegionTriple(
  provinceRaw: string,
  cityRaw: string,
  districtRaw: string
): RegionTriple | null {
  const district = districtRaw.trim();
  if (!district) return null;

  for (const prov of regionData) {
    if (!labelMatch(prov.label, provinceRaw) && !labelMatch(prov.label, cityRaw)) continue;
    const municipality = isMunicipality(prov.label);
    for (const city of prov.children ?? []) {
      if (!municipality && cityRaw.trim() && !labelMatch(city.label, cityRaw)) continue;
      for (const area of city.children ?? []) {
        if (labelMatch(area.label, district)) {
          return { province: prov.label, city: city.label, district: area.label };
        }
      }
    }
  }
  return null;
}

/**
 * 解析无空格拼接地址，如「上海市上海市黄浦区南京东路620号」。
 */
export function parseEmbeddedChinaAddress(addr: string): ParsedChinaAddress {
  const raw = addr.trim();
  if (!raw) return { matched: false, detail: "" };

  let best: ParsedChinaAddress | null = null;
  let bestLen = 0;

  for (const prov of regionData) {
    if (!raw.includes(prov.label) && !raw.includes(prov.label.replace(/市$/, ""))) continue;
    for (const city of prov.children ?? []) {
      for (const area of city.children ?? []) {
        const prefix = `${prov.label}${city.label}${area.label}`;
        const prefixAlt = isMunicipality(prov.label)
          ? `${prov.label}${prov.label}${area.label}`
          : prefix;
        for (const candidate of [prefix, prefixAlt]) {
          if (raw.startsWith(candidate) && candidate.length > bestLen) {
            bestLen = candidate.length;
            best = {
              matched: true,
              province: prov.label,
              city: city.label,
              district: area.label,
              detail: raw.slice(candidate.length).trim(),
            };
          }
        }
      }
    }
  }

  return best ?? { matched: false, detail: raw };
}

/**
 * 解析 `省 市 区 详细` 空格拼接地址（与 buildAddress 对称）。
 * 匹配成功返回省市区与剩余详细；失败时只返回 detail=原文，不改动调用方已有省市区 state。
 */
export function parseSpaceSeparatedAddress(addr: string): ParsedChinaAddress {
  const raw = addr.trim();
  if (!raw) return { matched: false, detail: "" };
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length < 3) {
    return { matched: false, detail: raw };
  }
  const pWant = parts[0];
  const cWant = parts[1];
  const dWant = parts[2];
  const detail = parts.slice(3).join(" ");

  for (const prov of regionData) {
    if (!labelMatch(prov.label, pWant)) continue;
    for (const city of prov.children ?? []) {
      if (!labelMatch(city.label, cWant)) continue;
      for (const area of city.children ?? []) {
        if (!labelMatch(area.label, dWant)) continue;
        return {
          matched: true,
          province: prov.label,
          city: city.label,
          district: area.label,
          detail,
        };
      }
    }
  }
  return { matched: false, detail: raw };
}
