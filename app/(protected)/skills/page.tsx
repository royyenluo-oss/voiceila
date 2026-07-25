"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SkillsPageH5 } from "@/components/skills/h5/SkillsPageH5";
import { H5PageShell } from "@/components/h5/H5PageShell";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { MerchantMobilePcHint } from "@/components/merchant/MerchantMobilePcHint";
import { watchMobileH5Viewport } from "@/lib/merchant/is-mobile-h5";
import { merchantNavigate } from "@/lib/miniprogram-bridge";

export default function SkillsPage() {
  const router = useRouter();
  const [isMobileH5, setIsMobileH5] = useState(false);
  useEffect(() => watchMobileH5Viewport(setIsMobileH5), []);

  if (isMobileH5) {
    return (
      <H5PageShell hideHeader>
        <SkillsPageH5 />
      </H5PageShell>
    );
  }

  return (
    <div className="merchant-page">
      <MerchantPageHeader title="技能" subtitle="AI 能力与经营分析入口" />
      <MerchantMobilePcHint feature="技能 / 数据分析" />
      <div className="mx-auto max-w-lg space-y-3 rounded-xl border border-gray-200 bg-white p-4">
        <button
          type="button"
          className="merchant-btn-primary w-full"
          onClick={() => merchantNavigate("/analytics", router)}
        >
          打开 AI 数据分析
        </button>
        <p className="text-sm text-gray-500">跨境 / 外贸 / AI 视频等技能即将开放，请先使用移动端「技能」列表。</p>
      </div>
    </div>
  );
}
