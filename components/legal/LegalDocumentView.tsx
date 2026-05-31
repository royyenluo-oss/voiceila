"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Props = {
  type: "terms" | "privacy";
  title: string;
};

export function LegalDocumentView({ type, title }: Props) {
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
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-gray-900">{title}</h1>
        <Link href="/login" className="text-sm text-indigo-600 hover:underline">
          返回登录
        </Link>
      </div>
      {loading ? (
        <p className="text-sm text-gray-500">加载中…</p>
      ) : (
        <article className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{content || "暂无内容"}</article>
      )}
    </main>
  );
}
