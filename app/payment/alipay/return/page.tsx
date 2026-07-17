"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function AlipayReturnPage() {
  const [outTradeNo, setOutTradeNo] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setOutTradeNo(q.get("out_trade_no") ?? "");
  }, []);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold text-slate-800">支付宝支付处理中</h1>
      <p className="text-sm text-slate-600">
        支付结果以系统通知为准。请返回收银台或订单页确认状态。
        {outTradeNo ? (
          <>
            <br />
            <span className="font-mono text-xs text-slate-500">单号 {outTradeNo}</span>
          </>
        ) : null}
      </p>
      <div className="flex gap-3">
        <Link href="/dashboard" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">
          返回收银
        </Link>
        <Link href="/orders" className="rounded-lg border px-4 py-2 text-sm">
          历史订单
        </Link>
      </div>
    </main>
  );
}
