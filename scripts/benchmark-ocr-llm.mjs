#!/usr/bin/env node
/**
 * 吊牌解析耗时基准（123456.jpg）
 * node scripts/benchmark-ocr-llm.mjs
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const IMAGE = path.join(ROOT, "123456.jpg");

const INBOUND_OCR_SYSTEM_PROMPT = `你是服装吊牌结构化提取专家，严格区分【可保留符号/空格】和【必须剔除脏字符】，严格遵守全部规则：
1. 符号&空格规则
✅ 保留：英文地址、Ltd.、正常空格、. / - % ()、数字、英文；尺码、执行标准、面料成分内符号原样保留
❌ 强制剔除：中英文分号;；、冒号：、逗号，、结尾多余标点、换行；**颜色字段结尾分号/冒号必须删除，内部空格可保留**
2. 类目规则：衣服/童装/外套/套装类吊牌 → 类目=服饰，非服饰类智能识别
3. 新增条码提取：识别吊牌条码/条形码数字，提取条码字段
4. 字段：固定提取货号(SKU)、品名、颜色、尺码、吊牌价、类目、条码；禁止提取检验/执行标准/电话等；输出标准JSON无多余字符

只允许以下 7 个英文键（字符串，勿用中文键名）：{"sku":"","name":"","color":"","size":"","price":"","category":"","barcode":""}
其中 sku=货号、name=品名、price=吊牌价纯数字、category=类目、barcode=条形码（可含字母数字，如 Code128）`;

const INBOUND_OCR_USER_PROMPT_TEMPLATE = `以下为吊牌OCR文本，请执行：
1. 颜色剔除结尾分号/冒号，内部空格保留
2. 英文、Ltd.、业务符号/-%.%原样保留
3. 服饰类目固定输出：服饰
4. 吊牌价保留原始数字
5. 提取条码字段，识别到则输出，无则为空
6. 禁止提取无关内容，输出标准JSON

{ocr}`;

function loadEnvLocal() {
  const p = path.join(ROOT, ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function ms(t0) {
  return Math.round(performance.now() - t0);
}

function fmt(n) {
  return n == null ? "-" : `${(n / 1000).toFixed(2)}s`;
}

function buildUserPrompt(ocrText, template) {
  const tpl = (template || INBOUND_OCR_USER_PROMPT_TEMPLATE).trim();
  return tpl.includes("{ocr}") ? tpl.replace(/\{ocr\}/g, ocrText) : `${tpl}\n\n${ocrText}`;
}

function resolveLlmPrompts(p) {
  const extra = p.extra_config ?? {};
  const userFromConfig = typeof extra.inbound_user_prompt === "string" ? extra.inbound_user_prompt.trim() : "";
  return {
    system: (p.struct_prompt || "").trim() || INBOUND_OCR_SYSTEM_PROMPT,
    userTpl: userFromConfig || INBOUND_OCR_USER_PROMPT_TEMPLATE,
  };
}

function resolveApiKey(p) {
  if (p.api_key?.trim()) return p.api_key.trim();
  const map = {
    qwen_llm: ["ALI_DASHSCOPE_API_KEY"],
    deepseek_llm: ["DEEPSEEK_API_KEY"],
    qianfan_llm: ["QIANFAN_API_KEY"],
    doubao_vision_llm: ["DOUBAO_API_KEY", "ARK_API_KEY"],
    doubao_ocr: ["DOUBAO_API_KEY", "ARK_API_KEY"],
  };
  for (const k of map[p.template_key] ?? []) {
    const v = process.env[k]?.trim();
    if (v) return v;
  }
  return "";
}

function hasCredentials(p) {
  if (p.template_key === "paddle_offline") return false;
  if (p.template_key === "baidu_ocr") {
    return Boolean(p.api_key?.trim() && String(p.extra_config?.secret_key ?? "").trim());
  }
  return Boolean(resolveApiKey(p));
}

async function fetchBaiduToken(apiKey, secretKey) {
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(apiKey)}&client_secret=${encodeURIComponent(secretKey)}`;
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(30_000) });
  const j = await res.json();
  if (!res.ok || !j.access_token) throw new Error(j.error_description ?? `百度 Token 失败 ${res.status}`);
  return j.access_token;
}

async function invokeBaiduOcr(p, imageBase64) {
  const secretKey = String(p.extra_config?.secret_key ?? "").trim();
  const token = await fetchBaiduToken(p.api_key, secretKey);
  const url = `${p.api_url}?access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `image=${encodeURIComponent(imageBase64)}`,
    signal: AbortSignal.timeout(180_000),
  });
  const j = await res.json();
  if (!res.ok || j.error_msg) throw new Error(j.error_msg ?? `百度 OCR ${res.status}`);
  const lines = (j.words_result ?? []).map((w) => w.words);
  return lines.join("\n");
}

async function invokeDoubaoOcr(p, imageBase64) {
  const apiKey = resolveApiKey(p);
  const model = String(p.extra_config?.endpoint_id ?? "").trim() || p.model_name;
  const prompt = (p.ocr_prompt || "").trim() || "精准识别进销存单据图片内所有文字、数字、规格、价格、数量相关内容，完整保留原始排版与数据，不遗漏任何单据信息";
  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [{
        role: "user",
        content: [
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageBase64}` } },
          { type: "text", text: prompt },
        ],
      }],
      temperature: 0,
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const raw = await res.text();
  if (!res.ok) {
    let hint = raw.slice(0, 200);
    try { hint = JSON.parse(raw)?.error?.message ?? hint; } catch { /* */ }
    throw new Error(`豆包 OCR ${res.status}: ${hint}`);
  }
  const data = JSON.parse(raw);
  const content = data.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((x) => x?.text ?? "").join("\n") : "";
  if (!text.trim()) throw new Error("豆包 OCR 无文字");
  return text.trim();
}

async function invokeOcr(p, imageBase64) {
  if (p.template_key === "baidu_ocr") return invokeBaiduOcr(p, imageBase64);
  if (p.template_key === "doubao_ocr") return invokeDoubaoOcr(p, imageBase64);
  throw new Error(`未实现 OCR: ${p.template_key}`);
}

async function invokeLlm(p, system, user) {
  const apiKey = resolveApiKey(p);
  const model =
    p.template_key === "doubao_vision_llm"
      ? String(p.extra_config?.endpoint_id ?? "").trim() || p.model_name
      : p.model_name;

  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      temperature: Number(p.temperature ?? 0.1),
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const raw = await res.text();
  if (!res.ok) {
    let hint = raw.slice(0, 200);
    try { hint = JSON.parse(raw)?.error?.message ?? hint; } catch { /* */ }
    throw new Error(`LLM ${res.status}: ${hint}`);
  }
  const content = JSON.parse(raw).choices?.[0]?.message?.content;
  if (!content) throw new Error("LLM 无返回");
  return content;
}

async function main() {
  loadEnvLocal();
  if (!fs.existsSync(IMAGE)) {
    console.error("缺少 123456.jpg");
    process.exit(1);
  }
  const imageBase64 = fs.readFileSync(IMAGE).toString("base64");
  const stat = fs.statSync(IMAGE);

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const r = await pool.query(
    `SELECT * FROM ai_provider WHERE is_enabled = true ORDER BY provider_type, sort_order`,
  );
  await pool.end();

  const providers = r.rows.map((row) => ({
    ...row,
    extra_config: row.extra_config ?? {},
  }));
  const ocrList = providers.filter((p) => p.provider_type === "ocr" && p.template_key !== "paddle_offline");
  const llmList = providers.filter((p) => p.provider_type === "llm");

  console.log(`\n测试图片: 123456.jpg (${(stat.size / 1024).toFixed(1)} KB)\n`);

  const ocrRows = [];
  const ocrCache = new Map();

  for (const p of ocrList) {
    if (!hasCredentials(p)) {
      ocrRows.push({ name: p.name, template: p.template_key, ms: null, status: "跳过", note: "未配置密钥" });
      continue;
    }
    const t0 = performance.now();
    try {
      const text = await invokeOcr(p, imageBase64);
      const elapsed = ms(t0);
      ocrCache.set(p.id, text);
      ocrRows.push({ name: p.name, template: p.template_key, ms: elapsed, status: "成功", note: `${text.length} 字` });
    } catch (e) {
      ocrRows.push({ name: p.name, template: p.template_key, ms: ms(t0), status: "失败", note: String(e.message).slice(0, 80) });
    }
  }

  const refText = [...ocrCache.values()].find((t) => t.trim().length > 20) ?? "";
  const llmRows = [];

  for (const p of llmList) {
    if (!hasCredentials(p)) {
      llmRows.push({ name: p.name, template: p.template_key, ms: null, status: "跳过", note: "未配置密钥" });
      continue;
    }
    if (!refText) {
      llmRows.push({ name: p.name, template: p.template_key, ms: null, status: "跳过", note: "无参考 OCR 文本" });
      continue;
    }
    const { system, userTpl } = resolveLlmPrompts(p);
    const user = buildUserPrompt(refText, userTpl);
    const t0 = performance.now();
    try {
      const raw = await invokeLlm(p, system, user);
      llmRows.push({ name: p.name, template: p.template_key, ms: ms(t0), status: "成功", note: `${raw.length} 字` });
    } catch (e) {
      llmRows.push({ name: p.name, template: p.template_key, ms: ms(t0), status: "失败", note: String(e.message).slice(0, 80) });
    }
  }

  const comboRows = [];
  for (const ocr of ocrList) {
    for (const llm of llmList) {
      if (!hasCredentials(ocr) || !hasCredentials(llm)) {
        comboRows.push({ ocr: ocr.name, llm: llm.name, ocrMs: null, llmMs: null, totalMs: null, status: "跳过", note: "密钥缺失" });
        continue;
      }
      const totalT0 = performance.now();
      let ocrMs = null;
      let llmMs = null;
      try {
        const ocrT0 = performance.now();
        const ocrText = await invokeOcr(ocr, imageBase64);
        ocrMs = ms(ocrT0);
        if (!ocrText.trim()) throw new Error("OCR 无文字");
        const { system, userTpl } = resolveLlmPrompts(llm);
        const user = buildUserPrompt(ocrText, userTpl);
        const llmT0 = performance.now();
        await invokeLlm(llm, system, user);
        llmMs = ms(llmT0);
        comboRows.push({ ocr: ocr.name, llm: llm.name, ocrMs, llmMs, totalMs: ms(totalT0), status: "成功" });
      } catch (e) {
        comboRows.push({
          ocr: ocr.name,
          llm: llm.name,
          ocrMs,
          llmMs,
          totalMs: ms(totalT0),
          status: "失败",
          note: String(e.message).slice(0, 80),
        });
      }
    }
  }

  console.log("## 1. 各 OCR 单独调用耗时（不含 Paddle 离线）\n");
  console.log("| OCR 引擎 | 模板 | 耗时 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | --- | --- |");
  for (const r of ocrRows) console.log(`| ${r.name} | ${r.template} | ${fmt(r.ms)} | ${r.status} | ${r.note ?? ""} |`);
  const ocrOk = ocrRows.filter((r) => r.status === "成功");
  if (ocrOk.length) {
    const avg = ocrOk.reduce((s, r) => s + r.ms, 0) / ocrOk.length;
    console.log(`\n**OCR 成功平均: ${(avg / 1000).toFixed(2)}s**（${ocrOk.length} 个）\n`);
  }

  console.log("## 2. 各 LLM 单独调用耗时（同一 OCR 文本做结构化）\n");
  console.log(`> 参考 OCR 文本: ${refText ? `${refText.length} 字` : "无"}\n`);
  console.log("| LLM 引擎 | 模板 | 耗时 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | --- | --- |");
  for (const r of llmRows) console.log(`| ${r.name} | ${r.template} | ${fmt(r.ms)} | ${r.status} | ${r.note ?? ""} |`);
  const llmOk = llmRows.filter((r) => r.status === "成功");
  if (llmOk.length) {
    const avg = llmOk.reduce((s, r) => s + r.ms, 0) / llmOk.length;
    console.log(`\n**LLM 成功平均: ${(avg / 1000).toFixed(2)}s**（${llmOk.length} 个）\n`);
  }

  console.log("## 3. OCR + LLM 组合（完整吊牌解析链路，端到端）\n");
  console.log("| OCR | LLM | OCR耗时 | LLM耗时 | 合计 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | ---: | ---: | --- | --- |");
  for (const r of comboRows) {
    console.log(`| ${r.ocr} | ${r.llm} | ${fmt(r.ocrMs)} | ${fmt(r.llmMs)} | ${fmt(r.totalMs)} | ${r.status} | ${r.note ?? ""} |`);
  }
  const comboOk = comboRows.filter((r) => r.status === "成功");
  if (comboOk.length) {
    const avg = comboOk.reduce((s, r) => s + r.totalMs, 0) / comboOk.length;
    console.log(`\n**组合成功平均（端到端）: ${(avg / 1000).toFixed(2)}s**（${comboOk.length} 组）\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
