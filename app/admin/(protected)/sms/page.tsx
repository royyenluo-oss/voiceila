"use client";

import { FormEvent, useEffect, useState } from "react";

type SmsConfig = {
  sms_secret_id: string;
  sms_secret_key: string;
  sms_template_id: string;
  sms_sign_name: string;
  is_sms_enabled: boolean;
  smsConfigured: boolean;
  smsActive: boolean;
};

export default function AdminSmsConfigPage() {
  const [config, setConfig] = useState<SmsConfig | null>(null);
  const [secretId, setSecretId] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [signName, setSignName] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/system-config/sms", { credentials: "include" });
        const j = (await res.json()) as { ok?: boolean; config?: SmsConfig; error?: string };
        if (!res.ok || !j.config) {
          setError(j.error ?? "加载失败");
          return;
        }
        setConfig(j.config);
        setSecretId(j.config.sms_secret_id);
        setSecretKey(j.config.sms_secret_key === "******" ? "" : j.config.sms_secret_key);
        setTemplateId(j.config.sms_template_id);
        setSignName(j.config.sms_sign_name);
        setEnabled(j.config.is_sms_enabled);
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
        sms_secret_id: secretId.trim(),
        sms_template_id: templateId.trim(),
        sms_sign_name: signName.trim(),
        is_sms_enabled: enabled,
      };
      if (secretKey.trim()) payload.sms_secret_key = secretKey.trim();

      const res = await fetch("/api/admin/system-config/sms", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await res.json()) as { ok?: boolean; config?: SmsConfig; error?: string; message?: string };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      if (j.config) {
        setConfig(j.config);
        setSecretKey("");
      }
      setMessage(j.message ?? "已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-slate-500">加载中…</p>;
  }

  const modeLabel = config?.smsActive ? "短信验证码登录" : "固定验证码 888888";
  const modeColor = config?.smsActive ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">短信服务配置</h2>
        <p className="mt-1 text-sm text-gray-500">
          配置腾讯云短信后，超级管理员登录将强制使用短信验证码；未配置时仅允许预设管理员手机号使用固定码 888888。
        </p>
      </div>

      <div className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ${modeColor}`}>
        <span className={`h-2 w-2 rounded-full ${config?.smsActive ? "bg-emerald-500" : "bg-amber-500"}`} />
        当前超管登录模式：{modeLabel}
      </div>

      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-slate-800">启用短信服务</p>
            <p className="text-xs text-slate-500">开启后超管登录禁用 888888，须填写完整配置</p>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-5 w-5 rounded border-slate-300"
          />
        </label>

        <label className="block text-sm">
          腾讯云 SecretId
          <input
            value={secretId}
            onChange={(e) => setSecretId(e.target.value)}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
            placeholder="AKID..."
            autoComplete="off"
          />
        </label>

        <label className="block text-sm">
          腾讯云 SecretKey
          <input
            type="password"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
            placeholder={config?.sms_secret_key === "******" ? "已配置，留空则不修改" : "SecretKey"}
            autoComplete="new-password"
          />
        </label>

        <label className="block text-sm">
          短信模板 ID
          <input
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
            placeholder="例如 1234567"
          />
        </label>

        <label className="block text-sm">
          短信签名（签名文字，非签名 ID）
          <input
            value={signName}
            onChange={(e) => setSignName(e.target.value)}
            className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            placeholder="例如：上海智弘选科技（勿填 700692 这类数字 ID）"
          />
        </label>

        <p className="text-xs text-slate-400">
          腾讯云 SdkAppId 请通过服务器环境变量 <code className="rounded bg-slate-100 px-1">TENCENT_SMS_SDK_APP_ID</code> 配置。
          「短信签名」须填控制台已审核的<strong>签名文字</strong>（如「上海智弘选科技」），勿填签名 ID（如 700692）。
          验证码有效期 6 分钟，60 秒内不可重复发送。
        </p>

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
