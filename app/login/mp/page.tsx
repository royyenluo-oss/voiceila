import { Suspense } from "react";
import { LoginMpExchange } from "@/components/login/LoginMpExchange";

export default function LoginMpPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
          <p className="text-sm text-gray-500">正在登录，请稍候…</p>
        </main>
      }
    >
      <LoginMpExchange />
    </Suspense>
  );
}
