"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { MERCHANT_MENU_ITEMS } from "@/lib/auth/menu-permissions";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

type Member = {
  id: string;
  kind: "owner" | "member" | "invite";
  phone: string;
  roleName: string;
  roleId: string | null;
  permissions: string[];
  pending: boolean;
  isOwner: boolean;
  userId: string | null;
};

type EditorMode = "add" | "edit" | "perms" | null;

export function RoleSettingsPanel() {
  const { toast } = useVoiceilaToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [editorMode, setEditorMode] = useState<EditorMode>(null);
  const [editTarget, setEditTarget] = useState<Member | null>(null);
  const [phone, setPhone] = useState("");
  const [roleName, setRoleName] = useState("");
  const [perms, setPerms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const permLabels = useMemo(() => {
    const map = new Map(MERCHANT_MENU_ITEMS.map((m) => [m.key, m.label]));
    return (keys: string[]) =>
      keys
        .filter((k) => k !== "roles")
        .map((k) => map.get(k as (typeof MERCHANT_MENU_ITEMS)[number]["key"]) ?? k)
        .join("、") || "—";
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/merchant/staff", { credentials: "include" });
    const j = (await res.json()) as { ok?: boolean; members?: Member[]; allPermissions?: string[]; error?: string };
    setLoading(false);
    if (!res.ok) {
      toast(j.error ?? "加载失败", "error");
      return;
    }
    setMembers(j.members ?? []);
    setAllPermissions(j.allPermissions ?? []);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    setEditTarget(null);
    setEditorMode("add");
    setPhone("");
    setRoleName("");
    setPerms([]);
  }

  function openEdit(m: Member) {
    setEditTarget(m);
    setEditorMode("edit");
    setPhone(m.phone === "—" ? "" : m.phone);
    setRoleName(m.roleName);
    setPerms(m.permissions);
  }

  function openPerms(m: Member) {
    setEditTarget(m);
    setEditorMode("perms");
    setPhone(m.phone === "—" ? "" : m.phone);
    setRoleName(m.roleName);
    setPerms(m.permissions);
  }

  function closeEditor() {
    setEditorMode(null);
    setEditTarget(null);
  }

  function togglePerm(key: string) {
    setPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const isAdd = editorMode === "add";
    const url = isAdd ? "/api/merchant/staff" : `/api/merchant/staff/${encodeURIComponent(editTarget?.id ?? "")}`;
    const res = await fetch(url, {
      method: isAdd ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ phone, roleName, permissions: perms }),
    });
    const j = (await res.json()) as { ok?: boolean; members?: Member[]; error?: string };
    setSaving(false);
    if (!res.ok || !j.ok) {
      toast(j.error ?? "保存失败", "error");
      return;
    }
    toast(isAdd ? "已添加" : "已保存", "success");
    setMembers(j.members ?? []);
    closeEditor();
  }

  async function removeMember(m: Member) {
    if (m.isOwner) return;
    if (!window.confirm(`确定删除账号 ${m.phone} 吗？`)) return;
    const res = await fetch(`/api/merchant/staff/${encodeURIComponent(m.id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    const j = (await res.json()) as { ok?: boolean; members?: Member[]; error?: string };
    if (!res.ok || !j.ok) {
      toast(j.error ?? "删除失败", "error");
      return;
    }
    toast("已删除", "success");
    setMembers(j.members ?? []);
  }

  const permOptions = MERCHANT_MENU_ITEMS.filter((m) => m.key !== "roles");
  const editorTitle =
    editorMode === "add" ? "新增成员" : editorMode === "perms" ? "编辑权限" : "编辑成员";

  return (
    <div className="space-y-4 text-sm text-gray-800">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={openAdd}
          className="rounded-lg bg-[#6366f1] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f46e5]"
        >
          新增
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2.5 font-medium">账号</th>
              <th className="px-3 py-2.5 font-medium">角色</th>
              <th className="px-3 py-2.5 font-medium">权限</th>
              <th className="px-3 py-2.5 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                  加载中…
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                  暂无成员
                </td>
              </tr>
            ) : (
              members.map((m) => (
                <tr key={m.id} className="border-t border-gray-100">
                  <td className="px-3 py-2.5">
                    {m.phone}
                    {m.pending ? <span className="ml-1 text-xs text-amber-600">（待注册）</span> : null}
                  </td>
                  <td className="px-3 py-2.5">{m.roleName}</td>
                  <td className="max-w-xs px-3 py-2.5 text-gray-600">{permLabels(m.permissions)}</td>
                  <td className="px-3 py-2.5 text-right">
                    {m.isOwner ? (
                      <span className="text-xs text-gray-400">—</span>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" className="text-[#6366f1] hover:underline" onClick={() => openEdit(m)}>
                          编辑
                        </button>
                        <button type="button" className="text-[#6366f1] hover:underline" onClick={() => openPerms(m)}>
                          编辑权限
                        </button>
                        <button type="button" className="text-red-600 hover:underline" onClick={() => void removeMember(m)}>
                          删除
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500">
        输入手机号并分配角色与菜单权限后保存；若对方尚未注册，注册登录后将自动进入本店铺。
      </p>

      {editorMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={closeEditor}
        >
          <form
            className="w-full max-w-lg rounded-xl bg-white p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void save(e)}
          >
            <h4 className="mb-4 text-base font-semibold text-gray-900">{editorTitle}</h4>
            {editorMode === "add" || editorMode === "edit" ? (
              <>
                <label className="mb-3 block">
                  <span className="mb-1 block text-sm text-gray-600">手机号</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="11 位手机号"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    required
                    readOnly={editorMode === "edit" && editTarget?.kind === "member"}
                  />
                </label>
                <label className="mb-3 block">
                  <span className="mb-1 block text-sm text-gray-600">角色</span>
                  <input
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="如：店员、店长"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    required
                  />
                </label>
              </>
            ) : (
              <p className="mb-3 text-sm text-gray-600">
                {phone} · {roleName}
              </p>
            )}
            <div className="mb-4">
              <p className="mb-2 text-sm text-gray-600">菜单权限</p>
              <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto md:grid-cols-3">
                {permOptions.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={perms.includes(m.key)} onChange={() => togglePerm(m.key)} />
                    {m.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeEditor} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                {saving ? "保存中…" : "保存"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
