/**
 * One-off Tencent SMS test. Usage:
 *   node scripts/test-sms-once.mjs 18516676508
 */
import pg from "pg";
import tencentcloud from "tencentcloud-sdk-nodejs";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

function loadEnvLocal() {
  const p = resolve(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

function normalizeSign(raw) {
  let s = raw.trim();
  s = s.replace(/^【\s*/, "").replace(/\s*】$/, "");
  s = s.replace(/^\[\s*/, "").replace(/\s*\]$/, "");
  return s.trim();
}

loadEnvLocal();

const phone = (process.argv[2] ?? "").replace(/\D/g, "");
if (!/^1\d{10}$/.test(phone)) {
  console.error("Usage: node scripts/test-sms-once.mjs <11-digit-phone>");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const r = await pool.query(
  `SELECT sms_secret_id, sms_secret_key, sms_template_id, sms_sign_name, is_sms_enabled FROM system_config WHERE id=1`
);
const cfg = r.rows[0] ?? {};
const signName = normalizeSign(cfg.sms_sign_name ?? "");
const templateId = String(cfg.sms_template_id ?? "").trim();
const sdkAppId = process.env.TENCENT_SMS_SDK_APP_ID?.trim() ?? "";
const code = String(Math.floor(100000 + Math.random() * 900000));

console.log({ signName, templateId, sdkAppId, enabled: cfg.is_sms_enabled });

const SmsClient = tencentcloud.sms.v20210111.Client;
const client = new SmsClient({
  credential: {
    secretId: cfg.sms_secret_id?.trim(),
    secretKey: cfg.sms_secret_key?.trim(),
  },
  region: process.env.TENCENT_SMS_REGION?.trim() || "ap-guangzhou",
});

async function listSigns() {
  try {
    const resp = await client.DescribeSmsSignList({ International: 0, Limit: 100, Offset: 0 });
    const set = resp.DescribeSignListStatusSet ?? [];
    console.log(
      "approved signs:",
      set
        .filter((x) => x.StatusCode === 0)
        .map((x) => ({ SignName: x.SignName, SignId: x.SignId, ReviewStatus: x.ReviewStatus }))
    );
    return set.filter((x) => x.StatusCode === 0).map((x) => x.SignName);
  } catch (e) {
    console.log("DescribeSmsSignList error:", e.message);
    return [];
  }
}

const approved = await listSigns();

async function sendWith(sign) {
  const resp = await client.SendSms({
    PhoneNumberSet: [`+86${phone}`],
    SmsSdkAppId: sdkAppId,
    SignName: sign,
    TemplateId: templateId,
    TemplateParamSet: [code],
  });
  const status = resp.SendStatusSet?.[0];
  return { sign, status, code };
}

let result;
try {
  result = await sendWith(signName);
} catch (e) {
  console.log("send error:", e.message);
  await pool.end();
  process.exit(1);
}

console.log("first try:", result);

if (result.status?.Code !== "Ok" && approved.length) {
  for (const alt of approved) {
    if (alt === signName) continue;
    const r2 = await sendWith(alt);
    console.log("retry:", r2);
    if (r2.status?.Code === "Ok") {
      console.log("SUCCESS with sign:", alt, "code:", code);
      await pool.end();
      process.exit(0);
    }
  }
}

if (result.status?.Code === "Ok") {
  console.log("SUCCESS code:", code);
} else {
  console.log("FAILED");
}

await pool.end();
