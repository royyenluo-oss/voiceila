"use client";

import { FormEvent, useEffect, useState } from "react";

type PaymentConfig = {
  wechat_enabled: boolean;
  wechat_mch_id: string;
  wechat_app_id: string;
  wechat_apiv3_key: string;
  wechat_cert_serial_no: string;
  wechat_key_path: string;
  wechat_cert_path: string;
  wechat_notify_url: string;
  alipay_enabled: boolean;
  alipay_app_id: string;
  alipay_private_key: string;
  alipay_public_key: string;
  wechatConfigured: boolean;
  wechatActive: boolean;
  wechatKeyExists: boolean;
  wechatCertExists: boolean;
};

export default function AdminPaymentConfigPage() {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [wechatEnabled, setWechatEnabled] = useState(false);
  const [mchId, setMchId] = useState("");
  const [appId, setAppId] = useState("");
  const [apiv3Key, setApiv3Key] = useState("");
  const [certSerial, setCertSerial] = useState("");
  const [keyPath, setKeyPath] = useState("certs/wechat/platform/apiclient_key.pem");
  const [certPath, setCertPath] = useState("certs/wechat/platform/apiclient_cert.pem");
  const [notifyUrl, setNotifyUrl] = useState("");
  const [alipayEnabled, setAlipayEnabled] = useState(false);
  const [alipayAppId, setAlipayAppId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/payment-config", { credentials: "include" });
        const j = (await res.json()) as { ok?: boolean; config?: PaymentConfig; error?: string };
        if (!res.ok || !j.config) {
          setError(j.error ?? "加载失败");
          return;
        }
        setConfig(j.config);
        setWechatEnabled(j.config.wechat_enabled);
        setMchId(j.config.wechat_mch_id);
        setAppId(j.config.wechat_app_id);
        setApiv3Key("");
        setCertSerial(j.config.wechat_cert_serial_no);
        setKeyPath(j.config.wechat_key_path);
        setCertPath(j.config.wechat_cert_path);
        setNotifyUrl(j.config.wechat_notify_url);
        setAlipayEnabled(j.config.alipay_enabled);
        setAlipayAppId(j.config.alipay_app_id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        wechat_enabled: wechatEnabled,
        wechat_mch_id: mchId.trim(),
        wechat_app_id: appId.trim(),
        wechat_cert_serial_no: certSerial.trim(),
        wechat_key_path: keyPath.trim(),
        wechat_cert_path: certPath.trim(),
        wechat_notify_url: notifyUrl.trim(),
        alipay_enabled: alipayEnabled,
        alipay_app_id: alipayAppId.trim(),
      };
      if (apiv3Key.trim()) payload.wechat_apiv3_key = apiv3Key.trim();

      const res = await fetch("/api/admin/payment-config", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await res.json()) as { ok?: boolean; config?: PaymentConfig; error?: string; message?: string };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      if (j.config) {
        setConfig(j.config);
        setApiv3Key("");
      }
      setMessage(j.message ?? "已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">支付配置</h2>
        <p className="mt-1 text-sm text-gray-500">
          平台级微信支付（后续用于商户购买套餐 Native/JSAPI）。门店扫顾客付款码请在商户后台「设置 → 支付」配置。
        </p>
      </div>

      <div
        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ${
          config?.wechatActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
        }`}
      >
        平台微信：{config?.wechatActive ? "已启用" : "未启用"}
        {config?.wechatKeyExists ? " · 私钥已就位" : " · 私钥缺失"}
      </div>

      <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
        <section className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold text-slate-800">微信支付（平台）</h3>
          <label className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3">
            <div>
              <p className="text-sm font-medium">启用平台微信支付</p>
              <p className="text-xs text-slate-500">本期主要用于预留；门店收款走商户侧配置</p>
            </div>
            <input
              type="checkbox"
              checked={wechatEnabled}
              onChange={(e) => setWechatEnabled(e.target.checked)}
              className="h-5 w-5"
            />
          </label>
          <label className="block text-sm">
            商户号 mch_id
            <input value={mchId} onChange={(e) => setMchId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
          </label>
          <label className="block text-sm">
            AppID（小程序/服务号）
            <input value={appId} onChange={(e) => setAppId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
          </label>
          <label className="block text-sm">
            API v3 密钥（32 位）
            <input
              type="password"
              value={apiv3Key}
              onChange={(e) => setApiv3Key(e.target.value)}
              placeholder={config?.wechat_apiv3_key === "******" ? "已配置，留空不修改" : "32 位密钥"}
              className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
              autoComplete="new-password"
            />
          </label>
          <label className="block text-sm">
            证书序列号（可留空，保存时自动从证书读取）
            <input value={certSerial} onChange={(e) => setCertSerial(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              私钥路径
              <input value={keyPath} onChange={(e) => setKeyPath(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs" />
            </label>
            <label className="block text-sm">
              证书路径
              <input value={certPath} onChange={(e) => setCertPath(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs" />
            </label>
          </div>
          <label className="block text-sm">
            支付回调 URL（平台）
            <input
              value={notifyUrl}
              onChange={(e) => setNotifyUrl(e.target.value)}
              placeholder="https://域名/api/payment/wechat/notify/platform"
              className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
            />
          </label>
        </section>

        <section className="space-y-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
          <h3 className="font-semibold text-slate-800">支付宝（电脑网站支付）</h3>
          <p className="text-xs text-slate-600">
            推荐在 <code className="text-xs">.env.local</code> 配置密钥；此处可作为数据库备用。应用网关请填：
            <span className="font-mono"> https://www.zhihongxuan.com/api/payment/alipay/notify</span>
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={alipayEnabled} onChange={(e) => setAlipayEnabled(e.target.checked)} />
            启用支付宝（数据库配置，env 优先）
          </label>
          <label className="block text-sm">
            App ID
            <input value={alipayAppId} onChange={(e) => setAlipayAppId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm" />
          </label>
        </section>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-600">{message}</p> : null}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? "保存中…" : "保存配置"}
        </button>
      </form>
    </div>
  );
}
