"use client";

import { InboundAiPage } from "@/components/inbound/InboundAiPage";
import { OcrTagLogProvider } from "@/components/inbound/OcrTagLogContext";

export default function InboundPage() {
  return (
    <OcrTagLogProvider>
      <InboundAiPage />
    </OcrTagLogProvider>
  );
}
