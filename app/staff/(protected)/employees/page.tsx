"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";

type EmployeeRow = {
  id: string;
  phone: string;
  displayName: string;
  employeeNo: string | null;
  jobTitle: string | null;
  role: string;
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
};

export default function StaffEmployeesPage() {
  const router = useRouter();
  const [list, setList] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<StaffEmployeeFormValues>(emptyStaffForm());
  const [adminForm, setAdminForm] = useState<StaffAdminFormValues>(emptyStaffAdminForm());
  const [picker, setPicker] = useState<StaffPickerOption[]>([]);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [isMobileH5, setIsMobileH5] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch("/api/staff/employees", { credentials: "include" });
      const j = (await r.json()) as { ok?: boolean; employees?: EmployeeRow[]; error?: string };
      if (r.status === 403) {
        router.replace("/staff/crm");
        return;
      }
      if (!r.ok) {
        setError(j.error ?? "加载失败");
        return;
      }
      setList(j.employees ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [router]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  function openAdd() {
    setForm(emptyStaffForm());
    setAdminForm(emptyStaffAdminForm());
    setPhotoFile(null);
    setMessage("");
    setError("");
    setShowAdd(true);
    void fetchStaffPicker().then(setPicker).catch(() => setPicker([]));
  }

  function closeAdd() {
    setShowAdd(false);
    setPhotoFile(null);
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (!form.displayName.trim()) {
      setError("请填写姓名");
      return;
    }
    if (!form.phone.trim()) {
      setError("请填写手机号");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/staff/employees", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName.trim(),
          phone: form.phone.trim(),
          employeeNo: form.employeeNo.trim() || undefined,
          gender: form.gender,
          birthday: form.birthday,
          homeAddress: form.homeAddress.trim(),
          idNumber: form.idNumber.trim(),
          email: form.email.trim(),
          systemRole: adminForm.systemRole,
          jobTitle: adminForm.jobTitle,
          superiorId: adminForm.superiorId,
          subordinateIds: adminForm.subordinateIds,
          menuPermissions: adminForm.menuPermissions,
        }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        employee?: { id: string };
      };
      if (!res.ok) {
        setError(j.error ?? "添加失败");
        return;
      }

      const newId = j.employee?.id;
      if (newId && photoFile) {
        await uploadStaffPhoto(newId, photoFile);
      }

      setMessage(j.message ?? "已添加员工");
      closeAdd();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "添加失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">员工列表</h2>
          <p className="mt-1 text-sm text-gray-500">智弘选内部员工账号，超级管理员可新增并查看推广邀请链接。</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800"
        >
          添加员工
        </button>
      </div>

      {error && !showAdd ? <p className="text-sm text-red-600">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-600">{message}</p> : null}

      {showAdd ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">添加员工</h3>
              <button type="button" onClick={closeAdd} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-4">
              <StaffEmployeeFormFields
                values={form}
                onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
                canEditEmployeeNo
                photoPreview={photoPreview}
                onPhotoSelect={setPhotoFile}
                variant={isMobileH5 ? "h5" : "pc"}
              />
              <StaffEmployeeAdminFields
                values={adminForm}
                onChange={(patch) => setAdminForm((prev) => ({ ...prev, ...patch }))}
                employeeOptions={picker}
              />
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={closeAdd} className="rounded-lg border px-4 py-2 text-sm">
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
                >
                  {saving ? "提交中…" : "确认添加"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead>
            <tr className="border-b text-slate-500">
              <th className="py-2 pr-4">姓名</th>
              <th className="py-2 pr-4">员工号</th>
              <th className="py-2 pr-4">岗位</th>
              <th className="py-2 pr-4">手机号</th>
              <th className="py-2 pr-4">状态</th>
              <th className="py-2 pr-4">注册时间</th>
              <th className="py-2 pr-4">最后登录</th>
              <th className="py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id} className="border-b border-slate-100">
                <td className="py-2 pr-4">{a.displayName}</td>
                <td className="py-2 pr-4 font-mono">{a.employeeNo ?? "—"}</td>
                <td className="py-2 pr-4">{a.jobTitle || "—"}</td>
                <td className="py-2 pr-4 font-mono">{a.phone}</td>
                <td className="py-2 pr-4">{a.status}</td>
                <td className="py-2 pr-4 text-slate-500">{a.createdAt?.slice(0, 19).replace("T", " ") ?? "—"}</td>
                <td className="py-2 pr-4 text-slate-500">{a.lastLoginAt?.slice(0, 19).replace("T", " ") ?? "—"}</td>
                <td className="py-2">
                  <Link href={`/staff/employees/${a.id}`} className="text-blue-600 hover:underline">
                    详情
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
