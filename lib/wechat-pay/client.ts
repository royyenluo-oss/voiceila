import { signWechatPayV3 } from "@/lib/wechat-pay/sign";
import type { WechatMicropayResult, WechatPayRuntime, WechatQueryResult } from "@/lib/wechat-pay/types";

const WECHAT_API = "https://api.mch.weixin.qq.com";

async function parseWechatResponse(res: Response): Promise<{
  status: number;
  json: Record<string, unknown>;
  rawText: string;
}> {
  const rawText = await res.text();
  if (!rawText.trim()) {
    if (res.status === 404) {
      throw new Error("微信接口路径不存在（404），请检查 API 版本与路径");
    }
    if (res.status >= 400) {
      throw new Error(`微信接口异常（HTTP ${res.status}，空响应）`);
    }
    return { status: res.status, json: {}, rawText };
  }
  try {
    return { status: res.status, json: JSON.parse(rawText) as Record<string, unknown>, rawText };
  } catch {
    throw new Error(`微信返回非 JSON（HTTP ${res.status}）：${rawText.slice(0, 200)}`);
  }
}

async function wechatRequest(params: {
  runtime: WechatPayRuntime;
  method: "GET" | "POST";
  urlPath: string;
  body?: Record<string, unknown>;
}): Promise<{ status: number; json: Record<string, unknown>; rawText: string }> {
  const bodyStr = params.body ? JSON.stringify(params.body) : "";
  const { authorization } = signWechatPayV3({
    method: params.method,
    urlPath: params.urlPath,
    body: bodyStr,
    mchId: params.runtime.mchId,
    serialNo: params.runtime.certSerialNo,
    keyPath: params.runtime.keyPath,
  });

  const res = await fetch(`${WECHAT_API}${params.urlPath}`, {
    method: params.method,
    headers: {
      Authorization: authorization,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Voiceila/1.0",
    },
    body: params.method === "POST" ? bodyStr : undefined,
  });

  return parseWechatResponse(res);
}

function micropayStoreOutId(storeId: string): string {
  return storeId.replace(/-/g, "").slice(0, 64);
}

export async function wechatMicropay(params: {
  runtime: WechatPayRuntime;
  authCode: string;
  outTradeNo: string;
  amountFen: number;
  description: string;
  notifyUrl?: string;
  storeId: string;
}): Promise<WechatMicropayResult> {
  const urlPath = "/v3/pay/transactions/codepay";
  const appId = params.runtime.appId.trim();
  if (!appId) {
    return {
      ok: false,
      tradeState: "PAYERROR",
      outTradeNo: params.outTradeNo,
      raw: {},
      errorCode: "MISSING_APPID",
      errorMessage: "付款码支付需要 AppID（请在门店支付设置填写与商户号绑定的 AppID）",
    };
  }

  const body: Record<string, unknown> = {
    appid: appId,
    mchid: params.runtime.mchId,
    description: params.description.slice(0, 127),
    out_trade_no: params.outTradeNo,
    amount: { total: params.amountFen, currency: "CNY" },
    payer: { auth_code: params.authCode.trim() },
    scene_info: {
      store_info: {
        out_id: micropayStoreOutId(params.storeId),
      },
    },
  };
  const notify = params.notifyUrl?.trim() || params.runtime.notifyUrl.trim();
  if (notify) body.notify_url = notify;

  let status: number;
  let json: Record<string, unknown>;
  try {
    const r = await wechatRequest({ runtime: params.runtime, method: "POST", urlPath, body });
    status = r.status;
    json = r.json;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[wechat-micropay] request failed:", msg);
    return {
      ok: false,
      tradeState: "PAYERROR",
      outTradeNo: params.outTradeNo,
      raw: {},
      errorMessage: msg,
    };
  }

  if (status >= 400) {
    const err = json as { code?: string; message?: string };
    return {
      ok: false,
      tradeState: "PAYERROR",
      outTradeNo: params.outTradeNo,
      raw: json,
      errorCode: err.code ? String(err.code) : undefined,
      errorMessage: err.message ? String(err.message) : "微信支付失败",
    };
  }

  const tradeState = String(json.trade_state ?? "");
  const success = tradeState === "SUCCESS";
  return {
    ok: success,
    tradeState,
    tradeStateDesc: String(json.trade_state_desc ?? ""),
    transactionId: json.transaction_id ? String(json.transaction_id) : undefined,
    outTradeNo: params.outTradeNo,
    raw: json,
    needQuery: tradeState === "USERPAYING",
  };
}

export async function wechatQueryByOutTradeNo(params: {
  runtime: WechatPayRuntime;
  outTradeNo: string;
}): Promise<WechatQueryResult> {
  const urlPath = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(params.outTradeNo)}?mchid=${encodeURIComponent(params.runtime.mchId)}`;

  let status: number;
  let json: Record<string, unknown>;
  try {
    const r = await wechatRequest({ runtime: params.runtime, method: "GET", urlPath });
    status = r.status;
    json = r.json;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      tradeState: "PAYERROR",
      outTradeNo: params.outTradeNo,
      raw: {},
      errorMessage: msg,
    };
  }

  if (status >= 400) {
    const err = json as { code?: string; message?: string };
    return {
      ok: false,
      tradeState: "PAYERROR",
      outTradeNo: params.outTradeNo,
      raw: json,
      errorCode: err.code ? String(err.code) : undefined,
      errorMessage: err.message ? String(err.message) : "查单失败",
    };
  }

  const tradeState = String(json.trade_state ?? "");
  return {
    ok: tradeState === "SUCCESS",
    tradeState,
    tradeStateDesc: String(json.trade_state_desc ?? ""),
    transactionId: json.transaction_id ? String(json.transaction_id) : undefined,
    outTradeNo: params.outTradeNo,
    raw: json,
  };
}

export async function pollWechatMicropay(params: {
  runtime: WechatPayRuntime;
  outTradeNo: string;
  maxAttempts?: number;
  intervalMs?: number;
}): Promise<WechatQueryResult> {
  const max = params.maxAttempts ?? 30;
  const interval = params.intervalMs ?? 2000;
  for (let i = 0; i < max; i++) {
    const r = await wechatQueryByOutTradeNo({
      runtime: params.runtime,
      outTradeNo: params.outTradeNo,
    });
    if (r.ok || (r.tradeState !== "USERPAYING" && r.tradeState !== "NOTPAY")) {
      return r;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return {
    ok: false,
    tradeState: "USERPAYING",
    outTradeNo: params.outTradeNo,
    raw: {},
    errorMessage: "顾客支付超时，请让顾客确认密码或重新扫码",
  };
}
