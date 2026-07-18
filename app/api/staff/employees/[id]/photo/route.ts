import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getStaffById, getStaffByPhone, updateStaffProfile } from "@/lib/platform/staff-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { saveStaffPhotoFile, resolveStaffPhotoUrl } from "@/lib/staff/photo-storage";
import { assertImageUpload, UploadPolicyError } from "@/lib/uploads/policy";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  const pool = getPool();
  const row = await getStaffById(pool, id);
  if (!row) return jsonErr("员工不存在", 404);

  if (!auth.isSuper) {
    const me = await getStaffByPhone(pool, auth.phone);
    if (!me || me.id !== row.id) return jsonErr("无权修改该员工照片", 403);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonErr("无效表单");
  }

  const file = form.get("file");
  if (!file || !(file instanceof Blob)) return jsonErr("请选择图片文件");

  try {
    await assertImageUpload(file as Blob, { maxSizeBytes: 5 * 1024 * 1024 });
  } catch (e) {
    if (e instanceof UploadPolicyError) return jsonErr(e.code, e.status);
    throw e;
  }

  try {
    const saved = await saveStaffPhotoFile(id, file);
    const updated = await updateStaffProfile(pool, id, { photo_url: saved.photoUrl });
    return withAdminActivity(jsonOk({ photoUrl: resolveStaffPhotoUrl(updated?.photo_url ?? saved.photoUrl) }));
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "上传失败", 400);
  }
}
