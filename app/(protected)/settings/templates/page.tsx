"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { TemplateLibraryPanel } from "@/components/settings/TemplateLibraryPanel";
import { createAppDbClient } from "@/lib/app-db/client";
import { getOwnerUserId } from "@/lib/owner-session";

export default function SettingsTemplatesPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const [industryCode, setIndustryCode] = useState("");
  const [customSignal, setCustomSignal] = useState(0);

  useEffect(() => {
    void (async () => {
      const oid = await getOwnerUserId(supabase);
      if (!oid) return;
      const { data } = await supabase
        .from("merchants")
        .select("industry")
        .eq("owner_user_id", oid)
        .maybeSingle();
      setIndustryCode((data as { industry?: string } | null)?.industry ?? "");
    })();
  }, [supabase]);

  const back = () => router.push("/settings");

  return (
    <SettingsH5Shell
      title="模板库"
      onBack={back}
      right={
        <button type="button" className="tpl-lib__add" onClick={() => setCustomSignal((n) => n + 1)}>
          新增
        </button>
      }
    >
      <TemplateLibraryPanel
        variant="h5"
        hideHeader
        industryCode={industryCode}
        customOpenSignal={customSignal}
        onCancel={back}
      />
    </SettingsH5Shell>
  );
}
