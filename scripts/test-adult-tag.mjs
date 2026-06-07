#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url)) + "/..";
for (const f of [".env.local"]) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function baiduOcr(pool, file) {
  const r = await pool.query(`SELECT * FROM ai_provider WHERE template_key='baidu_ocr' LIMIT 1`);
  const p = r.rows[0];
  const secret = String(p.extra_config?.secret_key || "");
  const tok = await (
    await fetch(
      `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(p.api_key)}&client_secret=${encodeURIComponent(secret)}`,
      { method: "POST" }
    )
  ).json();
  const b64 = fs.readFileSync(file).toString("base64");
  const res = await fetch(`${p.api_url}?access_token=${tok.access_token}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `image=${encodeURIComponent(b64)}`,
  });
  const j = await res.json();
  return (j.words_result ?? []).map((w) => w.words).join("\n");
}

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const img = process.argv[2] ?? "chengren001.jpg";
  const ocr = await baiduOcr(pool, path.join(ROOT, img));
  console.log("=== OCR ===\n", ocr);
  const { parseTagFieldsFromOcrText } = await import(
    pathToFileURL(path.join(ROOT, "lib/ocr-tag/parse-tag-from-ocr-text.ts")).href
  );
  console.log("\nrules:", parseTagFieldsFromOcrText(ocr));
  const { mergeOcrTagResult } = await import(pathToFileURL(path.join(ROOT, "lib/ocr-tag/merge-tag-json.ts")).href);
  const { buildInboundLinePatchFromOcrTag } = await import(
    pathToFileURL(path.join(ROOT, "lib/ocr-tag/apply-ocr-tag-to-line.ts")).href
  );
  const merged = mergeOcrTagResult(
    { sku: "", name: "", color: "105", size: "", price: "279", category: "", barcode: "YB23105Q502" },
    ocr
  );
  console.log("merged:", merged);
  const patch = buildInboundLinePatchFromOcrTag(merged, [{ id: "t1", name: "服饰" }], "t1");
  console.log("patch color/size/mode:", patch.color, patch.dictFields?.size, patch.sizeMode, patch.letterSizeQty);
  await pool.end();
}

main();
