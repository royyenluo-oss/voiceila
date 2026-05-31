"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { AI_TEMPLATES, DEFAULT_OCR_PROMPT, DEFAULT_STRUCT_PROMPT } from "@/lib/ai/templates";
import { INBOUND_OCR_USER_PROMPT_TEMPLATE } from "@/lib/inbound-ocr-prompt";
import { getTemplateUi, validateCredentials } from "@/lib/ai/credential-schema";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

type Provider = {
  id: string;
  name: string;
  provider_type: "ocr" | "llm";
  version_tag: string;
  template_key: string;
  api_url: string;
  api_key: string;
  model_name: string;
  auth_type: string;
  temperature: number;
  ocr_prompt: string;
  struct_prompt: string;
  extra_config: Record<string, unknown>;
  is_enabled: boolean;
  is_system: boolean;
};

type GlobalConfig = {
  ocr_provider_id: string | null;
  llm_provider_id: string | null;
  config_mode: "platform" | "merchant";
  merchant_allowed_ocr_ids: string[];
  merchant_allowed_llm_ids: string[];
};

const emptyForm = {
  id: "",
  name: "",
  provider_type: "ocr" as "ocr" | "llm",
  version_tag: "",
  template_key: "custom",
  api_url: "",
  api_key: "",
  model_name: "",
  auth_type: "bearer",
  temperature: 0.1,
  ocr_prompt: DEFAULT_OCR_PROMPT,
  struct_prompt: DEFAULT_STRUCT_PROMPT,
  extra_config: {} as Record<string, unknown>,
  is_enabled: true,
};

export function AiSettingsPanel({ portal = "merchant" }: { portal?: "admin" | "merchant" }) {
  const { toast } = useVoiceilaToast();
  const [isAdmin, setIsAdmin] = useState(false);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [global, setGlobal] = useState<GlobalConfig | null>(null);
  const [ocrId, setOcrId] = useState("");
  const [llmId, setLlmId] = useState("");
  const [configMode, setConfigMode] = useState<"platform" | "merchant">("platform");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [merchantOcrId, setMerchantOcrId] = useState("");
  const [merchantLlmId, setMerchantLlmId] = useState("");
  const [allowedOcrIds, setAllowedOcrIds] = useState<Set<string>>(new Set());
  const [allowedLlmIds, setAllowedLlmIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    const cred = { credentials: "include" as RequestCredentials };
    const [pRes, gRes] = await Promise.all([fetch("/api/ai/providers", cred), fetch("/api/ai/global-config", cred)]);
    const pJson = (await pRes.json()) as { ok?: boolean; providers?: Provider[]; isAdmin?: boolean };
    const gJson = (await gRes.json()) as { ok?: boolean; global?: GlobalConfig; isAdmin?: boolean };
    setProviders(pJson.providers ?? []);
    const adminPortal = portal === "admin";
    setIsAdmin(adminPortal || Boolean(pJson.isAdmin ?? gJson.isAdmin));
    if (gJson.global) {
      setGlobal(gJson.global);
      setOcrId(gJson.global.ocr_provider_id ?? "");
      setLlmId(gJson.global.llm_provider_id ?? "");
      setConfigMode(gJson.global.config_mode ?? "platform");
    }
    if (portal === "merchant" && !pJson.isAdmin) {
      const mcRes = await fetch("/api/ai/merchant-config");
      const mcJson = (await mcRes.json()) as {
        configMode?: string;
        merchantConfig?: { ocr_provider_id?: string; llm_provider_id?: string };
        allowedOcr?: Provider[];
        allowedLlm?: Provider[];
      };
      if (mcJson.merchantConfig?.ocr_provider_id) setMerchantOcrId(mcJson.merchantConfig.ocr_provider_id);
      if (mcJson.merchantConfig?.llm_provider_id) setMerchantLlmId(mcJson.merchantConfig.llm_provider_id);
      if (mcJson.configMode) setConfigMode(mcJson.configMode as "platform" | "merchant");
      setAllowedOcrIds(new Set((mcJson.allowedOcr ?? []).map((p) => p.id)));
      setAllowedLlmIds(new Set((mcJson.allowedLlm ?? []).map((p) => p.id)));
    }
    setLoading(false);
  }, [portal]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveMerchantEngines() {
    const res = await fetch("/api/ai/merchant-config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ocr_provider_id: merchantOcrId, llm_provider_id: merchantLlmId }),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !j.ok) toast(j.error ?? "保存失败", "error");
    else toast("本商户 AI 引擎已保存", "success");
  }

  const enabledOcr = providers.filter((p) => {
    if (!p.is_enabled || p.provider_type !== "ocr") return false;
    if (!isAdmin && configMode === "merchant" && allowedOcrIds.size) return allowedOcrIds.has(p.id);
    return true;
  });
  const enabledLlm = providers.filter((p) => {
    if (!p.is_enabled || p.provider_type !== "llm") return false;
    if (!isAdmin && configMode === "merchant" && allowedLlmIds.size) return allowedLlmIds.has(p.id);
    return true;
  });

  async function saveGlobal() {
    if (!isAdmin) {
      toast("仅管理员可保存全局配置", "error");
      return;
    }
    const res = await fetch("/api/ai/global-config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ocr_provider_id: ocrId || null,
        llm_provider_id: llmId || null,
        config_mode: configMode,
        merchant_allowed_ocr_ids: enabledOcr.map((p) => p.id),
        merchant_allowed_llm_ids: enabledLlm.map((p) => p.id),
      }),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !j.ok) toast(j.error ?? "保存失败", "error");
    else {
      toast("全局 AI 配置已保存", "success");
      void load();
    }
  }

  function getCredValue(storage: "api_key" | "secret_key") {
    if (storage === "api_key") return form.api_key;
    const v = form.extra_config?.secret_key;
    return typeof v === "string" ? v : "";
  }

  function setCredValue(storage: "api_key" | "secret_key", value: string) {
    if (storage === "api_key") {
      setForm({ ...form, api_key: value });
      return;
    }
    setForm({ ...form, extra_config: { ...form.extra_config, secret_key: value } });
  }

  function openCreate() {
    setForm({ ...emptyForm, provider_type: "ocr" });
    setModalOpen(true);
  }

  function openEdit(p: Provider) {
    const secret = p.extra_config?.secret_key;
    setForm({
      id: p.id,
      name: p.name,
      provider_type: p.provider_type,
      version_tag: p.version_tag,
      template_key: p.template_key,
      api_url: p.api_url,
      api_key: p.api_key === "******" ? "" : p.api_key,
      model_name: p.model_name,
      auth_type: p.auth_type,
      temperature: Number(p.temperature ?? 0.1),
      ocr_prompt: p.ocr_prompt || DEFAULT_OCR_PROMPT,
      struct_prompt: p.struct_prompt || DEFAULT_STRUCT_PROMPT,
      extra_config: {
        ...p.extra_config,
        secret_key: secret === "******" ? "" : secret ?? "",
      },
      is_enabled: p.is_enabled,
    });
    setModalOpen(true);
  }

  function applyTemplate(key: string) {
    const t = AI_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    setForm((f) => ({
      ...f,
      template_key: key,
      provider_type: t.providerType,
      api_url: t.apiUrl,
      auth_type: t.authType,
      model_name: t.modelName,
      ocr_prompt: t.ocrPrompt,
      struct_prompt: t.structPrompt,
      api_key: "",
      extra_config: {},
    }));
  }

  const templateUi = getTemplateUi(form.template_key);

  async function submitProvider(e: FormEvent) {
    e.preventDefault();
    if (!canManageProviders) return;
    if (!form.name.trim() || !form.api_url.trim()) {
      toast("请填写服务商名称与接口地址", "error");
      return;
    }
    const credErr = validateCredentials(form.template_key, form.api_key, form.extra_config);
    if (credErr) {
      toast(credErr, "error");
      return;
    }
    const payload = { ...form, temperature: Number(form.temperature) };
    const res = await fetch(form.id ? `/api/ai/providers/${form.id}` : "/api/ai/providers", {
      method: form.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !j.ok) toast(j.error ?? "保存失败", "error");
    else {
      toast("服务商已保存", "success");
      setModalOpen(false);
      void load();
    }
  }

  async function deleteProvider(id: string) {
    if (!confirm("确定删除该服务商？")) return;
    const res = await fetch(`/api/ai/providers/${id}`, { method: "DELETE" });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !j.ok) toast(j.error ?? "删除失败", "error");
    else {
      toast("已删除", "success");
      void load();
    }
  }

  if (loading) return <p className="text-sm text-gray-500">加载 AI 配置...</p>;

  const canManageProviders = isAdmin || (portal === "merchant" && configMode === "merchant");

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
        <h3 className="font-medium text-gray-800">全局引擎配置</h3>
        <p className="mt-1 text-xs text-gray-500">OCR 仅可选 OCR 类型；结构化映射仅可选 LLM 类型。禁用服务商不会出现在下拉中。</p>
        {isAdmin ? (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <span>使用模式</span>
            <select value={configMode} onChange={(e) => setConfigMode(e.target.value as "platform" | "merchant")} className="rounded border px-2 py-1">
              <option value="platform">平台统一配置（商户不可自选）</option>
              <option value="merchant">商户自主选配（在授权范围内选择）</option>
            </select>
          </label>
        ) : (
          <p className="mt-2 text-xs text-gray-600">当前模式：{configMode === "merchant" ? "商户自主选配" : "平台统一配置"}</p>
        )}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm">
            OCR 识别引擎
            <select value={ocrId} onChange={(e) => setOcrId(e.target.value)} disabled={!isAdmin} className="mt-1 w-full rounded-lg border px-3 py-2">
              <option value="">请选择</option>
              {enabledOcr.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.version_tag})</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            单据文案结构化映射引擎
            <select value={llmId} onChange={(e) => setLlmId(e.target.value)} disabled={!isAdmin} className="mt-1 w-full rounded-lg border px-3 py-2">
              <option value="">请选择</option>
              {enabledLlm.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.version_tag})</option>
              ))}
            </select>
          </label>
        </div>
        {isAdmin ? (
          <button type="button" onClick={() => void saveGlobal()} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
            保存全局配置
          </button>
        ) : configMode === "merchant" ? (
          <div className="mt-3 border-t border-indigo-100 pt-3">
            <p className="text-xs text-gray-600 mb-2">您可在管理员授权范围内为本商户选择引擎（下属门店共用）。</p>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm">
                本商户 OCR
                <select value={merchantOcrId} onChange={(e) => setMerchantOcrId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
                  <option value="">请选择</option>
                  {enabledOcr.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                本商户结构化引擎
                <select value={merchantLlmId} onChange={(e) => setMerchantLlmId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
                  <option value="">请选择</option>
                  {enabledLlm.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <button type="button" onClick={() => void saveMerchantEngines()} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
              保存本商户引擎
            </button>
          </div>
        ) : null}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium text-gray-800">AI 服务商列表</h3>
          {canManageProviders ? (
            <button type="button" onClick={openCreate} className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700">
              新增 AI 服务商
            </button>
          ) : null}
        </div>
        <div className="overflow-x-auto rounded-xl border">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2">名称</th>
                <th className="px-3 py-2">类型</th>
                <th className="px-3 py-2">版本号</th>
                <th className="px-3 py-2">接口地址</th>
                <th className="px-3 py-2">启用</th>
                {canManageProviders ? <th className="px-3 py-2">操作</th> : null}
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2">{p.provider_type === "ocr" ? "OCR" : "LLM"}</td>
                  <td className="px-3 py-2">{p.version_tag}</td>
                  <td className="max-w-[200px] truncate px-3 py-2" title={p.api_url}>{p.api_url}</td>
                  <td className="px-3 py-2">{p.is_enabled ? "是" : "否"}</td>
                  {canManageProviders ? (
                    <td className="px-3 py-2 space-x-2">
                      <button type="button" onClick={() => openEdit(p)} className="text-indigo-600">编辑</button>
                      {!p.is_system ? (
                        <button type="button" onClick={() => void deleteProvider(p.id)} className="text-red-600">删除</button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && canManageProviders ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitProvider} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">{form.id ? "编辑" : "新增"} AI 服务商</h3>
            <div className="mt-4 grid gap-3">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="服务商名称 *" className="rounded-lg border px-3 py-2 text-sm" required />
              <select value={form.provider_type} onChange={(e) => setForm({ ...form, provider_type: e.target.value as "ocr" | "llm" })} className="rounded-lg border px-3 py-2 text-sm">
                <option value="ocr">OCR</option>
                <option value="llm">LLM</option>
              </select>
              <input value={form.version_tag} onChange={(e) => setForm({ ...form, version_tag: e.target.value })} placeholder="版本号 *" className="rounded-lg border px-3 py-2 text-sm" required />
              <select value={form.template_key} onChange={(e) => applyTemplate(e.target.value)} className="rounded-lg border px-3 py-2 text-sm">
                {AI_TEMPLATES.filter((t) => t.providerType === form.provider_type || t.key === "custom").map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
              {templateUi.credentialHint ? (
                <p className="text-xs text-gray-500">{templateUi.credentialHint}</p>
              ) : null}
              {templateUi.credentialFields.map((field) => (
                <label key={field.storage} className="block text-sm">
                  {field.label}{field.required ? " *" : ""}
                  <input
                    type="password"
                    autoComplete="off"
                    value={getCredValue(field.storage)}
                    onChange={(e) => setCredValue(field.storage, e.target.value)}
                    placeholder={field.placeholder}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    required={field.required}
                  />
                </label>
              ))}
              {templateUi.showAdvanced ? (
                <>
                  <input value={form.api_url} onChange={(e) => setForm({ ...form, api_url: e.target.value })} placeholder="接口 URL *" className="rounded-lg border px-3 py-2 text-sm" required />
                  <input value={form.model_name} onChange={(e) => setForm({ ...form, model_name: e.target.value })} placeholder="模型名称" className="rounded-lg border px-3 py-2 text-sm" />
                  <select value={form.auth_type} onChange={(e) => setForm({ ...form, auth_type: e.target.value })} className="rounded-lg border px-3 py-2 text-sm">
                    <option value="bearer">Bearer</option>
                    <option value="api-key">Api-Key</option>
                    <option value="token">Token</option>
                    <option value="none">无鉴权</option>
                  </select>
                </>
              ) : (
                <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">
                  接口地址、鉴权方式、模型已按模板自动配置，无需手动填写。
                </p>
              )}
              {form.provider_type === "llm" ? (
                <input type="number" step="0.01" value={form.temperature} onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })} placeholder="温度值" className="rounded-lg border px-3 py-2 text-sm" />
              ) : null}
              <textarea value={form.ocr_prompt} onChange={(e) => setForm({ ...form, ocr_prompt: e.target.value })} rows={2} className="rounded-lg border px-3 py-2 text-sm" placeholder="OCR 提示词" />
              {form.provider_type === "llm" ? (
                <>
                  <textarea
                    value={form.struct_prompt}
                    onChange={(e) => setForm({ ...form, struct_prompt: e.target.value })}
                    rows={4}
                    className="rounded-lg border px-3 py-2 text-sm font-mono"
                    placeholder="System 系统提示词（入库吊牌结构化）"
                  />
                  <textarea
                    value={String(form.extra_config.inbound_user_prompt ?? INBOUND_OCR_USER_PROMPT_TEMPLATE)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        extra_config: { ...form.extra_config, inbound_user_prompt: e.target.value },
                      })
                    }
                    rows={4}
                    className="rounded-lg border px-3 py-2 text-sm font-mono"
                    placeholder="User 用户提示词（含 {ocr} 占位符）"
                  />
                </>
              ) : (
                <textarea value={form.struct_prompt} onChange={(e) => setForm({ ...form, struct_prompt: e.target.value })} rows={2} className="rounded-lg border px-3 py-2 text-sm" placeholder="结构化提示词" />
              )}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_enabled} onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })} />
                启用
              </label>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">保存</button>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm">取消</button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
