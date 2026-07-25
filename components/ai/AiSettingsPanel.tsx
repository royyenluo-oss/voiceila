"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { AI_TEMPLATES, DEFAULT_OCR_PROMPT, DEFAULT_STRUCT_PROMPT } from "@/lib/ai/templates";
import { INBOUND_OCR_USER_PROMPT_TEMPLATE } from "@/lib/inbound-ocr-prompt";
import { getTemplateUi, validateCredentials } from "@/lib/ai/credential-schema";
import {
  DEFAULT_QIANFAN_MODEL,
  QIANFAN_LLM_MODELS,
  findQianfanModel,
  qianfanProviderDisplayName,
} from "@/lib/ai/qianfan-models";
import {
  DEFAULT_DOUBAO_VISION_MODEL,
  DOUBAO_VISION_LLM_MODELS,
  findDoubaoVisionModel,
  doubaoProviderDisplayName,
  DEFAULT_DOUBAO_OCR_MODEL,
  DOUBAO_OCR_MODELS,
  findDoubaoOcrModel,
  doubaoOcrDisplayName,
} from "@/lib/ai/doubao-models";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import {
  DEFAULT_ASSISTANT_SCRIPTS,
  parseAssistantScripts,
  type AssistantScriptsConfig,
} from "@/lib/merchant/assistant-defaults";
import {
  DEFAULT_BROADCAST_LIMITS,
  DEFAULT_ACTION_MESSAGES,
  type AssistantBroadcastLimits,
  type AssistantBroadcastPolicy,
} from "@/lib/merchant/assistant-broadcast";
import {
  BAIDU_VOICE_LIBRARY_LABELS,
  findVoice,
  inferLibraryFromPer,
  normalizeBaiduTtsFields,
  parseVoiceLibrary,
  resolveBaiduPer,
  voiceDisplayLabel,
  voiceVolMax,
  voicesForLibrary,
  type BaiduVoiceLibrary,
} from "@/lib/ai/baidu-tts-voices";

type Provider = {
  id: string;
  name: string;
  provider_type: "ocr" | "llm" | "tts" | "asr";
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

type OcrUsageStat = {
  provider_id: string | null;
  provider_name: string | null;
  total: number;
  ok: number;
  error: number;
};

type GlobalConfig = {
  ocr_provider_id: string | null;
  llm_provider_id: string | null;
  tts_provider_id: string | null;
  asr_provider_id: string | null;
  config_mode: "platform" | "merchant";
  merchant_allowed_ocr_ids: string[];
  merchant_allowed_llm_ids: string[];
  merchant_allowed_tts_ids: string[];
  merchant_allowed_asr_ids: string[];
  auto_failover_enabled?: boolean;
};

const emptyForm = {
  id: "",
  name: "",
  provider_type: "ocr" as "ocr" | "llm" | "tts" | "asr",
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
  const [ttsId, setTtsId] = useState("");
  const [asrId, setAsrId] = useState("");
  const [configMode, setConfigMode] = useState<"platform" | "merchant">("platform");
  const [autoFailoverEnabled, setAutoFailoverEnabled] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [merchantOcrId, setMerchantOcrId] = useState("");
  const [merchantLlmId, setMerchantLlmId] = useState("");
  const [merchantTtsId, setMerchantTtsId] = useState("");
  const [merchantAsrId, setMerchantAsrId] = useState("");
  const [allowedOcrIds, setAllowedOcrIds] = useState<Set<string>>(new Set());
  const [allowedLlmIds, setAllowedLlmIds] = useState<Set<string>>(new Set());
  const [allowedTtsIds, setAllowedTtsIds] = useState<Set<string>>(new Set());
  const [allowedAsrIds, setAllowedAsrIds] = useState<Set<string>>(new Set());
  const [ocrUsageStats, setOcrUsageStats] = useState<OcrUsageStat[]>([]);
  const [ocrUsageTotal, setOcrUsageTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const cred = { credentials: "include" as RequestCredentials };
    const [pRes, gRes, uRes] = await Promise.all([
      fetch("/api/ai/providers", cred),
      fetch("/api/ai/global-config", cred),
      fetch("/api/ai/ocr-usage", cred),
    ]);
    const pJson = (await pRes.json()) as { ok?: boolean; providers?: Provider[]; isAdmin?: boolean };
    const gJson = (await gRes.json()) as { ok?: boolean; global?: GlobalConfig; isAdmin?: boolean };
    const uJson = (await uRes.json()) as { ok?: boolean; stats?: OcrUsageStat[]; total?: number };
    setProviders(pJson.providers ?? []);
    setOcrUsageStats(uJson.stats ?? []);
    setOcrUsageTotal(uJson.total ?? 0);
    const adminPortal = portal === "admin";
    setIsAdmin(adminPortal || Boolean(pJson.isAdmin ?? gJson.isAdmin));
    if (gJson.global) {
      setGlobal(gJson.global);
      setOcrId(gJson.global.ocr_provider_id ?? "");
      setLlmId(gJson.global.llm_provider_id ?? "");
      setTtsId(gJson.global.tts_provider_id ?? "");
      setAsrId(gJson.global.asr_provider_id ?? "");
      setConfigMode(gJson.global.config_mode ?? "platform");
      setAutoFailoverEnabled(Boolean(gJson.global.auto_failover_enabled));
    }
    if (portal === "merchant" && !pJson.isAdmin) {
      const mcRes = await fetch("/api/ai/merchant-config");
      const mcJson = (await mcRes.json()) as {
        configMode?: string;
        merchantConfig?: { ocr_provider_id?: string; llm_provider_id?: string; tts_provider_id?: string; asr_provider_id?: string };
        allowedOcr?: Provider[];
        allowedLlm?: Provider[];
        allowedTts?: Provider[];
        allowedAsr?: Provider[];
      };
      if (mcJson.merchantConfig?.ocr_provider_id) setMerchantOcrId(mcJson.merchantConfig.ocr_provider_id);
      if (mcJson.merchantConfig?.llm_provider_id) setMerchantLlmId(mcJson.merchantConfig.llm_provider_id);
      if (mcJson.merchantConfig?.tts_provider_id) setMerchantTtsId(mcJson.merchantConfig.tts_provider_id);
      if (mcJson.merchantConfig?.asr_provider_id) setMerchantAsrId(mcJson.merchantConfig.asr_provider_id);
      if (mcJson.configMode) setConfigMode(mcJson.configMode as "platform" | "merchant");
      setAllowedOcrIds(new Set((mcJson.allowedOcr ?? []).map((p) => p.id)));
      setAllowedLlmIds(new Set((mcJson.allowedLlm ?? []).map((p) => p.id)));
      setAllowedTtsIds(new Set((mcJson.allowedTts ?? []).map((p) => p.id)));
      setAllowedAsrIds(new Set((mcJson.allowedAsr ?? []).map((p) => p.id)));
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
      body: JSON.stringify({
        ocr_provider_id: merchantOcrId,
        llm_provider_id: merchantLlmId,
        tts_provider_id: merchantTtsId,
        asr_provider_id: merchantAsrId,
      }),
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

  const enabledTts = providers.filter((p) => {
    if (!p.is_enabled || p.provider_type !== "tts") return false;
    if (!isAdmin && configMode === "merchant" && allowedTtsIds.size) return allowedTtsIds.has(p.id);
    return true;
  });
  const enabledAsr = providers.filter((p) => {
    if (!p.is_enabled || p.provider_type !== "asr") return false;
    if (!isAdmin && configMode === "merchant" && allowedAsrIds.size) return allowedAsrIds.has(p.id);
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
        tts_provider_id: ttsId || null,
        asr_provider_id: asrId || null,
        config_mode: configMode,
        merchant_allowed_ocr_ids: enabledOcr.map((p) => p.id),
        merchant_allowed_llm_ids: enabledLlm.map((p) => p.id),
        merchant_allowed_tts_ids: enabledTts.map((p) => p.id),
        merchant_allowed_asr_ids: enabledAsr.map((p) => p.id),
        auto_failover_enabled: autoFailoverEnabled,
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
    let modelName = p.model_name;
    let extraConfig = {
      ...p.extra_config,
      secret_key: secret === "******" ? "" : secret ?? "",
    };
    if (p.template_key === "baidu_tts") {
      const normalized = normalizeBaiduTtsFields(p.model_name, extraConfig);
      modelName = normalized.model_name;
      extraConfig = { ...extraConfig, ...normalized.extra_config };
    }
    setForm({
      id: p.id,
      name: p.name,
      provider_type: p.provider_type,
      version_tag: p.version_tag,
      template_key: p.template_key,
      api_url: p.api_url,
      api_key: p.api_key === "******" ? "" : p.api_key,
      model_name: modelName,
      auth_type: p.auth_type,
      temperature: Number(p.temperature ?? 0.1),
      ocr_prompt: p.ocr_prompt || DEFAULT_OCR_PROMPT,
      struct_prompt: p.struct_prompt || DEFAULT_STRUCT_PROMPT,
      extra_config: extraConfig,
      is_enabled: p.is_enabled,
    });
    setModalOpen(true);
  }

  function applyQianfanModel(modelId: string) {
    const model = findQianfanModel(modelId) ?? DEFAULT_QIANFAN_MODEL;
    setForm((f) => ({
      ...f,
      model_name: model.id,
      name: qianfanProviderDisplayName(model.shortLabel),
      version_tag: model.id,
    }));
  }

  function applyDoubaoVisionModel(modelId: string) {
    const model = findDoubaoVisionModel(modelId) ?? DEFAULT_DOUBAO_VISION_MODEL;
    setForm((f) => ({
      ...f,
      model_name: model.id,
      name: doubaoProviderDisplayName(model.shortLabel),
      version_tag: model.id,
    }));
  }

  function applyDoubaoOcrModel(modelId: string) {
    const model = findDoubaoOcrModel(modelId) ?? DEFAULT_DOUBAO_OCR_MODEL;
    setForm((f) => ({
      ...f,
      model_name: model.id,
      name: doubaoOcrDisplayName(model.shortLabel),
      version_tag: model.id,
    }));
  }

  function applyTemplate(key: string) {
    const t = AI_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    const next = {
      template_key: key,
      provider_type: t.providerType,
      api_url: t.apiUrl,
      auth_type: t.authType,
      model_name: t.modelName,
      ocr_prompt: t.ocrPrompt,
      struct_prompt: t.structPrompt,
      api_key: "",
      extra_config: {},
    };
    if (key === "qianfan_llm") {
      const model = findQianfanModel(t.modelName) ?? DEFAULT_QIANFAN_MODEL;
      setForm((f) => ({
        ...f,
        ...next,
        model_name: model.id,
        name: qianfanProviderDisplayName(model.shortLabel),
        version_tag: model.id,
      }));
      return;
    }
    if (key === "doubao_vision_llm") {
      const model = findDoubaoVisionModel(t.modelName) ?? DEFAULT_DOUBAO_VISION_MODEL;
      setForm((f) => ({
        ...f,
        ...next,
        model_name: model.id,
        name: doubaoProviderDisplayName(model.shortLabel),
        version_tag: model.id,
      }));
      return;
    }
    if (key === "doubao_ocr") {
      const model = findDoubaoOcrModel(t.modelName) ?? DEFAULT_DOUBAO_OCR_MODEL;
      setForm((f) => ({
        ...f,
        ...next,
        model_name: model.id,
        name: doubaoOcrDisplayName(model.shortLabel),
        version_tag: model.id,
      }));
      return;
    }
    if (key === "baidu_tts") {
      setForm((f) => ({
        ...f,
        ...next,
        name: "百度短文本在线合成",
        version_tag: "1.0",
        extra_config: { ...(t.extraConfig ?? {}), secret_key: "" },
      }));
      return;
    }
    setForm((f) => ({ ...f, ...next }));
  }

  const templateUi = getTemplateUi(form.template_key);

  function getAssistantScriptsForm(): AssistantScriptsConfig {
    return parseAssistantScripts(form.extra_config.assistant_scripts);
  }

  function patchAssistantScripts(patch: Partial<AssistantScriptsConfig>) {
    const current = getAssistantScriptsForm();
    setForm({
      ...form,
      extra_config: {
        ...form.extra_config,
        assistant_scripts: { ...current, ...patch },
      },
    });
  }

  function patchBroadcastPolicy(patch: {
    dailyLimits?: Partial<AssistantBroadcastLimits>;
    actionMessages?: Partial<AssistantBroadcastPolicy["actionMessages"]>;
  }) {
    const current = getAssistantScriptsForm().broadcastPolicy;
    patchAssistantScripts({
      broadcastPolicy: {
        dailyLimits: { ...current.dailyLimits, ...patch.dailyLimits },
        actionMessages: { ...current.actionMessages, ...patch.actionMessages },
      },
    });
  }

  function getBaiduVoiceLibrary(): BaiduVoiceLibrary {
    const lib = form.extra_config.voice_library;
    if (lib) return parseVoiceLibrary(lib);
    return inferLibraryFromPer(resolveBaiduPer(form.extra_config, form.model_name));
  }

  function setBaiduVoiceLibrary(library: BaiduVoiceLibrary) {
    const voices = voicesForLibrary(library);
    const currentPer = resolveBaiduPer(form.extra_config, form.model_name);
    const keep = voices.some((v) => v.per === currentPer) ? currentPer : (voices[0]?.per ?? 0);
    const volMax = voiceVolMax(library);
    const vol = Math.min(volMax, Number(form.extra_config.vol ?? 5));
    setForm({
      ...form,
      model_name: String(keep),
      extra_config: {
        ...form.extra_config,
        voice_library: library,
        per: keep,
        vol,
      },
    });
  }

  function setBaiduVoicePer(per: number) {
    const voice = findVoice(per);
    setForm({
      ...form,
      model_name: String(per),
      extra_config: {
        ...form.extra_config,
        per,
        voice_library: voice?.library ?? getBaiduVoiceLibrary(),
      },
    });
  }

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
    let payload = { ...form, temperature: Number(form.temperature) };
    if (form.template_key === "baidu_tts") {
      const normalized = normalizeBaiduTtsFields(form.model_name, form.extra_config);
      payload = {
        ...payload,
        model_name: normalized.model_name,
        extra_config: normalized.extra_config,
      };
    }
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

  const ocrProviders = providers.filter((p) => p.provider_type === "ocr");
  const llmProviders = providers.filter((p) => p.provider_type === "llm");
  const ttsProviders = providers.filter((p) => p.provider_type === "tts");
  const asrProviders = providers.filter((p) => p.provider_type === "asr");

  function providerTypeLabel(type: Provider["provider_type"]) {
    if (type === "ocr") return "OCR";
    if (type === "tts") return "语音合成";
    if (type === "asr") return "语音识别";
    return "LLM";
  }

  function ocrUsageForProvider(provider: Provider): OcrUsageStat | undefined {
    return ocrUsageStats.find((s) => s.provider_id === provider.id);
  }

  function renderProviderTable(rows: Provider[], showUsage: boolean) {
    return (
      <div className="overflow-x-auto rounded-xl border">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2">名称</th>
              <th className="px-3 py-2">类型</th>
              {showUsage ? <th className="px-3 py-2">调用次数</th> : null}
              <th className="px-3 py-2">版本号</th>
              <th className="px-3 py-2">接口地址</th>
              <th className="px-3 py-2">启用</th>
              {canManageProviders ? <th className="px-3 py-2">操作</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const usage = showUsage ? ocrUsageForProvider(p) : undefined;
              return (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2">{providerTypeLabel(p.provider_type)}</td>
                  {showUsage ? (
                    <td className="px-3 py-2 whitespace-nowrap">
                      {usage ? (
                        <span title={`成功 ${usage.ok} / 失败 ${usage.error}`}>
                          {usage.total} 次
                          {usage.error > 0 ? <span className="ml-1 text-amber-600">({usage.error} 失败)</span> : null}
                        </span>
                      ) : (
                        <span className="text-gray-400">0 次</span>
                      )}
                    </td>
                  ) : null}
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
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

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
          <label className="block text-sm md:col-span-2">
            语音合成引擎（TTS）
            <select value={ttsId} onChange={(e) => setTtsId(e.target.value)} disabled={!isAdmin} className="mt-1 w-full rounded-lg border px-3 py-2">
              <option value="">请选择</option>
              {enabledTts.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.version_tag})</option>
              ))}
            </select>
          </label>
          <label className="block text-sm md:col-span-2">
            语音识别引擎（ASR）
            <select value={asrId} onChange={(e) => setAsrId(e.target.value)} disabled={!isAdmin} className="mt-1 w-full rounded-lg border px-3 py-2">
              <option value="">请选择</option>
              {enabledAsr.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.version_tag})</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-500">
              讯飞「实时听写」：H5 边说边出字；百度/讯飞「录后识别」：录完再显示文案。识别后均经 LLM 理解再执行。
            </span>
          </label>
        </div>
        {portal === "admin" && isAdmin ? (
          <label
            className="mt-3 flex cursor-help items-start gap-2 text-sm"
            title="开启后，若当前 OCR 或 LLM 调用失败，将按服务商排序依次尝试下一个可用引擎；全部失败时才向用户报错。"
          >
            <input
              type="checkbox"
              checked={autoFailoverEnabled}
              onChange={(e) => setAutoFailoverEnabled(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              允许自动切换引擎
              <span className="mt-0.5 block text-xs font-normal text-gray-500">
                鼠标悬停查看说明：OCR / LLM 不通时按顺序切换，全部失败才报错
              </span>
            </span>
          </label>
        ) : null}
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
              <label className="block text-sm md:col-span-2">
                本商户语音合成
                <select value={merchantTtsId} onChange={(e) => setMerchantTtsId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
                  <option value="">请选择</option>
                  {enabledTts.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm md:col-span-2">
                本商户语音识别
                <select value={merchantAsrId} onChange={(e) => setMerchantAsrId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
                  <option value="">请选择</option>
                  {enabledAsr.map((p) => (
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
          <h3 className="font-medium text-gray-800">OCR 服务商</h3>
          {canManageProviders ? (
            <button
              type="button"
              onClick={() => {
                setForm({ ...emptyForm, provider_type: "ocr" });
                setModalOpen(true);
              }}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700"
            >
              新增 OCR 服务商
            </button>
          ) : null}
        </div>
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <p className="text-xs font-medium text-slate-700">OCR 调用统计（近 30 天）</p>
          <p className="mt-1 text-sm text-slate-800">
            合计 <strong>{ocrUsageTotal}</strong> 次
            {ocrUsageStats.length > 0 ? (
              <span className="text-slate-600">
                {" "}
                ·{" "}
                {ocrUsageStats.map((s) => (
                  <span key={`${s.provider_id}-${s.provider_name}`} className="mr-2 inline-block">
                    {s.provider_name ?? "未知"} {s.total} 次
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-slate-500"> · 暂无调用记录</span>
            )}
          </p>
        </div>
        {renderProviderTable(ocrProviders, true)}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium text-gray-800">LLM 服务商</h3>
          {canManageProviders ? (
            <button
              type="button"
              onClick={() => {
                setForm({ ...emptyForm, provider_type: "llm" });
                setModalOpen(true);
              }}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700"
            >
              新增 LLM 服务商
            </button>
          ) : null}
        </div>
        {renderProviderTable(llmProviders, false)}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium text-gray-800">语音合成服务商</h3>
          {canManageProviders ? (
            <button
              type="button"
              onClick={() => {
                const t = AI_TEMPLATES.find((x) => x.key === "baidu_tts");
                setForm({
                  ...emptyForm,
                  provider_type: "tts",
                  template_key: "baidu_tts",
                  name: t?.label ?? "百度短文本在线合成",
                  api_url: t?.apiUrl ?? "",
                  auth_type: t?.authType ?? "token",
                  model_name: t?.modelName ?? "0",
                  version_tag: "1.0",
                  extra_config: { ...(t?.extraConfig ?? {}), secret_key: "" },
                });
                setModalOpen(true);
              }}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700"
            >
              新增 TTS 服务商
            </button>
          ) : null}
        </div>
        {renderProviderTable(ttsProviders, false)}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium text-gray-800">语音识别服务商</h3>
          {canManageProviders ? (
            <button
              type="button"
              onClick={() => {
                const t = AI_TEMPLATES.find((x) => x.key === "xfyun_iat_realtime");
                setForm({
                  ...emptyForm,
                  provider_type: "asr",
                  template_key: "xfyun_iat_realtime",
                  name: t?.label ?? "讯飞语音听写（实时出字）",
                  api_url: t?.apiUrl ?? "",
                  auth_type: t?.authType ?? "api-key",
                  model_name: t?.modelName ?? "zh_cn",
                  version_tag: "1.0",
                  extra_config: { ...(t?.extraConfig ?? {}), secret_key: "", app_id: "" },
                });
                setModalOpen(true);
              }}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700"
            >
              新增 ASR 服务商
            </button>
          ) : null}
        </div>
        {renderProviderTable(asrProviders, false)}
      </section>

      {modalOpen && canManageProviders ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitProvider} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">{form.id ? "编辑" : "新增"} AI 服务商</h3>
            <div className="mt-4 grid gap-3">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="服务商名称 *" className="rounded-lg border px-3 py-2 text-sm" required />
              <select value={form.provider_type} onChange={(e) => setForm({ ...form, provider_type: e.target.value as "ocr" | "llm" | "tts" | "asr" })} className="rounded-lg border px-3 py-2 text-sm">
                <option value="ocr">OCR</option>
                <option value="llm">LLM</option>
                <option value="tts">语音合成</option>
                <option value="asr">语音识别</option>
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
              {form.template_key === "qianfan_llm" ? (
                <label className="block text-sm">
                  千帆模型 *
                  <select
                    value={form.model_name || DEFAULT_QIANFAN_MODEL.id}
                    onChange={(e) => applyQianfanModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    required
                  >
                    {Array.from(new Set(QIANFAN_LLM_MODELS.map((m) => m.group))).map((group) => (
                      <optgroup key={group} label={group}>
                        {QIANFAN_LLM_MODELS.filter((m) => m.group === group).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {form.model_name && !findQianfanModel(form.model_name) ? (
                      <option value={form.model_name}>当前：{form.model_name}</option>
                    ) : null}
                  </select>
                  <span className="mt-1 block text-xs text-gray-500">
                    服务商名称将显示为「{form.name || qianfanProviderDisplayName(DEFAULT_QIANFAN_MODEL.shortLabel)}」
                  </span>
                </label>
              ) : null}
              {form.template_key === "doubao_vision_llm" ? (
                <>
                  <label className="block text-sm">
                    豆包视觉模型 *
                    <select
                      value={form.model_name || DEFAULT_DOUBAO_VISION_MODEL.id}
                      onChange={(e) => applyDoubaoVisionModel(e.target.value)}
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      required
                    >
                      {Array.from(new Set(DOUBAO_VISION_LLM_MODELS.map((m) => m.group))).map((group) => (
                        <optgroup key={group} label={group}>
                          {DOUBAO_VISION_LLM_MODELS.filter((m) => m.group === group).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      {form.model_name && !findDoubaoVisionModel(form.model_name) ? (
                        <option value={form.model_name}>当前：{form.model_name}</option>
                      ) : null}
                    </select>
                    <span className="mt-1 block text-xs text-gray-500">
                      服务商名称将显示为「{form.name || doubaoProviderDisplayName(DEFAULT_DOUBAO_VISION_MODEL.shortLabel)}」
                    </span>
                  </label>
                  <label className="block text-sm">
                    推理接入点 ID（可选）
                    <input
                      value={String(form.extra_config.endpoint_id ?? "")}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, endpoint_id: e.target.value.trim() },
                        })
                      }
                      placeholder="ep-xxxxxxxx（方舟控制台创建；填写后优先于上方模型 ID）"
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-mono"
                    />
                  </label>
                </>
              ) : null}
              {form.template_key === "doubao_ocr" ? (
                <>
                  <label className="block text-sm">
                    豆包 OCR 模型 *
                    <select
                      value={form.model_name || DEFAULT_DOUBAO_OCR_MODEL.id}
                      onChange={(e) => applyDoubaoOcrModel(e.target.value)}
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      required
                    >
                      {Array.from(new Set(DOUBAO_OCR_MODELS.map((m) => m.group))).map((group) => (
                        <optgroup key={group} label={group}>
                          {DOUBAO_OCR_MODELS.filter((m) => m.group === group).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      {form.model_name && !findDoubaoOcrModel(form.model_name) ? (
                        <option value={form.model_name}>当前：{form.model_name}</option>
                      ) : null}
                    </select>
                    <span className="mt-1 block text-xs text-gray-500">
                      服务商名称将显示为「{form.name || doubaoOcrDisplayName(DEFAULT_DOUBAO_OCR_MODEL.shortLabel)}」
                    </span>
                  </label>
                  <label className="block text-sm">
                    推理接入点 ID（可选）
                    <input
                      value={String(form.extra_config.endpoint_id ?? "")}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, endpoint_id: e.target.value.trim() },
                        })
                      }
                      placeholder="ep-xxxxxxxx（填写后优先于上方模型 ID）"
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-mono"
                    />
                  </label>
                </>
              ) : null}
              {form.template_key === "baidu_tts" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm sm:col-span-2">
                    音库类型
                    <select
                      value={getBaiduVoiceLibrary()}
                      onChange={(e) => setBaiduVoiceLibrary(parseVoiceLibrary(e.target.value))}
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    >
                      {(Object.keys(BAIDU_VOICE_LIBRARY_LABELS) as BaiduVoiceLibrary[]).map((key) => (
                        <option key={key} value={key}>
                          {BAIDU_VOICE_LIBRARY_LABELS[key]}
                        </option>
                      ))}
                    </select>
                    <span className="mt-1 block text-xs text-gray-500">
                      基础音库 vol 0–9；精品/臻品/大模型 vol 0–15。保存后下次合成即生效。
                    </span>
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    发音人（per）
                    <select
                      value={String(resolveBaiduPer(form.extra_config, form.model_name))}
                      onChange={(e) => setBaiduVoicePer(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    >
                      {voicesForLibrary(getBaiduVoiceLibrary()).map((v) => (
                        <option key={v.per} value={v.per}>
                          {voiceDisplayLabel(v)} — per={v.per}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    语速 spd (0-15)
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={Number(form.extra_config.spd ?? 5)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, spd: Number(e.target.value) },
                        })
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    音调 pit (0-15)
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={Number(form.extra_config.pit ?? 5)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, pit: Number(e.target.value) },
                        })
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    音量 vol (0-{voiceVolMax(getBaiduVoiceLibrary())})
                    <input
                      type="number"
                      min={0}
                      max={voiceVolMax(getBaiduVoiceLibrary())}
                      value={Number(form.extra_config.vol ?? 5)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, vol: Number(e.target.value) },
                        })
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    音频格式 aue
                    <select
                      value={String(form.extra_config.aue ?? 3)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extra_config: { ...form.extra_config, aue: Number(e.target.value) },
                        })
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                    >
                      <option value="3">MP3（默认）</option>
                      <option value="6">WAV</option>
                      <option value="4">PCM 16k</option>
                    </select>
                  </label>
                  <div className="sm:col-span-2 mt-2 space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
                    <p className="text-sm font-semibold text-gray-800">AI 助手话术与行为</p>
                    <p className="text-xs text-gray-500">{getAssistantScriptsForm().behaviorNote}</p>
                    <label className="block text-sm">
                      进入欢迎语
                      <textarea
                        rows={2}
                        value={getAssistantScriptsForm().welcomeMessage}
                        onChange={(e) => patchAssistantScripts({ welcomeMessage: e.target.value })}
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        欢迎延迟（毫秒）
                        <input
                          type="number"
                          min={0}
                          value={getAssistantScriptsForm().welcomeDelayMs}
                          onChange={(e) =>
                            patchAssistantScripts({ welcomeDelayMs: Number(e.target.value) || 1500 })
                          }
                          className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                        />
                      </label>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-white/80 p-3">
                      <p className="text-sm font-medium text-gray-800">播报频次（每日上限，0=不限制）</p>
                      <p className="mt-1 text-xs text-gray-500">
                        菜单/按钮介绍：同按钮本次登录只播一次；操作类（报错、完成入库、开单、加商品）不受会话限制。
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        {(
                          [
                            ["welcome", "欢迎语"],
                            ["menu", "菜单介绍"],
                            ["uiHint", "按钮/控件介绍"],
                            ["hover", "悬停助手招呼"],
                            ["actionError", "操作报错提醒"],
                            ["actionSuccess", "操作完成提醒"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="block text-sm">
                            {label}
                            <input
                              type="number"
                              min={0}
                              value={getAssistantScriptsForm().broadcastPolicy.dailyLimits[key]}
                              onChange={(e) =>
                                patchBroadcastPolicy({
                                  dailyLimits: {
                                    [key]: Math.max(0, Number(e.target.value) || 0),
                                  },
                                })
                              }
                              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                            />
                          </label>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-gray-400">
                        默认：欢迎 {DEFAULT_BROADCAST_LIMITS.welcome} 次/天，菜单 {DEFAULT_BROADCAST_LIMITS.menu}，控件{" "}
                        {DEFAULT_BROADCAST_LIMITS.uiHint}，悬停 {DEFAULT_BROADCAST_LIMITS.hover}；操作类默认不限。
                      </p>
                    </div>
                    <div className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3">
                      <p className="text-sm font-medium text-gray-800">操作完成提醒话术</p>
                      <label className="mt-2 block text-sm">
                        完成入库
                        <input
                          value={getAssistantScriptsForm().broadcastPolicy.actionMessages.inboundSuccess}
                          onChange={(e) =>
                            patchBroadcastPolicy({ actionMessages: { inboundSuccess: e.target.value } })
                          }
                          className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="mt-2 block text-sm">
                        开单成功（占位符 {"{orderNo}"}）
                        <input
                          value={getAssistantScriptsForm().broadcastPolicy.actionMessages.checkoutSuccess}
                          onChange={(e) =>
                            patchBroadcastPolicy({ actionMessages: { checkoutSuccess: e.target.value } })
                          }
                          className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="mt-2 block text-sm">
                        添加商品（占位符 {"{style}"} {"{color}"} {"{size}"}）
                        <input
                          value={getAssistantScriptsForm().broadcastPolicy.actionMessages.addProduct}
                          onChange={(e) =>
                            patchBroadcastPolicy({ actionMessages: { addProduct: e.target.value } })
                          }
                          className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                        />
                      </label>
                      <p className="mt-2 text-xs text-gray-400">
                        示例：{DEFAULT_ACTION_MESSAGES.checkoutSuccess}
                      </p>
                    </div>
                    <label className="block text-sm">
                      对话窗问候语
                      <textarea
                        rows={2}
                        value={getAssistantScriptsForm().chatGreeting}
                        onChange={(e) => patchAssistantScripts({ chatGreeting: e.target.value })}
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      业务提示模板（每行一条，占位符：{"{todaySales}"} {"{todayQty}"} {"{salesSum}"}{" "}
                      {"{memberTotal}"} {"{invQty}"} {"{lowStockCount}"} {"{topProduct}"} 等）
                      <textarea
                        rows={5}
                        value={getAssistantScriptsForm().businessTipTemplates.join("\n")}
                        onChange={(e) =>
                          patchAssistantScripts({
                            businessTipTemplates: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm">
                      悬停助手随机招呼（每行一条）
                      <textarea
                        rows={3}
                        value={getAssistantScriptsForm().hoverGreetings.join("\n")}
                        onChange={(e) =>
                          patchAssistantScripts({
                            hoverGreetings: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      快捷问题悬停说明（JSON，键为按钮文字）
                      <textarea
                        rows={4}
                        value={JSON.stringify(getAssistantScriptsForm().quickActionHints, null, 2)}
                        onChange={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value) as Record<string, string>;
                            patchAssistantScripts({ quickActionHints: parsed });
                          } catch {
                            /* 编辑中允许无效 JSON */
                          }
                        }}
                        className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm">
                      菜单简要说明（JSON，直接点击时播报；留空用内置）
                      <textarea
                        rows={3}
                        value={JSON.stringify(getAssistantScriptsForm().menuBriefs, null, 2)}
                        onChange={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value) as Record<string, string>;
                            patchAssistantScripts({ menuBriefs: parsed });
                          } catch {
                            /* ignore */
                          }
                        }}
                        className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm">
                      菜单详细用法（JSON，悬停后点击时播报；留空用内置）
                      <textarea
                        rows={3}
                        value={JSON.stringify(getAssistantScriptsForm().menuGuides, null, 2)}
                        onChange={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value) as Record<string, string>;
                            patchAssistantScripts({ menuGuides: parsed });
                          } catch {
                            /* ignore */
                          }
                        }}
                        className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm">
                      行为说明（仅展示，便于备忘）
                      <textarea
                        rows={2}
                        value={getAssistantScriptsForm().behaviorNote}
                        onChange={(e) => patchAssistantScripts({ behaviorNote: e.target.value })}
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-xs text-gray-600"
                      />
                    </label>
                  </div>
                </div>
              ) : null}
              {form.template_key === "xfyun_iat_realtime" || form.template_key === "xfyun_asr_batch" ? (
                <label className="block text-sm">
                  讯飞 APPID
                  <input
                    value={String(form.extra_config.app_id ?? "")}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        extra_config: { ...form.extra_config, app_id: e.target.value.trim() },
                      })
                    }
                    placeholder="控制台 APPID，如 35bfede6"
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-mono"
                    required
                  />
                  <span className="mt-1 block text-xs text-gray-500">
                    {form.template_key === "xfyun_iat_realtime"
                      ? "实时听写：H5 边说边出字，说完后仍经 LLM 解析执行"
                      : "录后识别：录完再显示文案，与百度 ASR 交互一致"}
                  </span>
                </label>
              ) : null}
              {form.provider_type === "llm" ? (
                <input type="number" step="0.01" value={form.temperature} onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })} placeholder="温度值" className="rounded-lg border px-3 py-2 text-sm" />
              ) : null}
              {form.provider_type !== "tts" && form.provider_type !== "asr" ? (
              <textarea value={form.ocr_prompt} onChange={(e) => setForm({ ...form, ocr_prompt: e.target.value })} rows={2} className="rounded-lg border px-3 py-2 text-sm" placeholder="OCR 提示词" />
              ) : null}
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
              ) : form.provider_type !== "asr" ? (
                <textarea value={form.struct_prompt} onChange={(e) => setForm({ ...form, struct_prompt: e.target.value })} rows={2} className="rounded-lg border px-3 py-2 text-sm" placeholder="结构化提示词" />
              ) : null}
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
