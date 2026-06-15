"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type StorePayConfig = {
  store_id: string;
  wechat_micropay_enabled: boolean;
  wechat_mch_id: string;
  wechat_app_id: string;
  wechat_apiv3_key: string;
  wechat_cert_serial_no: string;
  wechat_key_path: string;
  wechat_cert_path: string;
  wechat_notify_url: string;
  wechatConfigured: boolean;
  wechatMicropayActive: boolean;
  wechatKeyExists: boolean;
  wechatCertExists: boolean;
};

type Props = {
  storeId: string;
};

export function StoreWechatPaySettings({ storeId }: Props) {
  const [config, setConfig] = useState<StorePayConfig | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [mchId, setMchId] = useState("");
  const [appId, setAppId] = useState("");
  const [apiv3Key, setApiv3Key] = useState("");
  const [certSerial, setCertSerial] = useState("");
  const [notifyUrl, setNotifyUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"key" | "cert" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const keyInputRef = useRef<HTMLInputElement>(null);
  const certInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!storeId) return;
    setLoading(true);
    setMessage("");
    setError("");
    void (async () => {
      try {
        const res = await fetch(`/api/store/payment-config?storeId=${encodeURIComponent(storeId)}`, {
          credentials: "include",
        });
        const j = (await res.json()) as { ok?: boolean; config?: StorePayConfig; error?: string };
        if (!res.ok || !j.config) {
          setError(j.error ?? "加载支付配置失败");
          return;
        }
        setConfig(j.config);
        setEnabled(j.config.wechat_micropay_enabled);
        setMchId(j.config.wechat_mch_id);
        setAppId(j.config.wechat_app_id);
        setApiv3Key("");
        setCertSerial(j.config.wechat_cert_serial_no);
        setNotifyUrl(j.config.wechat_notify_url);
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setLoading(false);
      }
    })();
  }, [storeId]);

  async function uploadCert(kind: "key" | "cert", file: File) {
    if (!storeId) return;
    setUploading(kind);
    setMessage("");
    setError("");
    try {
      const form = new FormData();
      form.set("storeId", storeId);
      form.set("kind", kind);
      form.set("file", file);
      const res = await fetch("/api/store/payment-config/upload-cert", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const j = (await res.json()) as {
        ok?: boolean;
        config?: StorePayConfig;
        error?: string;
        message?: string;
      };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "上传失败");
        return;
      }
      if (j.config) {
        setConfig(j.config);
        setCertSerial(j.config.wechat_cert_serial_no);
      }
      setMessage(j.message ?? "已上传");
    } catch (e) {
      setError(e instanceof Error ? e.message : "上传失败");
    } finally {
      setUploading(null);
      if (kind === "key" && keyInputRef.current) keyInputRef.current.value = "";
      if (kind === "cert" && certInputRef.current) certInputRef.current.value = "";
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!storeId) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const payload: Record<string, unknown> = {
        storeId,
        wechat_micropay_enabled: enabled,
        wechat_mch_id: mchId.trim(),
        wechat_app_id: appId.trim(),
        wechat_cert_serial_no: certSerial.trim(),
        wechat_notify_url: notifyUrl.trim(),
      };
      if (apiv3Key.trim()) payload.wechat_apiv3_key = apiv3Key.trim();

      const res = await fetch("/api/store/payment-config", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await res.json()) as { ok?: boolean; config?: StorePayConfig; error?: string; message?: string };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      if (j.config) {
        setConfig(j.config);
        setApiv3Key("");
      }
      setMessage(j.message ?? "门店支付配置已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (!storeId) return null;

  return (
    <form onSubmit={handleSave} className="mt-4 space-y-3 rounded-xl border border-orange-200 bg-orange-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">微信付款码收款（本门店独立配置）</h3>
          <p className="text-xs text-slate-500">
            每个门店单独配置商户号与证书；连锁多店请分别上传，互不影响
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            config?.wechatMicropayActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
          }`}
        >
          {config?.wechatMicropayActive ? "已生效" : "未生效"}
        </span>
      </div>

      {loading ? <p className="text-xs text-slate-500">加载支付配置…</p> : null}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        启用微信付款码收款
      </label>

      <label className="block text-sm">
        微信商户号
        <input
          value={mchId}
          onChange={(e) => setMchId(e.target.value)}
          className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
          placeholder="本门店微信支付商户号"
        />
      </label>

      <label className="block text-sm">
        AppID（选填，付款码建议填写）
        <input
          value={appId}
          onChange={(e) => setAppId(e.target.value)}
          className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
          placeholder="与商户号绑定的 AppID；留空则尝试使用环境变量"
        />
        <span className="mt-1 block text-xs text-slate-500">
          保存配置可不填；实际收款时若仍无 AppID 会提示填写（小程序 JSAPI 也依赖此项）
        </span>
      </label>

      <label className="block text-sm">
        API v3 密钥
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
        证书序列号（可留空，上传证书后自动读取）
        <input
          value={certSerial}
          onChange={(e) => setCertSerial(e.target.value)}
          className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block rounded-lg border border-dashed border-slate-300 bg-white p-3 text-sm">
          <span className="font-medium text-slate-800">商户私钥 apiclient_key.pem</span>
          <input
            ref={keyInputRef}
            type="file"
            accept=".pem,.key,text/plain"
            disabled={uploading !== null}
            className="mt-2 block w-full text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadCert("key", f);
            }}
          />
          <span className={`mt-1 block text-xs ${config?.wechatKeyExists ? "text-emerald-700" : "text-amber-700"}`}>
            {uploading === "key" ? "上传中…" : config?.wechatKeyExists ? "已上传" : "未上传（必填）"}
          </span>
        </label>

        <label className="block rounded-lg border border-dashed border-slate-300 bg-white p-3 text-sm">
          <span className="font-medium text-slate-800">商户证书 apiclient_cert.pem</span>
          <input
            ref={certInputRef}
            type="file"
            accept=".pem,.crt,text/plain"
            disabled={uploading !== null}
            className="mt-2 block w-full text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadCert("cert", f);
            }}
          />
          <span className={`mt-1 block text-xs ${config?.wechatCertExists ? "text-emerald-700" : "text-slate-500"}`}>
            {uploading === "cert" ? "上传中…" : config?.wechatCertExists ? "已上传" : "建议上传（用于读取序列号）"}
          </span>
        </label>
      </div>

      <label className="block text-sm">
        支付回调 URL
        <input
          value={notifyUrl}
          onChange={(e) => setNotifyUrl(e.target.value)}
          placeholder={`https://域名/api/payment/wechat/notify/store?store_id=${storeId}`}
          className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
        />
      </label>

      {config?.wechat_key_path ? (
        <p className="text-xs text-slate-400">私钥存储：{config.wechat_key_path}</p>
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-600">{message}</p> : null}

      <button
        type="submit"
        disabled={saving || loading || uploading !== null}
        className="rounded-lg bg-[#ff6b00] px-4 py-2 text-sm text-white disabled:opacity-60"
      >
        {saving ? "保存中…" : "保存微信收款配置"}
      </button>
    </form>
  );
}
