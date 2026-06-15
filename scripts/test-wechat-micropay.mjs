import { getPool } from "../lib/db/pool.ts";
import { resolveStoreWechatRuntime } from "../lib/store-payment-config.ts";
import { signWechatPayV3 } from "../lib/wechat-pay/sign.ts";

const storeId = "4ac8d9ea-de8d-4aa2-bc9b-d9c8e5778550";
const pool = getPool();
const runtime = await resolveStoreWechatRuntime(pool, storeId);
if (!runtime) throw new Error("no runtime");

const urlPath = "/v3/pay/transactions/codepay";
const appid = runtime.appId || process.env.WECHAT_OPEN_APP_ID || "wxtest";
const body = {
  appid,
  mchid: runtime.mchId,
  description: "test",
  out_trade_no: ("VWTEST" + Date.now()).slice(0, 32),
  amount: { total: 100, currency: "CNY" },
  payer: { auth_code: "130000000000000000" },
  scene_info: { store_info: { out_id: storeId.replace(/-/g, "").slice(0, 32) } },
};
const bodyStr = JSON.stringify(body);
const { authorization } = signWechatPayV3({
  method: "POST",
  urlPath,
  body: bodyStr,
  mchId: runtime.mchId,
  serialNo: runtime.certSerialNo,
  keyPath: runtime.keyPath,
});
const res = await fetch(`https://api.mch.weixin.qq.com${urlPath}`, {
  method: "POST",
  headers: {
    Authorization: authorization,
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": "Voiceila/1.0",
  },
  body: bodyStr,
});
const text = await res.text();
console.log("status", res.status);
console.log("body", text.slice(0, 800));
