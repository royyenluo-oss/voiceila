import { listCityLabels, listDistrictLabels, listProvinceLabels } from "@/lib/china-region";
import type { PickedLocation } from "@/lib/onboarding/picked-location";

type Props = {
  value: PickedLocation | null;
  onChange: (loc: PickedLocation) => void;
  disabled?: boolean;
  variant?: "h5" | "pc";
};

/** 省市区手选（地图不可用时的兜底） */
export function RegionCascadeSelect({ value, onChange, disabled, variant = "pc" }: Props) {
  const province = value?.province ?? "";
  const city = value?.city ?? "";
  const district = value?.district ?? "";
  const provinces = listProvinceLabels();
  const cities = province ? listCityLabels(province) : [];
  const districts = province && city ? listDistrictLabels(province, city) : [];
  const fieldClass = variant === "h5" ? "onboarding-h5-select" : "onboarding-input";
  const wrapClass = variant === "h5" ? "onboarding-h5-field onboarding-h5-field--select" : "onboarding-field";

  function patch(next: Partial<PickedLocation>) {
    onChange({
      poiName: value?.poiName ?? "",
      address: value?.address ?? "",
      province: next.province ?? province,
      city: next.city ?? city,
      district: next.district ?? district,
      latitude: value?.latitude ?? 0,
      longitude: value?.longitude ?? 0,
      ...next,
    });
  }

  return (
    <div className={variant === "h5" ? "onboarding-region-cascade onboarding-region-cascade--h5" : "onboarding-region-cascade"}>
      <div className={wrapClass}>
        <select
          className={fieldClass}
          value={province}
          disabled={disabled}
          aria-label="省"
          onChange={(e) => {
            const p = e.target.value;
            const firstCity = listCityLabels(p)[0] ?? "";
            const firstDist = firstCity ? listDistrictLabels(p, firstCity)[0] ?? "" : "";
            patch({ province: p, city: firstCity, district: firstDist });
          }}
        >
          <option value="">请选择省</option>
          {provinces.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <div className={wrapClass}>
        <select
          className={fieldClass}
          value={city}
          disabled={disabled || !province}
          aria-label="市"
          onChange={(e) => {
            const c = e.target.value;
            const firstDist = listDistrictLabels(province, c)[0] ?? "";
            patch({ city: c, district: firstDist });
          }}
        >
          <option value="">请选择市</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className={wrapClass}>
        <select
          className={fieldClass}
          value={district}
          disabled={disabled || !city}
          aria-label="区"
          onChange={(e) => patch({ district: e.target.value })}
        >
          <option value="">请选择区</option>
          {districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
