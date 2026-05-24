import { Suspense } from "react";
import { WechatScanPage } from "@/components/login/WechatScanPage";

export default function WechatScanRoutePage() {
  return (
    <Suspense fallback={<p style={{ textAlign: "center", padding: 48 }}>加载中…</p>}>
      <WechatScanPage />
    </Suspense>
  );
}
