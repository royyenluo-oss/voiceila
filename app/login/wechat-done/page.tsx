import { Suspense } from "react";
import { WechatDonePage } from "@/components/login/WechatDonePage";

export default function WechatDoneRoutePage() {
  return (
    <Suspense fallback={<p style={{ textAlign: "center", padding: 48 }}>加载中…</p>}>
      <WechatDonePage />
    </Suspense>
  );
}
