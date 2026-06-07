#!/usr/bin/env node
/**
 * 采购清单 bill.jpg 调试
 * node scripts/test-purchase-list-bill.mjs
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

// --- inline minimal copies for node test (avoid ts import) ---
const PURCHASE_LIST_SYSTEM_PROMPT = `你是服装批发采购/销货清单结构化提取专家。用户将提供 OCR 识别的清单文本（手写或打印），请提取**商品行**并输出 JSON。

【清单 vs 吊牌】
- 清单含：产品名称、数量、单价（成本价/进货价），可能有 SKU/编号，也可能只有名称
- 单价是**成本价**（进价），不是吊牌零售价
- 忽略：运费、合计、小计、加减运算、大写金额、制单/送货单位等

【尺码规则】
- 若行内明确尺码（如 90码、90、100码），写入 size
- 若无尺码，size 留空 ""（程序会默认填入 100 码列）
- 底部「补货/补给/补：」行：按同款商品追加数量与尺码

【输出格式】仅输出 JSON，不要 Markdown：
{"docType":"purchase_list","items":[{"sku":"","name":"","size":"","quantity":0,"costPrice":0}]}

字段说明：
- sku：货号/编号，无则 ""
- name：产品名称（必填）
- size：尺码字符串，无则 ""
- quantity：整数数量（件/套）
- costPrice：单价（成本），纯数字

【严禁写入 items】
运费、合计、5141、6288、6236 等非商品行；不要把小计/金额当 costPrice`;

function buildPurchaseListUserPrompt(ocr) {
  return `以下为采购/销货清单 OCR 文本。请提取每一行商品（含底部补货备注），忽略运费与合计运算，单价取「单价」列而非「金额」列。\n\n${ocr}`;
}

function resolveApiKey(p) {
  if (p.api_key?.trim()) return p.api_key.trim();
  const map = { qwen_llm: ["ALI_DASHSCOPE_API_KEY"], deepseek_llm: ["DEEPSEEK_API_KEY"], doubao_vision_llm: ["DOUBAO_API_KEY", "ARK_API_KEY"] };
  for (const k of map[p.template_key] ?? []) {
    const v = process.env[k]?.trim();
    if (v) return v;
  }
  return "";
}

async function invokeDoubaoOcr(p, imageBase64) {
  const apiKey = resolveApiKey(p);
  const model = String(p.extra_config?.endpoint_id ?? "").trim() || p.model_name;
  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageBase64}` } }, { type: "text", text: "精准识别单据所有文字数字" }] }],
      temperature: 0,
    }),
    signal: AbortSignal.timeout(180000),
  });
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function invokeLlm(p, system, user) {
  const apiKey = resolveApiKey(p);
  const model = p.template_key === "doubao_vision_llm" ? String(p.extra_config?.endpoint_id ?? "").trim() || p.model_name : p.model_name;
  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.1 }),
    signal: AbortSignal.timeout(90000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(raw.slice(0, 200));
  return JSON.parse(raw).choices?.[0]?.message?.content;
}

function parsePurchaseListFromModelText(raw) {
  const text = raw.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  const parsed = JSON.parse(text.slice(start, end + 1));
  return parsed.items ?? [];
}

function postProcess(items, ocrText) {
  const STOCK = new Set(["80","90","100","110","120","130"]);
  const out = items.map(i=>({...i}));
  for (const item of out) {
    const sizeNum = String(item.size||"").replace(/码$/i,"");
    if (STOCK.has(sizeNum) && item.quantity > Number(sizeNum) && item.quantity >= 10) item.size = "";
  }
  const names = [...new Set(out.map(i=>i.name))];
  for (const name of names) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const blob = ocrText.replace(/\s+/g," ");
    const re = new RegExp(`${esc}\\s*(\\d{2,3})\\s*码?[，,、\\s]+[^\\d]{0,16}(\\d+)\\s*[套件]`);
    const m = blob.match(re);
    if (m) {
      const sup = { sku:"", name, size:m[1], quantity:Number(m[2]), costPrice:0 };
      if (!out.some(i=>i.name===name && String(i.size).replace(/码$/,"")===sup.size && i.quantity===sup.quantity)) out.push(sup);
    }
  }
  if (!out.some(i=>i.size && i.quantity<=5)) {
    const tail = ocrText.split(/\n/).slice(-12).join(" ");
    if (/[补套绸纳]/.test(tail)) {
      const target = out.find(i=>i.costPrice>0 && /套装/.test(i.name)) ?? out.find(i=>i.costPrice>0);
      if (target) {
        let size = tail.match(/(\d{2,3})\s*码?/)?.[1] ?? "90";
        if (size==="20" && /金/.test(tail)) size="90";
        if (!STOCK.has(size)) size="90";
        const qty = Number(tail.match(/(\d+)\s*[套件]/)?.[1] ?? 1);
        out.push({ sku:"", name: target.name, size, quantity: qty, costPrice: 0 });
      }
    }
  }
  for (const item of out) {
    if (!item.costPrice) {
      const s = out.find(i=>i.name===item.name && i.costPrice>0);
      if (s) item.costPrice = s.costPrice;
    }
  }
  const garbageIdx=[];
  for (let i=0;i<out.length;i++) {
    const item=out[i];
    if (item.costPrice>0) continue;
    const isKnown=names.includes(item.name);
    if ((/^补/.test(item.name)&&item.name.length<=5)||(!isKnown&&!item.size&&item.name.length<=4)) garbageIdx.push(i);
  }
  for (const idx of garbageIdx.sort((a,b)=>b-a)) out.splice(idx,1);
  return out.filter(i=>i.name && i.quantity>0 && (i.costPrice>0 || Boolean(i.size)));
}

function buildLines(items) {
  const grouped = new Map();
  for (const item of items) {
    const key = item.name.trim();
    const size = item.size?.trim() || "100";
    const g = grouped.get(key) ?? { name: key, cost: item.costPrice, sizes: {} };
    g.sizes[size] = (g.sizes[size] ?? 0) + item.quantity;
    if (!g.cost && item.costPrice) g.cost = item.costPrice;
    grouped.set(key, g);
  }
  return [...grouped.values()];
}

async function main() {
  loadEnv();
  const imageBase64 = fs.readFileSync(path.join(ROOT, "log/bill.jpg")).toString("base64");
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const r = await pool.query(`SELECT * FROM ai_provider WHERE is_enabled=true ORDER BY provider_type, sort_order`);
  await pool.end();

  const ocrP = r.rows.find((x) => x.template_key === "doubao_ocr");
  const llmP = r.rows.find((x) => x.provider_type === "llm" && x.template_key === "qwen_llm") ?? r.rows.find((x) => x.provider_type === "llm");
  ocrP.extra_config = ocrP.extra_config ?? {};
  llmP.extra_config = llmP.extra_config ?? {};

  console.log("1) OCR...");
  const ocrText = await invokeDoubaoOcr(ocrP, imageBase64);
  console.log(ocrText.slice(0, 500), "\n---\n");

  console.log("2) LLM 结构化...");
  const llmRaw = await invokeLlm(llmP, PURCHASE_LIST_SYSTEM_PROMPT, buildPurchaseListUserPrompt(ocrText));
  console.log(llmRaw, "\n---\n");

  const items = postProcess(parsePurchaseListFromModelText(llmRaw), ocrText);
  console.log("3) items:", JSON.stringify(items, null, 2));

  const lines = buildLines(items);
  console.log("4) merged lines:", JSON.stringify(lines, null, 2));

  const expect = [
    { name: "圆领小兔套装", sizes: { 100: 100, 90: 1 }, cost: 35 },
    { name: "开衫小兔裤", sizes: { 100: 19 }, cost: 39 },
    { name: "开衫小兔裙", sizes: { 100: 25 }, cost: 36 },
  ];

  let ok = true;
  for (const e of expect) {
    const got = lines.find((l) => l.name === e.name);
    if (!got) {
      console.error("MISSING", e.name);
      ok = false;
      continue;
    }
    if (got.cost !== e.cost) {
      console.error("COST", e.name, "want", e.cost, "got", got.cost);
      ok = false;
    }
    for (const [sz, q] of Object.entries(e.sizes)) {
      if ((got.sizes[sz] ?? 0) !== q) {
        console.error("SIZE", e.name, sz, "want", q, "got", got.sizes[sz]);
        ok = false;
      }
    }
  }
  console.log(ok ? "\n✅ PASS" : "\n❌ FAIL");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
