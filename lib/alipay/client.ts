import {
  buildSignContent,
  formatAlipayTimestamp,
  signRSA2,
  verifyRSA2,
  yuanToAlipayAmount,
} from "./sign";
import type { AlipayConfig } from "./types";

type RequestExtras = {
  notifyUrl?: string;
  returnUrl?: string;
};

function buildCommonParams(
  config: AlipayConfig,
  method: string,
  bizContent: Record<string, unknown>,
  extras?: RequestExtras
): Record<string, string> {
  const params: Record<string, string> = {
    app_id: config.appId,
    method,
    format: "JSON",
    charset: "utf-8",
    sign_type: "RSA2",
    timestamp: formatAlipayTimestamp(),
    version: "1.0",
    biz_content: JSON.stringify(bizContent),
  };
  const notifyUrl = extras?.notifyUrl ?? config.notifyUrl;
  const returnUrl = extras?.returnUrl ?? config.returnUrl;
  if (notifyUrl) params.notify_url = notifyUrl;
  if (returnUrl) params.return_url = returnUrl;
  params.sign = signRSA2(buildSignContent(params), config.privateKey);
  return params;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** 电脑网站支付：本地拼装自动提交表单，勿由服务端 POST 网关（会触发钓鱼风控） */
export function buildAlipayPagePayForm(config: AlipayConfig, params: Record<string, string>): string {
  const action = `${config.gatewayUrl}?charset=utf-8`;
  const inputs = Object.entries(params)
    .map(([k, v]) => `<input type="hidden" name="${escapeHtmlAttr(k)}" value="${escapeHtmlAttr(v)}"/>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>跳转支付宝</title></head><body>
<form id="alipaysubmit" name="alipaysubmit" action="${escapeHtmlAttr(action)}" method="POST">${inputs}</form>
<script>document.getElementById("alipaysubmit").submit();</script>
</body></html>`;
}

async function postGateway(config: AlipayConfig, params: Record<string, string>): Promise<string> {
  const body = new URLSearchParams(params).toString();
  const res = await fetch(config.gatewayUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
  });
  return res.text();
}

function parseGatewayNode(text: string, responseKey: string): Record<string, unknown> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("支付宝返回非 JSON 响应");
  }
  const err = parsed.error_response as Record<string, unknown> | undefined;
  if (err) {
    throw new Error(String(err.sub_msg ?? err.msg ?? "支付宝请求失败"));
  }
  const node = parsed[responseKey] as Record<string, unknown> | undefined;
  if (!node) throw new Error(`支付宝响应缺少 ${responseKey}`);
  return node;
}

function parseJsonResponse(text: string, responseKey: string): Record<string, unknown> {
  const node = parseGatewayNode(text, responseKey);
  if (String(node.code) !== "10000") {
    throw new Error(String(node.sub_msg ?? node.msg ?? "支付宝业务失败"));
  }
  return node;
}

export type AlipayBarPayResult = {
  ok: boolean;
  needQuery: boolean;
  tradeNo: string | null;
  raw: Record<string, unknown>;
  errorMessage?: string;
};

/** 当面付条码：扫顾客支付宝付款码 */
export async function alipayTradeBarPay(
  config: AlipayConfig,
  input: { outTradeNo: string; authCode: string; totalAmountYuan: number; subject: string }
): Promise<AlipayBarPayResult> {
  const params = buildCommonParams(config, "alipay.trade.pay", {
    out_trade_no: input.outTradeNo,
    scene: "bar_code",
    auth_code: input.authCode.trim(),
    product_code: "FACE_TO_FACE_PAYMENT",
    subject: input.subject.slice(0, 256),
    total_amount: yuanToAlipayAmount(input.totalAmountYuan),
  });
  const text = await postGateway(config, params);
  const node = parseGatewayNode(text, "alipay_trade_pay_response");
  const code = String(node.code ?? "");
  if (code === "10000") {
    return {
      ok: true,
      needQuery: false,
      tradeNo: node.trade_no ? String(node.trade_no) : null,
      raw: node,
    };
  }
  if (code === "10003") {
    return {
      ok: false,
      needQuery: true,
      tradeNo: node.trade_no ? String(node.trade_no) : null,
      raw: node,
    };
  }
  return {
    ok: false,
    needQuery: false,
    tradeNo: null,
    raw: node,
    errorMessage: String(node.sub_msg ?? node.msg ?? "支付宝收款失败"),
  };
}

const SUCCESS_STATUSES = new Set(["TRADE_SUCCESS", "TRADE_FINISHED"]);

export async function pollAlipayBarPay(
  config: AlipayConfig,
  outTradeNo: string,
  opts?: { maxAttempts?: number; intervalMs?: number }
): Promise<{ ok: boolean; tradeNo: string | null; tradeStatus: string; raw: Record<string, unknown>; errorMessage?: string }> {
  const max = opts?.maxAttempts ?? 10;
  const interval = opts?.intervalMs ?? 3000;
  for (let i = 0; i < max; i++) {
    const q = await alipayTradeQuery(config, outTradeNo);
    if (SUCCESS_STATUSES.has(q.tradeStatus)) {
      return { ok: true, tradeNo: q.tradeNo, tradeStatus: q.tradeStatus, raw: q.raw };
    }
    if (q.tradeStatus === "WAIT_BUYER_PAY") {
      await new Promise((r) => setTimeout(r, interval));
      continue;
    }
    return {
      ok: false,
      tradeNo: q.tradeNo,
      tradeStatus: q.tradeStatus,
      raw: q.raw,
      errorMessage: q.tradeStatus === "TRADE_CLOSED" ? "交易已关闭" : "支付未完成",
    };
  }
  return {
    ok: false,
    tradeNo: null,
    tradeStatus: "WAIT_BUYER_PAY",
    raw: {},
    errorMessage: "顾客支付超时，请让顾客确认密码或重新出示付款码",
  };
}

export function alipayPagePay(
  config: AlipayConfig,
  input: {
    outTradeNo: string;
    totalAmountYuan: number;
    subject: string;
    returnUrl?: string;
    notifyUrl?: string;
  }
): string {
  const params = buildCommonParams(
    config,
    "alipay.trade.page.pay",
    {
      out_trade_no: input.outTradeNo,
      product_code: "FAST_INSTANT_TRADE_PAY",
      total_amount: yuanToAlipayAmount(input.totalAmountYuan),
      subject: input.subject.slice(0, 256),
    },
    {
      notifyUrl: input.notifyUrl ?? config.notifyUrl,
      returnUrl: input.returnUrl ?? config.returnUrl,
    }
  );
  return buildAlipayPagePayForm(config, params);
}

/** 手机网站支付（H5 套餐） */
export function alipayWapPay(
  config: AlipayConfig,
  input: {
    outTradeNo: string;
    totalAmountYuan: number;
    subject: string;
    returnUrl?: string;
    notifyUrl?: string;
  }
): string {
  const params = buildCommonParams(
    config,
    "alipay.trade.wap.pay",
    {
      out_trade_no: input.outTradeNo,
      product_code: "QUICK_WAP_WAY",
      total_amount: yuanToAlipayAmount(input.totalAmountYuan),
      subject: input.subject.slice(0, 256),
    },
    {
      notifyUrl: input.notifyUrl ?? config.notifyUrl,
      returnUrl: input.returnUrl ?? config.returnUrl,
    }
  );
  return buildAlipayPagePayForm(config, params);
}

export async function alipayTradeQuery(
  config: AlipayConfig,
  outTradeNo: string
): Promise<{
  tradeStatus: string;
  tradeNo: string | null;
  totalAmount: string | null;
  raw: Record<string, unknown>;
}> {
  const params = buildCommonParams(config, "alipay.trade.query", { out_trade_no: outTradeNo });
  const text = await postGateway(config, params);
  const node = parseGatewayNode(text, "alipay_trade_query_response");
  const code = String(node.code ?? "");
  if (code === "10000") {
    return {
      tradeStatus: String(node.trade_status ?? ""),
      tradeNo: node.trade_no ? String(node.trade_no) : null,
      totalAmount: node.total_amount ? String(node.total_amount) : null,
      raw: node,
    };
  }
  if (code === "40004" && String(node.sub_code ?? "") === "ACQ.TRADE_NOT_EXIST") {
    return {
      tradeStatus: "WAIT_BUYER_PAY",
      tradeNo: null,
      totalAmount: null,
      raw: node,
    };
  }
  throw new Error(String(node.sub_msg ?? node.msg ?? "查单失败"));
}

export async function alipayTradeRefund(
  config: AlipayConfig,
  input: { outTradeNo: string; refundAmountYuan: number; outRequestNo: string; reason?: string }
): Promise<{ refundFee: string | null; tradeNo: string | null; raw: Record<string, unknown> }> {
  const biz: Record<string, unknown> = {
    out_trade_no: input.outTradeNo,
    refund_amount: yuanToAlipayAmount(input.refundAmountYuan),
    out_request_no: input.outRequestNo.slice(0, 64),
  };
  if (input.reason?.trim()) biz.refund_reason = input.reason.trim().slice(0, 256);

  const params = buildCommonParams(config, "alipay.trade.refund", biz);
  const text = await postGateway(config, params);
  const node = parseGatewayNode(text, "alipay_trade_refund_response");
  if (String(node.code) !== "10000") {
    throw new Error(String(node.sub_msg ?? node.msg ?? "退款失败"));
  }
  return {
    refundFee: node.refund_fee ? String(node.refund_fee) : null,
    tradeNo: node.trade_no ? String(node.trade_no) : null,
    raw: node,
  };
}

export function verifyAlipayNotify(
  config: AlipayConfig,
  params: Record<string, string>
): boolean {
  const sign = params.sign;
  if (!sign) return false;
  const content = buildSignContent(params);
  return verifyRSA2(content, sign, config.alipayPublicKey);
}

export function parseNotifyBody(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of body.split("&")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const k = decodeURIComponent(part.slice(0, i));
    const v = decodeURIComponent(part.slice(i + 1).replace(/\+/g, " "));
    out[k] = v;
  }
  return out;
}
