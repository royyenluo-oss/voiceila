#!/usr/bin/env npx tsx
/**
 * 吊牌解析耗时基准：123456.jpg
 * node --import tsx scripts/benchmark-ocr-llm.ts
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { listProviders } from "../lib/ai/resolve-config";
import { invokeOcr, invokeLlm } from "../lib/ai/unified-client";
import type { AiProviderRow } from "../lib/ai/types";
import { buildInboundUserPrompt, resolveInboundLlmPrompts } from "../lib/inbound-ocr-prompt";

const IMAGE = path.join(process.cwd(), "123456.jpg");
const OCR_TIMEOUT = 180_000;
const LLM_TIMEOUT = 90_000;

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function ms(start: number) {
  return Math.round(performance.now() - start);
}

function hasCredentials(p: AiProviderRow): boolean {
  if (p.template_key === "paddle_offline" || p.auth_type === "none") return true;
  if (p.api_key.trim()) return true;
  const envMap: Record<string, string[]> = {
    qwen_llm: ["ALI_DASHSCOPE_API_KEY"],
    deepseek_llm: ["DEEPSEEK_API_KEY"],
    qianfan_llm: ["QIANFAN_API_KEY"],
    doubao_vision_llm: ["DOUBAO_API_KEY", "ARK_API_KEY"],
    doubao_llm: ["DOUBAO_API_KEY", "ARK_API_KEY"],
    doubao_ocr: ["DOUBAO_API_KEY", "ARK_API_KEY"],
  };
  const keys = envMap[p.template_key];
  if (keys?.some((k) => process.env[k]?.trim())) return true;
  if (p.template_key === "baidu_ocr" || p.template_key === "tencent_ocr" || p.template_key === "wenxin_llm") {
    const sk = String(p.extra_config?.secret_key ?? "").trim();
    return Boolean(p.api_key.trim() && sk);
  }
  return false;
}

async function loadFile(): Promise<File> {
  const buf = fs.readFileSync(IMAGE);
  return new File([buf], "123456.jpg", { type: "image/jpeg" });
}

type Row = { name: string; template: string; ms: number | null; status: string; note?: string };

async function main() {
  loadEnvLocal();
  if (!fs.existsSync(IMAGE)) {
    console.error("缺少测试图片 123456.jpg");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("缺少 DATABASE_URL");
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const file = await loadFile();
  const all = await listProviders(pool, undefined, true);
  const ocrProviders = all.filter((p) => p.provider_type === "ocr" && p.template_key !== "paddle_offline");
  const llmProviders = all.filter((p) => p.provider_type === "llm");

  console.log(`\n测试图片: ${IMAGE} (${(fs.statSync(IMAGE).size / 1024).toFixed(1)} KB)\n`);

  const ocrRows: Row[] = [];
  const ocrTexts = new Map<string, string>();

  for (const p of ocrProviders) {
    if (!hasCredentials(p)) {
      ocrRows.push({ name: p.name, template: p.template_key, ms: null, status: "跳过", note: "未配置密钥" });
      continue;
    }
    const t0 = performance.now();
    try {
      const r = await invokeOcr(p, file, OCR_TIMEOUT);
      const elapsed = ms(t0);
      ocrTexts.set(p.id, r.text);
      ocrRows.push({
        name: p.name,
        template: p.template_key,
        ms: elapsed,
        status: "成功",
        note: `${r.text.length} 字`,
      });
    } catch (e) {
      ocrRows.push({
        name: p.name,
        template: p.template_key,
        ms: ms(t0),
        status: "失败",
        note: e instanceof Error ? e.message.slice(0, 80) : String(e),
      });
    }
  }

  const refOcrText =
    [...ocrTexts.values()].find((t) => t.trim().length > 20) ??
    "货号 TEST001 品名 测试款 颜色 黑色 尺码 M 吊牌价 199 条码 6901234567890";

  const llmRows: Row[] = [];
  for (const p of llmProviders) {
    if (!hasCredentials(p)) {
      llmRows.push({ name: p.name, template: p.template_key, ms: null, status: "跳过", note: "未配置密钥" });
      continue;
    }
    const { systemPrompt, userPromptTemplate } = resolveInboundLlmPrompts(p);
    const user = buildInboundUserPrompt(refOcrText, userPromptTemplate);
    const t0 = performance.now();
    try {
      const raw = await invokeLlm(p, { system: systemPrompt, user, timeoutMs: LLM_TIMEOUT });
      llmRows.push({
        name: p.name,
        template: p.template_key,
        ms: ms(t0),
        status: "成功",
        note: `${raw.length} 字`,
      });
    } catch (e) {
      llmRows.push({
        name: p.name,
        template: p.template_key,
        ms: ms(t0),
        status: "失败",
        note: e instanceof Error ? e.message.slice(0, 80) : String(e),
      });
    }
  }

  const comboRows: Array<{
    ocr: string;
    llm: string;
    ocrMs: number | null;
    llmMs: number | null;
    totalMs: number | null;
    status: string;
    note?: string;
  }> = [];

  for (const ocr of ocrProviders) {
    for (const llm of llmProviders) {
      if (!hasCredentials(ocr) || !hasCredentials(llm)) {
        comboRows.push({
          ocr: ocr.name,
          llm: llm.name,
          ocrMs: null,
          llmMs: null,
          totalMs: null,
          status: "跳过",
          note: "密钥缺失",
        });
        continue;
      }

      let ocrMs: number | null = null;
      let llmMs: number | null = null;
      let ocrText = ocrTexts.get(ocr.id);
      const totalT0 = performance.now();

      try {
        if (!ocrText) {
          const t0 = performance.now();
          const r = await invokeOcr(ocr, file, OCR_TIMEOUT);
          ocrMs = ms(t0);
          ocrText = r.text;
          ocrTexts.set(ocr.id, ocrText);
        } else {
          ocrMs = 0;
        }

        if (!ocrText?.trim()) throw new Error("OCR 无文字");

        const { systemPrompt, userPromptTemplate } = resolveInboundLlmPrompts(llm);
        const user = buildInboundUserPrompt(ocrText, userPromptTemplate);
        const t1 = performance.now();
        await invokeLlm(llm, { system: systemPrompt, user, timeoutMs: LLM_TIMEOUT });
        llmMs = ms(t1);

        comboRows.push({
          ocr: ocr.name,
          llm: llm.name,
          ocrMs,
          llmMs,
          totalMs: ms(totalT0),
          status: "成功",
        });
      } catch (e) {
        comboRows.push({
          ocr: ocr.name,
          llm: llm.name,
          ocrMs,
          llmMs,
          totalMs: ms(totalT0),
          status: "失败",
          note: e instanceof Error ? e.message.slice(0, 80) : String(e),
        });
      }
    }
  }

  await pool.end();

  const fmt = (n: number | null) => (n == null ? "-" : `${(n / 1000).toFixed(2)}s`);

  console.log("## 1. 各 OCR 单独调用耗时（不含 Paddle 离线）\n");
  console.log("| OCR 引擎 | 模板 | 耗时 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | --- | --- |");
  for (const r of ocrRows) {
    console.log(`| ${r.name} | ${r.template} | ${fmt(r.ms)} | ${r.status} | ${r.note ?? ""} |`);
  }

  const ocrOk = ocrRows.filter((r) => r.status === "成功" && r.ms != null);
  if (ocrOk.length) {
    const avg = ocrOk.reduce((s, r) => s + (r.ms ?? 0), 0) / ocrOk.length;
    console.log(`\nOCR 成功平均: **${(avg / 1000).toFixed(2)}s** (${ocrOk.length} 个)\n`);
  }

  console.log("## 2. 各 LLM 单独调用耗时（固定同一 OCR 文本做结构化）\n");
  console.log(`> 参考 OCR 文本长度: ${refOcrText.length} 字\n`);
  console.log("| LLM 引擎 | 模板 | 耗时 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | --- | --- |");
  for (const r of llmRows) {
    console.log(`| ${r.name} | ${r.template} | ${fmt(r.ms)} | ${r.status} | ${r.note ?? ""} |`);
  }

  const llmOk = llmRows.filter((r) => r.status === "成功" && r.ms != null);
  if (llmOk.length) {
    const avg = llmOk.reduce((s, r) => s + (r.ms ?? 0), 0) / llmOk.length;
    console.log(`\nLLM 成功平均: **${(avg / 1000).toFixed(2)}s** (${llmOk.length} 个)\n`);
  }

  console.log("## 3. OCR + LLM 组合调用耗时（完整吊牌解析链路）\n");
  console.log("| OCR | LLM | OCR耗时 | LLM耗时 | 合计 | 状态 | 备注 |");
  console.log("| --- | --- | ---: | ---: | ---: | --- | --- |");
  for (const r of comboRows) {
    const ocrNote = r.ocrMs === 0 ? "复用缓存" : fmt(r.ocrMs);
    console.log(
      `| ${r.ocr} | ${r.llm} | ${ocrNote} | ${fmt(r.llmMs)} | ${fmt(r.totalMs)} | ${r.status} | ${r.note ?? ""} |`,
    );
  }

  const comboOk = comboRows.filter((r) => r.status === "成功" && r.totalMs != null);
  if (comboOk.length) {
    const avg = comboOk.reduce((s, r) => s + (r.totalMs ?? 0), 0) / comboOk.length;
    console.log(`\n组合成功平均（端到端）: **${(avg / 1000).toFixed(2)}s** (${comboOk.length} 组)\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
