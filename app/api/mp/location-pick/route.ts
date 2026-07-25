import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import type { RawPickPayload } from "@/lib/onboarding/pick-session";
import { setMpLocationPick, takeMpLocationPick } from "@/lib/mp/location-pick-cache";

/**
 * pickId 作为能力令牌（web-view sessionStorage 持有）。
 * 不依赖登录态：原生 wx.request 与 web-view Cookie 常隔离，强制 session 会导致选点永远失败。
 */
function isValidPickId(pickId: string): boolean {
  if (pickId.length < 16 || pickId.length > 80) return false;
  return /^[A-Za-z0-9_-]+$/.test(pickId);
}

function parsePayload(body: unknown): { pickId: string; payload: RawPickPayload } | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const pickId = typeof o.pickId === "string" ? o.pickId.trim() : "";
  const poiName = typeof o.poiName === "string" ? o.poiName.trim() : "";
  const address = typeof o.address === "string" ? o.address.trim() : "";
  const latitude = Number(o.latitude);
  const longitude = Number(o.longitude);
  if (!isValidPickId(pickId) || !address || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return {
    pickId,
    payload: {
      poiName: poiName || address,
      address,
      latitude,
      longitude,
      province: typeof o.province === "string" ? o.province : undefined,
      city: typeof o.city === "string" ? o.city : undefined,
      district: typeof o.district === "string" ? o.district : undefined,
    },
  };
}

/** 小程序 wx.chooseLocation 结果暂存（原生页 POST，H5 web-view GET 消费） */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效请求体", 400);
  }

  const parsed = parsePayload(body);
  if (!parsed) return jsonErr("缺少选点参数", 400);

  setMpLocationPick(parsed.pickId, parsed.payload);
  return jsonOk({ ok: true });
}

export async function GET(req: NextRequest) {
  const pickId = req.nextUrl.searchParams.get("pickId")?.trim() ?? "";
  if (!isValidPickId(pickId)) return jsonErr("缺少 pickId", 400);

  const payload = takeMpLocationPick(pickId);
  if (!payload) return jsonErr("选点结果未就绪", 404);

  return jsonOk({ payload });
}
