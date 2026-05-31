import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { looksLikeSmsSignIdNotName } from "@/lib/sms/tencent-sign";
import { getSystemConfig, isSmsConfigComplete, toPublicConfig, upsertSystemConfig } from "@/lib/system-config";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;
  const pool = getPool();
  const cfg = await getSystemConfig(pool);
  return withAdminActivity(jsonOk({ config: toPublicConfig(cfg) }));
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: {
    sms_secret_id?: string;
    sms_secret_key?: string;
    sms_template_id?: string;
    sms_sign_name?: string;
    is_sms_enabled?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  if (body.is_sms_enabled === true) {
    const pool = getPool();
    const cur = await getSystemConfig(pool);
    const merged = {
      sms_secret_id: body.sms_secret_id?.trim() ?? cur.sms_secret_id,
      sms_secret_key:
        body.sms_secret_key !== undefined && body.sms_secret_key !== "******"
          ? body.sms_secret_key.trim()
          : cur.sms_secret_key,
      sms_template_id: body.sms_template_id?.trim() ?? cur.sms_template_id,
      sms_sign_name: body.sms_sign_name?.trim() ?? cur.sms_sign_name,
    };
    if (!isSmsConfigComplete(merged)) {
      return jsonErr("启用短信前请填写完整的 SecretId、SecretKey、模板 ID 和签名");
    }
    if (looksLikeSmsSignIdNotName(merged.sms_sign_name)) {
      return jsonErr("短信签名不能填签名 ID（纯数字），请填写控制台已审核的签名文字");
    }
  }

  const pool = getPool();
  const next = await upsertSystemConfig(pool, body);
  return withAdminActivity(jsonOk({ config: toPublicConfig(next), message: "短信配置已保存" }));
}
