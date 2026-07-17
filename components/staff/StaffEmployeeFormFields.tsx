"use client";

import { AddressPicker } from "@/components/address/AddressPicker";

export type StaffEmployeeFormValues = {
  displayName: string;
  employeeNo: string;
  phone: string;
  gender: string;
  birthday: string;
  homeAddress: string;
  idNumber: string;
  email: string;
  isActive: boolean;
};

export const emptyStaffForm = (): StaffEmployeeFormValues => ({
  displayName: "",
  employeeNo: "",
  phone: "",
  gender: "",
  birthday: "",
  homeAddress: "",
  idNumber: "",
  email: "",
  isActive: true,
});

type Props = {
  values: StaffEmployeeFormValues;
  onChange: (patch: Partial<StaffEmployeeFormValues>) => void;
  canEditEmployeeNo?: boolean;
  phoneReadOnly?: boolean;
  showStatus?: boolean;
  photoUrl?: string | null;
  photoPreview?: string | null;
  onPhotoSelect?: (file: File | null) => void;
  variant?: "h5" | "pc";
  addressVariant?: "h5" | "pc";
};

export function StaffEmployeeFormFields({
  values,
  onChange,
  canEditEmployeeNo = false,
  phoneReadOnly = false,
  showStatus = false,
  photoUrl,
  photoPreview,
  onPhotoSelect,
  variant,
  addressVariant,
}: Props) {
  const pickVariant = addressVariant ?? variant ?? "pc";
  const preview = photoPreview ?? photoUrl;

  return (
    <div className="space-y-4">
      {onPhotoSelect ? (
        <div className="flex items-center gap-4">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-slate-50">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="text-2xl text-slate-300">👤</span>
            )}
          </div>
          <label className="cursor-pointer text-sm text-blue-600 hover:underline">
            上传照片
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => onPhotoSelect(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          姓名 <span className="text-red-500">*</span>
          <input
            value={values.displayName}
            onChange={(e) => onChange({ displayName: e.target.value })}
            className="mt-1 w-full rounded-lg border px-3 py-2"
            required
          />
        </label>
        <label className="block text-sm">
          员工号
          <input
            value={values.employeeNo}
            onChange={(e) => onChange({ employeeNo: e.target.value })}
            disabled={!canEditEmployeeNo}
            placeholder={canEditEmployeeNo ? "留空则自动生成" : "—"}
            className="mt-1 w-full rounded-lg border px-3 py-2 disabled:bg-slate-50 disabled:text-slate-500"
          />
        </label>
        <label className="block text-sm">
          手机号 {phoneReadOnly ? "" : <span className="text-red-500">*</span>}
          <input
            value={values.phone}
            onChange={(e) => onChange({ phone: e.target.value.replace(/\D/g, "").slice(0, 11) })}
            readOnly={phoneReadOnly}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono read-only:bg-slate-50 read-only:text-slate-500"
            required={!phoneReadOnly}
          />
        </label>
        <label className="block text-sm">
          性别
          <select
            value={values.gender}
            onChange={(e) => onChange({ gender: e.target.value })}
            className="mt-1 w-full rounded-lg border px-3 py-2"
          >
            <option value="">未填写</option>
            <option value="男">男</option>
            <option value="女">女</option>
          </select>
        </label>
        <label className="block text-sm">
          生日
          <input
            type="date"
            value={values.birthday}
            onChange={(e) => onChange({ birthday: e.target.value })}
            className="mt-1 w-full rounded-lg border px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          邮箱
          <input
            type="email"
            value={values.email}
            onChange={(e) => onChange({ email: e.target.value })}
            className="mt-1 w-full rounded-lg border px-3 py-2"
          />
        </label>
        <div className="sm:col-span-2">
          <AddressPicker
            label="住址"
            address={values.homeAddress}
            onAddressChange={(v) => onChange({ homeAddress: v })}
            variant={pickVariant}
            disabled={false}
          />
        </div>
        <label className="block text-sm sm:col-span-2">
          身份证号
          <input
            value={values.idNumber}
            onChange={(e) => onChange({ idNumber: e.target.value.replace(/\s/g, "").slice(0, 18) })}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono"
          />
        </label>
        {showStatus ? (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={values.isActive}
              onChange={(e) => onChange({ isActive: e.target.checked })}
            />
            账号在职（取消勾选则停用）
          </label>
        ) : null}
      </div>
    </div>
  );
}

export async function uploadStaffPhoto(staffId: string, file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const r = await fetch(`/api/staff/employees/${staffId}/photo`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  const j = (await r.json()) as { photoUrl?: string; error?: string };
  if (!r.ok) throw new Error(j.error ?? "照片上传失败");
  return j.photoUrl ?? "";
}
