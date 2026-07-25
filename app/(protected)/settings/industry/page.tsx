"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { createAppDbClient } from "@/lib/app-db/client";
import { INDUSTRY_OPTIONS, normalizeIndustryCode, type IndustryCode } from "@/lib/industry/field-packs";
import { getOwnerUserId } from "@/lib/owner-session";
import "@/components/settings/h5/settings-page-h5.css";

export default function SettingsIndustryPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [current, setCurrent] = useState<IndustryCode>("clothing");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
    const { data } = await supabase
      .from("merchants")
      .select("industry")
      .eq("owner_user_id", oid)
      .maybeSingle();
    setCurrent(normalizeIndustryCode((data as { industry?: string } | null)?.industry));
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function selectIndustry(code: IndustryCode) {
    if (saving) return;
    if (code === current) {
      router.push("/settings");
      return;
    }
    setSaving(true);
    try {
      const oid = await getOwnerUserId(supabase);
      if (!oid) throw new Error("未登录");
      const { error } = await supabase
        .from("merchants")
        .update({ industry: code, updated_at: new Date().toISOString() })
        .eq("owner_user_id", oid);
      if (error) throw new Error(error.message);
      setCurrent(code);
      toast("行业已更新", "success");
      router.push("/settings");
    } catch (e) {
      toast(e instanceof Error ? e.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsH5Shell title="行业类型" onBack={() => router.push("/settings")}>
      <div className="settings-h5__card settings-h5__card--list" role="listbox" aria-label="行业类型">
        {INDUSTRY_OPTIONS.map((o) => {
          const selected = current === o.code;
          return (
            <button
              key={o.code}
              type="button"
              role="option"
              aria-selected={selected}
              disabled={saving}
              className={`settings-h5__row settings-h5__row--option${selected ? " is-selected" : ""}`}
              onClick={() => void selectIndustry(o.code)}
            >
              <span className="settings-h5__row-label">{o.label}</span>
              {selected ? <span className="settings-h5__check" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
      <p className="settings-h5__hint">商品模板将按所选行业提供可选字段。</p>
    </SettingsH5Shell>
  );
}
