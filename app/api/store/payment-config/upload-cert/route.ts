import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { readCertSerialNo } from "@/lib/wechat-pay/cert";
import { saveStoreCertFile, type StoreCertKind } from "@/lib/wechat-pay/store-cert-storage";
import { getStorePaymentConfig, toPublicStorePaymentConfig, upsertStorePaymentConfig } from "@/lib/store-payment-config";

function parseKind(raw: string): StoreCertKind | null {
  const k = raw.trim().toLowerCase();
  if (k === "key" || k === "private_key" || k === "apiclient_key") return "key";
  if (k === "cert" || k === "certificate" || k === "apiclient_cert") return "cert";
  return null;
}

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonErr("无效表单");
  }

  const storeId = String(form.get("storeId") ?? "").trim();
  const kind = parseKind(String(form.get("kind") ?? ""));
  const file = form.get("file");

  if (!storeId || !kind) return jsonErr("缺少 storeId 或 kind（key / cert）");
  if (!file || !(file instanceof Blob)) return jsonErr("请选择 .pem 文件");

  if (file.size > 64 * 1024) return jsonErr("证书文件过大");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "无权访问", 403);
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const saved = saveStoreCertFile(storeId, kind, bytes);

    const patch: Parameters<typeof upsertStorePaymentConfig>[2] =
      kind === "key" ? { wechat_key_path: saved.relPath } : { wechat_cert_path: saved.relPath };

    if (kind === "cert") {
      try {
        patch.wechat_cert_serial_no = readCertSerialNo(saved.relPath);
      } catch {
        /* optional auto serial */
      }
    }

    const next = await upsertStorePaymentConfig(pool, storeId, patch);
    return jsonOk({
      config: toPublicStorePaymentConfig(next, storeId),
      message: kind === "key" ? "商户私钥已上传" : "商户证书已上传",
      path: saved.relPath,
    });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "上传失败", 400);
  }
}
