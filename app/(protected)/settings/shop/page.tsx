"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { createAppDbClient } from "@/lib/app-db/client";
import { getOwnerUserId } from "@/lib/owner-session";
import { getCurrentStoreCookie } from "@/lib/store-session";
import { notifyStoresUpdated, pickValidStoreId } from "@/lib/store-scope";
import "@/components/settings/h5/settings-page-h5.css";

export default function SettingsShopPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [storeId, setStoreId] = useState("");
  const [shopName, setShopName] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
    const { data: storeRows } = await supabase
      .from("stores")
      .select("id,name")
      .eq("owner_user_id", oid)
      .order("created_at");
    const list = ((storeRows as { id: string; name: string }[]) ?? []).map((s) => ({
      id: s.id,
      name: s.name ?? "",
    }));
    const currentId = pickValidStoreId(list, getCurrentStoreCookie());
    const current = list.find((s) => s.id === currentId) ?? list[0];
    if (current) {
      setStoreId(current.id);
      setShopName(current.name);
      return;
    }
    const { data: merchantRow } = await supabase
      .from("merchants")
      .select("shop_name")
      .eq("owner_user_id", oid)
      .maybeSingle();
    setStoreId("");
    setShopName((merchantRow as { shop_name?: string } | null)?.shop_name ?? "");
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveShop(e: FormEvent) {
    e.preventDefault();
    const oid = await getOwnerUserId(supabase);
    if (!oid) {
      toast("未登录", "error");
      return;
    }
    const name = shopName.trim();
    if (!name) {
      toast("请填写店铺名称", "error");
      return;
    }
    setSaving(true);
    try {
      if (storeId) {
        const { error } = await supabase.from("stores").update({ name }).eq("id", storeId);
        if (error) throw new Error(error.message);

        const { data: storeRows } = await supabase.from("stores").select("id").eq("owner_user_id", oid);
        const ids = ((storeRows as { id: string }[]) ?? []).map((s) => s.id);
        if (ids.length <= 1) {
          await Promise.all([
            supabase
              .from("merchants")
              .update({ shop_name: name, updated_at: new Date().toISOString() })
              .eq("owner_user_id", oid),
            supabase.from("business_profiles").upsert(
              {
                owner_user_id: oid,
                shop_name: name,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "owner_user_id" }
            ),
          ]);
        }
      } else {
        const [{ error: merchantErr }, { error: profileErr }] = await Promise.all([
          supabase
            .from("merchants")
            .update({ shop_name: name, updated_at: new Date().toISOString() })
            .eq("owner_user_id", oid),
          supabase.from("business_profiles").upsert(
            {
              owner_user_id: oid,
              shop_name: name,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "owner_user_id" }
          ),
        ]);
        if (merchantErr) throw new Error(merchantErr.message);
        if (profileErr) throw new Error(profileErr.message);
      }

      toast("已保存", "success");
      notifyStoresUpdated();
      router.push("/settings");
    } catch (err) {
      toast(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsH5Shell title="店铺名称" onBack={() => router.push("/settings")}>
      <form onSubmit={saveShop} className="settings-h5__form">
        <label className="settings-h5__field">
          <span className="settings-h5__field-label">店铺名称</span>
          <input
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            className="h5-field"
            placeholder="请输入店铺名称"
          />
        </label>
        <button type="submit" disabled={saving} className="h5-btn-primary settings-h5__save">
          {saving ? "保存中…" : "保存"}
        </button>
      </form>
    </SettingsH5Shell>
  );
}
