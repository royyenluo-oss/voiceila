import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { getLegalConfig, upsertLegalConfig } from "@/lib/legal-config";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  const pool = getPool();
  const cfg = await getLegalConfig(pool);
  return withAdminActivity(
    jsonOk({
      termsContent: cfg.termsContent,
      privacyContent: cfg.privacyContent,
      updatedAt: cfg.updatedAt,
    })
  );
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: { termsContent?: string; privacyContent?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const pool = getPool();
  const next = await upsertLegalConfig(pool, {
    termsContent: body.termsContent !== undefined ? String(body.termsContent) : undefined,
    privacyContent: body.privacyContent !== undefined ? String(body.privacyContent) : undefined,
  });

  return withAdminActivity(
    jsonOk({
      termsContent: next.termsContent,
      privacyContent: next.privacyContent,
      updatedAt: next.updatedAt,
      message: "协议内容已保存，登录页链接将立即展示最新文案",
    })
  );
}
