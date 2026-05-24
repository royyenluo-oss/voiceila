"use client";

import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function RegisterForm() {
  const params = useSearchParams();
  const storeId = params.get("store_id") ?? "";
  const inviteFromUrl = params.get("invite") ?? "";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [inviteInput, setInviteInput] = useState(inviteFromUrl);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!storeId) {
      setMessage("缺少门店参数，请从门店提供的注册链接进入。");
      return;
    }
    if (!name.trim() || !phone.trim()) {
      setMessage("请填写姓名与手机号");
      return;
    }
    const inviteCode = (inviteFromUrl || inviteInput).trim();
    setLoading(true);
    const res = await fetch("/api/public/member-register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        store_id: storeId,
        name: name.trim(),
        phone: phone.trim(),
        invite_code: inviteCode,
      }),
    });
    const j = (await res.json()) as { message?: string; member_no?: string };
    setLoading(false);
    if (!res.ok) {
      setMessage(j.message ?? "注册失败");
      return;
    }
    setMessage(`注册成功！会员编号：${j.member_no ?? ""}，请保存或到店绑定。`);
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-pink-50 to-indigo-50 p-6">
      <section className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <h1 className="text-center text-2xl font-bold text-gray-800">Voiceila进销存</h1>
        <p className="mt-2 text-center text-sm text-gray-500">会员自助注册</p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="姓名"
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="手机号"
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
          {!inviteFromUrl ? (
            <input
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="邀请码（选填）"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          ) : (
            <p className="text-xs text-gray-600">邀请码：{inviteFromUrl}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 py-2 text-white disabled:opacity-60"
          >
            {loading ? "提交中..." : "提交注册"}
          </button>
        </form>
        {message ? <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{message}</p> : null}
      </section>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">加载中...</div>}>
      <RegisterForm />
    </Suspense>
  );
}
