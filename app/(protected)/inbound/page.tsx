"use client";

import dynamic from "next/dynamic";
import { OcrTagLogProvider } from "@/components/inbound/OcrTagLogContext";

const InboundAiPage = dynamic(
  () => import("@/components/inbound/InboundAiPage").then((m) => ({ default: m.InboundAiPage })),
  {
    ssr: false,
    loading: () => <p className="p-6 text-center text-sm text-gray-500">加载入库页…</p>,
  }
);

export default function InboundPage() {
  return (
    <OcrTagLogProvider>
      <InboundAiPage />
    </OcrTagLogProvider>
  );
}
