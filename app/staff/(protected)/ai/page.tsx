"use client";

import { AiSettingsPanel } from "@/components/ai/AiSettingsPanel";

export default function AdminAiPage() {
  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold text-gray-800">全局 AI 设置</h2>
      <p className="text-sm text-gray-500">配置平台统一 OCR / LLM 引擎，或开启商户自主选配模式。</p>
      <AiSettingsPanel portal="admin" />
    </div>
  );
}
