#!/usr/bin/env node
/**
 * 吊牌 123456.jpg + 清单 bill.jpg 端到端回归
 * npx tsx scripts/test-inbound-ocr-routing.mjs
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath, pathToFileURL } from "node:url";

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

async function baiduOcr(pool, imageBase64) {
  const r = await pool.query(`SELECT * FROM ai_provider WHERE template_key='baidu_ocr' LIMIT 1`);
  const p = r.rows[0];
  p.extra_config = p.extra_config || {};
  const secret = String(p.extra_config.secret_key || "").trim();
  const tok = await (
    await fetch(
      `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(p.api_key)}&client_secret=${encodeURIComponent(secret)}`,
      { method: "POST" }
    )
  ).json();
  const res = await fetch(`${p.api_url}?access_token=${tok.access_token}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `image=${encodeURIComponent(imageBase64)}`,
  });
  const j = await res.json();
  return (j.words_result ?? []).map((w) => w.words).join("\n");
}

async function llmTag(pool, ocrText) {
  const r = await pool.query(`SELECT * FROM ai_provider WHERE provider_type='llm' AND template_key='qwen_llm' LIMIT 1`);
  const p = r.rows[0];
  const key = process.env.ALI_DASHSCOPE_API_KEY;
  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: p.model_name,
      messages: [
        { role: "system", content: `只允许输出 {"sku":"","name":"","color":"","size":"","price":"","category":"","barcode":""}` },
        { role: "user", content: `吊牌OCR:\n${ocrText}` },
      ],
      temperature: 0.1,
    }),
  });
  const j = await res.json();
  return j.choices?.[0]?.message?.content ?? "";
}

async function llmList(pool, ocrText) {
  const r = await pool.query(`SELECT * FROM ai_provider WHERE provider_type='llm' AND template_key='qwen_llm' LIMIT 1`);
  const p = r.rows[0];
  const key = process.env.ALI_DASHSCOPE_API_KEY;
  const { PURCHASE_LIST_SYSTEM_PROMPT, buildPurchaseListUserPrompt } = await import(
    pathToFileURL(path.join(ROOT, "lib/inbound-purchase-list/prompt.ts")).href
  );
  const res = await fetch(p.api_url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: p.model_name,
      messages: [
        { role: "system", content: PURCHASE_LIST_SYSTEM_PROMPT },
        { role: "user", content: buildPurchaseListUserPrompt(ocrText) },
      ],
      temperature: 0.1,
    }),
  });
  const j = await res.json();
  return j.choices?.[0]?.message?.content ?? "";
}

async function main() {
  loadEnv();
  const lib = await import(pathToFileURL(path.join(ROOT, "lib/inbound-purchase-list/index.ts")).href);
  const { buildInboundLinesFromPurchaseItems } = await import(
    pathToFileURL(path.join(ROOT, "lib/inbound-purchase-list/to-lines.ts")).href
  );
  const { applyAiCodeFillToLines } = await import(pathToFileURL(path.join(ROOT, "lib/inbound-ai-code-fill.ts")).href);
  const { enrichAllLinesInOrder, enrichIncomingLines } = await import(
    pathToFileURL(path.join(ROOT, "lib/inbound-recognition-enrich.ts")).href
  );
  const { codeDonorsFromDraftLines, inboundNameLookupKey, canonicalInboundProductName } = await import(
    pathToFileURL(path.join(ROOT, "lib/inbound-code-donors.ts")).href
  );

  console.log("canonical name test:", inboundNameLookupKey("圆领小兔套装 圆领小兔套装") === inboundNameLookupKey("圆领小兔套装") ? "OK" : "FAIL");
  const { mergeDraftLines } = await import(pathToFileURL(path.join(ROOT, "lib/inbound-merge.ts")).href);

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  let ok = true;

  console.log("=== 123456.jpg 吊牌 ===");
  const tagOcr = await baiduOcr(pool, fs.readFileSync(path.join(ROOT, "123456.jpg")).toString("base64"));
  const tagIsList = lib.shouldUsePurchaseListPipeline(tagOcr);
  console.log("isPurchaseList:", tagIsList, tagIsList ? "FAIL" : "OK");
  if (tagIsList) ok = false;
  else {
    const raw = await llmTag(pool, tagOcr);
    console.log("tag LLM:", raw.slice(0, 200));
    if (!/彩条数码印五分裤|ZY91219|彩虹条/.test(raw)) {
      console.log("FAIL: tag fields missing");
      ok = false;
    } else {
      console.log("OK: single tag fields");
    }
  }

  console.log("\n=== bill.jpg 清单 ===");
  const billOcr = await baiduOcr(pool, fs.readFileSync(path.join(ROOT, "log/bill.jpg")).toString("base64"));
  const billIsList = lib.shouldUsePurchaseListPipeline(billOcr);
  console.log("isPurchaseList:", billIsList, billIsList ? "OK" : "FAIL");
  if (!billIsList) ok = false;

  const billRaw = await llmList(pool, billOcr);
  const billItems = lib.resolvePurchaseListItems(billOcr, billRaw);
  console.log("parsed items:", billItems.length, billItems.map((i) => i.name).join(" | "));
  if (billItems.length < 3) {
    console.log("FAIL: expected >= 3 items");
    ok = false;
  }

  const built = buildInboundLinesFromPurchaseItems(billItems, [{ id: "t1", name: "服饰" }], "t1");
  console.log("built lines:", built.length, built.map((l) => l.productName).join(" | "));

  const { lines: codeFilled } = applyAiCodeFillToLines(enrichAllLinesInOrder(built).lines);
  console.log("after pipeline:", codeFilled.length, codeFilled.map((l) => l.productName).join(" | "));
  if (codeFilled.length !== built.length) {
    console.log("FAIL: pipeline dropped lines", built.length, "->", codeFilled.length);
    ok = false;
  }

  const merged = mergeDraftLines(codeFilled);
  console.log("after mergeDraftLines:", merged.length, merged.map((l) => `${l.productName}(qty:${Object.values(l.sizeQty).reduce((a, b) => a + b, 0)})`).join(" | "));
  if (merged.length < 3) {
    console.log("FAIL: merge collapsed to", merged.length);
    ok = false;
  }

  console.log("\n=== bill 第二次上传（应复用编号）===");
  const built2 = buildInboundLinesFromPurchaseItems(billItems, [{ id: "t1", name: "服饰" }], "t1");
  const donors = codeDonorsFromDraftLines(codeFilled);
  const enriched2 = enrichAllLinesInOrder(built2, donors);
  const { lines: codeFilled2 } = applyAiCodeFillToLines(enriched2.lines);
  const skus1 = codeFilled.map((l) => l.productCode).sort().join(",");
  const skus2 = codeFilled2.map((l) => l.productCode).sort().join(",");
  const bcs1 = codeFilled.map((l) => l.barcode).sort().join(",");
  const bcs2 = codeFilled2.map((l) => l.barcode).sort().join(",");
  console.log("first skus:", skus1);
  console.log("second skus:", skus2);
  console.log("first barcodes:", bcs1);
  console.log("second barcodes:", bcs2);
  if (skus1 !== skus2 || bcs1 !== bcs2) {
    console.log("FAIL: second upload generated different codes");
    ok = false;
  } else {
    console.log("OK: codes reused on second upload");
  }

  console.log("\n=== DB 重复 style 匹配 ===");
  const dupStyle = "圆领小兔套装 圆领小兔套装";
  const fakeDonors = new Map([
    [inboundNameLookupKey(dupStyle), { productCode: "AI009", barcode: "AI04724979", costPrice: 35 }],
  ]);
  const builtOne = buildInboundLinesFromPurchaseItems(billItems.slice(0, 1), [{ id: "t1", name: "服饰" }], "t1");
  const fromDb = enrichAllLinesInOrder(builtOne, fakeDonors);
  const reused = fromDb.lines[0]?.productCode === "AI009";
  console.log("lookup from dup DB style:", reused, fromDb.lines[0]?.productCode);
  if (!reused) ok = false;
  const built3 = buildInboundLinesFromPurchaseItems(billItems.slice(0, 1), [{ id: "t1", name: "服饰" }], "t1");
  const { lines: addOne } = enrichIncomingLines(codeFilled, built3, donors);
  const skuReuse = addOne[0]?.productCode === codeFilled.find((l) => l.productName.includes("圆领"))?.productCode;
  console.log("append same product sku reused:", skuReuse, addOne[0]?.productCode);
  if (!skuReuse) ok = false;

  await pool.end();
  console.log(ok ? "\n✅ ALL PASS" : "\n❌ FAIL");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
