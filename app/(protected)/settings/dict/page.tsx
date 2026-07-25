"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { InboundDictSettings } from "@/components/inbound/InboundDictSettings";

function DictInner() {
  const router = useRouter();
  const search = useSearchParams();
  const title = search.get("title")?.trim() || "字段字典";

  return (
    <SettingsH5Shell title={title} onBack={() => router.push("/settings")}>
      <InboundDictSettings />
    </SettingsH5Shell>
  );
}

export default function SettingsDictPage() {
  return (
    <Suspense fallback={<p className="settings-h5__hint" style={{ padding: "1rem" }}>加载中…</p>}>
      <DictInner />
    </Suspense>
  );
}
