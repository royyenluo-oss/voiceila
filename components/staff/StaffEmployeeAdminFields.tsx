"use client";

import { STAFF_JOB_TITLES, STAFF_MENU_OPTIONS, type StaffMenuKey } from "@/lib/staff/menu-permissions";

export type StaffPickerOption = {
  id: string;
  displayName: string;
  employeeNo: string | null;
  phone: string;
};

export type StaffAdminFormValues = {
  systemRole: "super" | "regular";
  menuPermissions: StaffMenuKey[];
  jobTitle: string;
  superiorId: string;
  subordinateIds: string[];
};

export const emptyStaffAdminForm = (): StaffAdminFormValues => ({
  systemRole: "regular",
  menuPermissions: ["crm"],
  jobTitle: "",
  superiorId: "",
  subordinateIds: [],
});

type Props = {
  values: StaffAdminFormValues;
  onChange: (patch: Partial<StaffAdminFormValues>) => void;
  employeeOptions: StaffPickerOption[];
  excludeEmployeeId?: string;
};

export function StaffEmployeeAdminFields({ values, onChange, employeeOptions, excludeEmployeeId }: Props) {
  const options = employeeOptions.filter((e) => e.id !== excludeEmployeeId);
  const isSuper = values.systemRole === "super";

  function toggleMenu(key: StaffMenuKey) {
    const set = new Set(values.menuPermissions);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    const next = [...set];
    onChange({ menuPermissions: next.length ? next : ["crm"] });
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h4 className="text-sm font-semibold text-slate-800">组织与权限</h4>

      <label className="block text-sm">
        系统权限
        <select
          value={values.systemRole}
          onChange={(e) =>
            onChange({
              systemRole: e.target.value === "super" ? "super" : "regular",
              menuPermissions: e.target.value === "super" ? STAFF_MENU_OPTIONS.map((m) => m.key) : values.menuPermissions,
            })
          }
          className="mt-1 w-full rounded-lg border px-3 py-2"
        >
          <option value="super">超级管理员（全部功能）</option>
          <option value="regular">普通用户（按模块授权）</option>
        </select>
      </label>

      {!isSuper ? (
        <div className="text-sm">
          <p className="mb-2 text-slate-600">可见菜单模块</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {STAFF_MENU_OPTIONS.filter((m) => !m.superOnly).map((m) => (
              <label key={m.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={values.menuPermissions.includes(m.key)}
                  onChange={() => toggleMenu(m.key)}
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">超级管理员默认可访问全部后台功能。</p>
      )}

      <label className="block text-sm">
        岗位
        <select
          value={values.jobTitle}
          onChange={(e) => onChange({ jobTitle: e.target.value })}
          className="mt-1 w-full rounded-lg border px-3 py-2"
        >
          <option value="">未选择</option>
          {STAFF_JOB_TITLES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-sm">
        上级
        <select
          value={values.superiorId}
          onChange={(e) => onChange({ superiorId: e.target.value })}
          className="mt-1 w-full rounded-lg border px-3 py-2"
        >
          <option value="">无</option>
          {options.map((e) => (
            <option key={e.id} value={e.id}>
              {e.displayName}
              {e.employeeNo ? ` (${e.employeeNo})` : ""}
            </option>
          ))}
        </select>
      </label>

      <div className="text-sm">
        <p className="mb-2 text-slate-600">下级（可多选）</p>
        <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border bg-white p-2">
          {options.length === 0 ? (
            <p className="text-xs text-slate-400">暂无其他员工可选</p>
          ) : (
            options.map((e) => (
              <label key={e.id} className="flex items-center gap-2 py-0.5">
                <input
                  type="checkbox"
                  checked={values.subordinateIds.includes(e.id)}
                  onChange={() => {
                    const set = new Set(values.subordinateIds);
                    if (set.has(e.id)) set.delete(e.id);
                    else set.add(e.id);
                    onChange({ subordinateIds: [...set] });
                  }}
                />
                <span>
                  {e.displayName}
                  {e.employeeNo ? ` (${e.employeeNo})` : ""}
                </span>
              </label>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export async function fetchStaffPicker(excludeId?: string): Promise<StaffPickerOption[]> {
  const q = excludeId ? `?exclude=${encodeURIComponent(excludeId)}` : "";
  const r = await fetch(`/api/staff/employees/picker${q}`, { credentials: "include" });
  const j = (await r.json()) as { employees?: StaffPickerOption[]; error?: string };
  if (!r.ok) throw new Error(j.error ?? "加载员工列表失败");
  return j.employees ?? [];
}
