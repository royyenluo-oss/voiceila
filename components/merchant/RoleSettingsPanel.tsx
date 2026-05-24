"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { MERCHANT_MENU_ITEMS } from "@/lib/auth/menu-permissions";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

type Role = { id: string; name: string; role_key: string | null; permissions: string[]; is_system: boolean };

export function RoleSettingsPanel() {
  const { toast } = useVoiceilaToast();
  const [roles, setRoles] = useState<Role[]>([]);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [perms, setPerms] = useState<string[]>([]);
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/merchant/roles", { credentials: "include" });
    const j = (await res.json()) as { ok?: boolean; roles?: Role[]; allPermissions?: string[]; error?: string };
    if (!res.ok) {
      toast(j.error ?? "加载失败", "error");
      return;
    }
    setRoles(j.roles ?? []);
    setAllPermissions(j.allPermissions ?? []);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  function togglePerm(key: string) {
    setPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const url = editId ? `/api/merchant/roles/${editId}` : "/api/merchant/roles";
    const res = await fetch(url, {
      method: editId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: name.trim(), permissions: perms }),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !j.ok) toast(j.error ?? "保存失败", "error");
    else {
      toast("已保存", "success");
      setName("");
      setPerms([]);
      setEditId(null);
      void load();
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">商户老板可自定义角色并勾选左侧菜单权限；店员为系统固定角色。</p>
      <ul className="space-y-2 text-sm">
        {roles.map((r) => (
          <li key={r.id} className="flex items-center justify-between rounded border px-3 py-2">
            <span>
              {r.name}
              {r.role_key === "staff" ? "（固定）" : ""}
            </span>
            {r.role_key !== "staff" && r.role_key !== "owner" ? (
              <button
                type="button"
                className="text-indigo-600"
                onClick={() => {
                  setEditId(r.id);
                  setName(r.name);
                  setPerms(r.permissions);
                }}
              >
                编辑
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <form onSubmit={save} className="space-y-3 rounded border p-4">
        <h4 className="font-medium">{editId ? "编辑角色" : "新增角色"}</h4>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="角色名称" className="w-full rounded border px-3 py-2 text-sm" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {MERCHANT_MENU_ITEMS.filter((m) => m.key !== "roles").map((m) => (
            <label key={m.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={perms.includes(m.key)} onChange={() => togglePerm(m.key)} />
              {m.label}
            </label>
          ))}
        </div>
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">保存角色</button>
      </form>
    </div>
  );
}
