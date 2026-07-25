"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { useSessionContext } from "@/components/auth/SessionContext";
import { createAppDbClient } from "@/lib/app-db/client";
import { getOwnerUserId } from "@/lib/owner-session";
import "@/components/settings/h5/settings-page-h5.css";

export default function SettingsProfilePage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { refresh: refreshSession } = useSessionContext();
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
    const [{ data: merchantRow }, { data: profile }] = await Promise.all([
      supabase.from("merchants").select("contact_name,contact_phone").eq("owner_user_id", oid).maybeSingle(),
      supabase.from("business_profiles").select("contact_phone").eq("owner_user_id", oid).maybeSingle(),
    ]);
    const m = merchantRow as { contact_name?: string; contact_phone?: string } | null;
    const p = profile as { contact_phone?: string } | null;
    setContactName(m?.contact_name?.trim() || "");
    setContactPhone(m?.contact_phone?.trim() || p?.contact_phone?.trim() || "");
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    const oid = await getOwnerUserId(supabase);
    if (!oid) {
      toast("未登录", "error");
      return;
    }
    const name = contactName.trim();
    const phone = contactPhone.trim();
    if (!name) {
      toast("请填写我的名字", "error");
      return;
    }
    if (!phone) {
      toast("请填写联系电话", "error");
      return;
    }
    setSaving(true);
    try {
      const [{ error: merchantErr }, { error: profileErr }] = await Promise.all([
        supabase
          .from("merchants")
          .update({
            contact_name: name,
            contact_phone: phone,
            updated_at: new Date().toISOString(),
          })
          .eq("owner_user_id", oid),
        supabase.from("business_profiles").upsert(
          {
            owner_user_id: oid,
            contact_phone: phone,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "owner_user_id" }
        ),
      ]);
      if (merchantErr) throw new Error(merchantErr.message);
      if (profileErr) throw new Error(profileErr.message);
      toast("已保存", "success");
      await refreshSession();
      router.push("/settings");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsH5Shell title="个人信息" onBack={() => router.push("/settings")}>
      <form onSubmit={saveProfile} className="settings-h5__form">
        <label className="settings-h5__field">
          <span className="settings-h5__field-label">我的名字</span>
          <input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            className="h5-field"
            placeholder="请输入我的名字"
            autoComplete="name"
          />
        </label>
        <label className="settings-h5__field">
          <span className="settings-h5__field-label">联系电话</span>
          <input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            className="h5-field"
            placeholder="请输入联系电话"
            inputMode="tel"
            autoComplete="tel"
          />
        </label>
        <button type="submit" disabled={saving} className="h5-btn-primary settings-h5__save">
          {saving ? "保存中…" : "保存"}
        </button>
      </form>
    </SettingsH5Shell>
  );
}
