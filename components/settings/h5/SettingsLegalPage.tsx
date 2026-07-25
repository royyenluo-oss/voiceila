"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";

type Props = {
  type: "terms" | "privacy";
  title: string;
};

export function SettingsLegalPage({ type, title }: Props) {
  const router = useRouter();
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch(`/api/public/legal?type=${type}`, { cache: "no-store" });
        const j = (await r.json()) as { content?: string };
        if (r.ok && j.content) setContent(j.content);
        else setContent("");
      } catch {
        setContent("");
      } finally {
        setLoading(false);
      }
    })();
  }, [type]);

  return (
    <SettingsH5Shell title={title} onBack={() => router.push("/settings")}>
      <div className="settings-h5__card settings-h5__legal">
        {loading ? (
          <p className="settings-h5__hint">加载中…</p>
        ) : (
          <article className="settings-h5__legal-body">{content || "暂无内容"}</article>
        )}
      </div>
    </SettingsH5Shell>
  );
}
