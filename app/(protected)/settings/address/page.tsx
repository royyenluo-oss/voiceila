"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { StoreAddressPicker } from "@/components/settings/StoreAddressPicker";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { createAppDbClient } from "@/lib/app-db/client";
import { getOwnerUserId } from "@/lib/owner-session";
import { getCurrentStoreCookie } from "@/lib/store-session";
import { notifyStoresUpdated } from "@/lib/store-scope";
import "@/components/settings/h5/settings-page-h5.css";

export default function SettingsAddressPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [shopAddr, setShopAddr] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
    const [{ data: profile }, { data: merchantRow }] = await Promise.all([
      supabase.from("business_profiles").select("address").eq("owner_user_id", oid).maybeSingle(),
      supabase.from("merchants").select("address").eq("owner_user_id", oid).maybeSingle(),
    ]);
    const row = profile as { address?: string } | null;
    const m = merchantRow as { address?: string } | null;
    setShopAddr(row?.address || m?.address || "");
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveAddr(e: FormEvent) {
    e.preventDefault();
    const oid = await getOwnerUserId(supabase);
    if (!oid) {
      toast("未登录", "error");
      return;
    }
    setSaving(true);
    try {
      const [{ error: profileErr }, { error: merchantErr }] = await Promise.all([
        supabase.from("business_profiles").upsert(
          {
            owner_user_id: oid,
            address: shopAddr || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "owner_user_id" }
        ),
        supabase
          .from("merchants")
          .update({ address: shopAddr || null, updated_at: new Date().toISOString() })
          .eq("owner_user_id", oid),
      ]);
      if (profileErr) throw new Error(profileErr.message);
      if (merchantErr) throw new Error(merchantErr.message);

      const currentStoreId = getCurrentStoreCookie();
      if (currentStoreId) {
        await supabase.from("stores").update({ address: shopAddr || null }).eq("id", currentStoreId);
      }

      toast("地址已保存", "success");
      notifyStoresUpdated();
      router.push("/settings");
    } catch (err) {
      toast(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsH5Shell title="店铺地址" onBack={() => router.push("/settings")}>
      <form onSubmit={saveAddr} className="settings-h5__form">
        <div className="settings-h5__field">
          <span className="settings-h5__field-label">地址</span>
          <StoreAddressPicker address={shopAddr} onAddressChange={setShopAddr} variant="h5" />
        </div>
        <button type="submit" disabled={saving} className="h5-btn-primary settings-h5__save">
          {saving ? "保存中…" : "保存"}
        </button>
      </form>
    </SettingsH5Shell>
  );
}
