"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  StaffEmployeeFormFields,
  emptyStaffForm,
  uploadStaffPhoto,
  type StaffEmployeeFormValues,
} from "@/components/staff/StaffEmployeeFormFields";
import {
  StaffEmployeeAdminFields,
  emptyStaffAdminForm,
  fetchStaffPicker,
  type StaffAdminFormValues,
  type StaffPickerOption,
} from "@/components/staff/StaffEmployeeAdminFields";
import { STAFF_MENU_OPTIONS, type StaffMenuKey } from "@/lib/staff/menu-permissions";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";

type EmployeeDetail = {
  id: string;
  displayName: string;
  employeeNo: string | null;
  phone: string;
  status: string;
  systemRole: "super" | "regular";
  gender: string | null;
  birthday: string | null;
  homeAddress: string | null;
  idNumber: string | null;
  email: string | null;
  photoUrl: string | null;
  inviteCode: string | null;
  inviteUrl: string;
  createdAt: string;
  lastLoginAt: string | null;
  isActive: boolean;
  jobTitle: string | null;
  superiorId: string | null;
  superiorName: string | null;
  subordinateIds: string[];
  subordinates: { id: string; displayName: string; employeeNo: string | null }[];
  menuPermissions: StaffMenuKey[];
};

function toFormValues(data: EmployeeDetail): StaffEmployeeFormValues {
  return {
    displayName: data.displayName ?? "",
    employeeNo: data.employeeNo ?? "",
    phone: data.phone ?? "",
    gender: data.gender ?? "",
    birthday: data.birthday?.slice(0, 10) ?? "",
    homeAddress: data.homeAddress ?? "",
    idNumber: data.idNumber ?? "",
    email: data.email ?? "",
    isActive: data.isActive,
  };
}

function toAdminFormValues(data: EmployeeDetail): StaffAdminFormValues {
  return {
    systemRole: data.systemRole === "super" ? "super" : "regular",
    menuPermissions: data.menuPermissions?.length ? data.menuPermissions : ["crm"],
    jobTitle: data.jobTitle ?? "",
    superiorId: data.superiorId ?? "",
    subordinateIds: data.subordinateIds ?? [],
  };
}

export default function StaffEmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<EmployeeDetail | null>(null);
  const [form, setForm] = useState<StaffEmployeeFormValues>(emptyStaffForm());
  const [adminForm, setAdminForm] = useState<StaffAdminFormValues>(emptyStaffAdminForm());
  const [picker, setPicker] = useState<StaffPickerOption[]>([]);
  const [editing, setEditing] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [canEditEmployeeNo, setCanEditEmployeeNo] = useState(false);
  const [canEditAdminFields, setCanEditAdminFields] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isMobileH5, setIsMobileH5] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const load = useCallback(async () => {
    setError("");
    const r = await fetch(`/api/staff/employees/${params.id}`, { credentials: "include" });
    const j = (await r.json()) as {
      employee?: EmployeeDetail;
      canEdit?: boolean;
      canEditEmployeeNo?: boolean;
      canEditAdminFields?: boolean;
      isSelf?: boolean;
      error?: string;
    };
    if (!r.ok) {
      setError(j.error ?? "加载失败");
      return;
    }
    const emp = j.employee ?? null;
    setData(emp);
    if (emp) {
      setForm(toFormValues(emp));
      setAdminForm(toAdminFormValues(emp));
    }
    setCanEdit(Boolean(j.canEdit));
    setCanEditEmployeeNo(Boolean(j.canEditEmployeeNo));
    setCanEditAdminFields(Boolean(j.canEditAdminFields));
    setIsSelf(Boolean(j.isSelf));
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (!editing || !canEditAdminFields) return;
    void fetchStaffPicker(params.id)
      .then(setPicker)
      .catch(() => setPicker([]));
  }, [editing, canEditAdminFields, params.id]);

  function startEdit() {
    if (data) {
      setForm(toFormValues(data));
      setAdminForm(toAdminFormValues(data));
    }
    setPhotoFile(null);
    setEditing(true);
    setMessage("");
    setError("");
  }

  function cancelEdit() {
    if (data) {
      setForm(toFormValues(data));
      setAdminForm(toAdminFormValues(data));
    }
    setPhotoFile(null);
    setEditing(false);
    setError("");
  }

  async function handleSave() {
    if (!data) return;
    setMessage("");
    setError("");
    if (!form.displayName.trim()) {
      setError("请填写姓名");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        displayName: form.displayName.trim(),
        employeeNo: canEditEmployeeNo ? form.employeeNo.trim() : undefined,
        gender: form.gender,
        birthday: form.birthday,
        homeAddress: form.homeAddress.trim(),
        idNumber: form.idNumber.trim(),
        email: form.email.trim(),
        isActive: canEditEmployeeNo ? form.isActive : undefined,
      };
      if (canEditAdminFields) {
        Object.assign(payload, {
          systemRole: adminForm.systemRole,
          jobTitle: adminForm.jobTitle,
          superiorId: adminForm.superiorId,
          subordinateIds: adminForm.subordinateIds,
          menuPermissions: adminForm.menuPermissions,
        });
      }

      const res = await fetch(`/api/staff/employees/${params.id}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await res.json()) as { employee?: EmployeeDetail; message?: string; error?: string };
      if (!res.ok) {
        setError(j.error ?? "保存失败");
        return;
      }

      let saved = j.employee ?? data;
      if (photoFile) {
        const photoUrl = await uploadStaffPhoto(params.id, photoFile);
        saved = { ...saved, photoUrl };
      }

      setData(saved);
      setForm(toFormValues(saved));
      setAdminForm(toAdminFormValues(saved));
      setPhotoFile(null);
      setEditing(false);
      setMessage(j.message ?? "已保存");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function copyInvite() {
    if (!data?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(data.inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("复制失败，请手动复制链接");
    }
  }

  if (error && !data) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-slate-500">加载中…</p>;

  const title = isSelf ? "个人信息" : "员工详情";
  const backHref = isSelf ? "/staff/crm" : "/staff/employees";
  const backLabel = isSelf ? "返回 CRM" : "返回列表";
  const menuLabels = STAFF_MENU_OPTIONS.filter((m) => data.menuPermissions.includes(m.key)).map((m) => m.label);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-gray-800">{title}</h2>
        <div className="flex items-center gap-2">
          {canEdit && !editing ? (
            <button type="button" onClick={startEdit} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              修改
            </button>
          ) : null}
          {editing ? (
            <>
              <button type="button" disabled={saving} onClick={() => void handleSave()} className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm text-white disabled:opacity-50">
                {saving ? "保存中…" : "保存"}
              </button>
              <button type="button" disabled={saving} onClick={cancelEdit} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700">
                取消
              </button>
            </>
          ) : null}
          <Link href={backHref} className="text-sm text-blue-600 hover:underline">
            {backLabel}
          </Link>
        </div>
      </div>

      {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {editing ? (
        <div className="space-y-6">
          <StaffEmployeeFormFields
            values={form}
            onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
            canEditEmployeeNo={canEditEmployeeNo}
            phoneReadOnly
            showStatus={canEditEmployeeNo}
            photoUrl={data.photoUrl}
            photoPreview={photoPreview}
            onPhotoSelect={setPhotoFile}
            variant={isMobileH5 ? "h5" : "pc"}
          />
          {canEditAdminFields ? (
            <StaffEmployeeAdminFields
              values={adminForm}
              onChange={(patch) => setAdminForm((prev) => ({ ...prev, ...patch }))}
              employeeOptions={picker}
              excludeEmployeeId={params.id}
            />
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-6 md:flex-row">
            <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-slate-50">
              {data.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.photoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-3xl text-slate-300">👤</span>
              )}
            </div>
            <dl className="grid flex-1 gap-3 text-sm md:grid-cols-2">
              <div>
                <dt className="text-slate-500">姓名</dt>
                <dd className="font-medium">{data.displayName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">员工号</dt>
                <dd className="font-mono">{data.employeeNo ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">手机号</dt>
                <dd className="font-mono">{data.phone}</dd>
              </div>
              <div>
                <dt className="text-slate-500">状态</dt>
                <dd>{data.status}</dd>
              </div>
              <div>
                <dt className="text-slate-500">系统权限</dt>
                <dd>{data.systemRole === "super" ? "超级管理员" : "普通用户"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">岗位</dt>
                <dd>{data.jobTitle || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">上级</dt>
                <dd>{data.superiorName || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">下级</dt>
                <dd>
                  {data.subordinates.length
                    ? data.subordinates.map((s) => s.displayName).join("、")
                    : "—"}
                </dd>
              </div>
              {data.systemRole === "regular" ? (
                <div className="md:col-span-2">
                  <dt className="text-slate-500">可见菜单</dt>
                  <dd>{menuLabels.length ? menuLabels.join("、") : "—"}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-slate-500">性别</dt>
                <dd>{data.gender || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">生日</dt>
                <dd>{data.birthday?.slice(0, 10) || "—"}</dd>
              </div>
              <div className="md:col-span-2">
                <dt className="text-slate-500">住址</dt>
                <dd>{data.homeAddress || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">身份证号</dt>
                <dd className="font-mono">{data.idNumber || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">邮箱</dt>
                <dd>{data.email || "—"}</dd>
              </div>
            </dl>
          </div>
        </>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 className="text-sm font-semibold text-amber-900">推广邀请</h3>
        <p className="mt-1 text-xs text-amber-800">将邀请链接分享给店铺，店铺通过链接注册后将归属该员工并用于佣金统计。</p>
        <dl className="mt-3 space-y-2 text-sm">
          <div>
            <dt className="text-amber-800">邀请 ID</dt>
            <dd className="font-mono font-medium">{data.inviteCode ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-amber-800">邀请链接</dt>
            <dd className="break-all font-mono text-xs">{data.inviteUrl || "—"}</dd>
          </div>
        </dl>
        {data.inviteUrl ? (
          <button type="button" onClick={() => void copyInvite()} className="mt-3 rounded-lg bg-amber-700 px-3 py-1.5 text-sm text-white">
            {copied ? "已复制" : "复制邀请链接"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
