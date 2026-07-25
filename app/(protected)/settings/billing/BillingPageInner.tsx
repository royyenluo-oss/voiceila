"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SettingsH5Shell } from "@/components/settings/h5/SettingsH5Shell";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { availablePayChannels, resolvePayClientEnv, type PayClientEnv } from "@/lib/billing/pay-env";
import { detectMiniProgramAsync, redirectMiniProgram } from "@/lib/miniprogram-bridge";
import { isWechatBrowser } from "@/lib/merchant/is-wechat-browser";
import "@/components/settings/h5/settings-page-h5.css";
import "./billing-page.css";

type PlanCard = {
  id: string;
  name: string;
  tagline: string;
  priceMonth: string;
  priceYear: string;
  priceMonthFen: number;
  priceYearFen: number;
  benefits: string[];
  limitedNotes: string[];
};

type Summary = {
  plan: { id: string; name: string; tagline: string };
  catalog: PlanCard[];
  usage: {
    inboundPhoto: { used: number; limit: number | null };
    salesPhoto: { used: number; limit: number | null };
    aiCalls: { used: number; limit: number | null };
  };
  history: {
    orderNo: string;
    serviceLabel: string | null;
    amountYuan: string;
    paidAt: string | null;
    startsAt: string | null;
    endsAt: string | null;
  }[];
};

function fmtTime(v: string | null) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleString("zh-CN");
  } catch {
    return v;
  }
}

export default function BillingPageInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { toast } = useVoiceilaToast();
  const [data, setData] = useState<Summary | null>(null);
  const [tab, setTab] = useState<"free" | "wealth" | "ai_pro">("wealth");
  const [cycle, setCycle] = useState<"month" | "year">("year");
  const [showHistory, setShowHistory] = useState(false);
  const [agree, setAgree] = useState(false);
  const [paying, setPaying] = useState(false);
  const [clientEnv, setClientEnv] = useState<PayClientEnv>("other");
  const [nativeCodeUrl, setNativeCodeUrl] = useState<string | null>(null);

  useEffect(() => {
    void detectMiniProgramAsync().then((mp) => {
      setClientEnv(resolvePayClientEnv({ isMiniProgram: mp, isWechatBrowser: isWechatBrowser() }));
    });
  }, []);

  const channels = useMemo(() => availablePayChannels(clientEnv), [clientEnv]);

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/summary", { credentials: "include" });
    const j = (await res.json()) as { ok?: boolean; error?: string } & Partial<Summary>;
    if (!res.ok || !j.ok) throw new Error(j.error ?? "加载失败");
    setData(j as Summary);
  }, []);

  useEffect(() => {
    void load().catch((e) => toast(e instanceof Error ? e.message : "加载失败", "error"));
  }, [load, toast]);

  useEffect(() => {
    const orderNo = search.get("orderNo");
    if (search.get("paid") === "1" && orderNo) {
      void (async () => {
        await fetch("/api/billing/checkout", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sync", orderNo }),
        });
        toast("若支付成功，套餐将很快生效", "success");
        await load();
      })();
    }
  }, [search, load, toast]);

  const selected = useMemo(() => data?.catalog.find((p) => p.id === tab), [data, tab]);
  const priceLabel = selected
    ? cycle === "year"
      ? `¥${selected.priceYear}`
      : `¥${selected.priceMonth}`
    : "";

  async function checkout(channel: "alipay" | "wechat") {
    if (!selected || selected.id === "free") return;
    if (!channels.includes(channel)) {
      toast(channel === "alipay" ? "微信内请使用微信支付" : "当前环境不支持该支付方式", "error");
      return;
    }
    if (!agree) {
      toast("请先阅读并同意付费服务协议", "error");
      return;
    }
    setPaying(true);
    setNativeCodeUrl(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: selected.id, cycle, payChannel: channel, clientEnv }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        error?: string;
        payFormHtml?: string;
        payMode?: string;
        codeUrl?: string;
        jsapiParams?: Record<string, string>;
        orderNo?: string;
      };
      if (!res.ok || !j.ok) throw new Error(j.error ?? "下单失败");

      if (j.payMode === "wechat_jsapi" && j.jsapiParams) {
        const payload = encodeURIComponent(JSON.stringify({ ...j.jsapiParams, orderNo: j.orderNo }));
        const ok = await redirectMiniProgram(`/pages/pay/pay?payload=${payload}`, "navigateTo");
        if (!ok) {
          toast("请在微信小程序内完成支付", "error");
        }
        return;
      }

      if (j.payMode === "wechat_native" && j.codeUrl) {
        setNativeCodeUrl(j.codeUrl);
        toast("请用微信扫码支付", "success");
        return;
      }

      if (j.payFormHtml) {
        const w = window.open("", "_blank");
        if (w) {
          w.document.write(j.payFormHtml);
          w.document.close();
        } else {
          document.open();
          document.write(j.payFormHtml);
          document.close();
        }
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "下单失败", "error");
    } finally {
      setPaying(false);
    }
  }

  return (
    <SettingsH5Shell
      title={showHistory ? "订阅记录" : "订阅 Voiceila"}
      onBack={() => {
        if (showHistory) setShowHistory(false);
        else router.push("/settings");
      }}
      right={
        showHistory ? null : (
          <button type="button" className="billing-h5__top-link" onClick={() => setShowHistory(true)}>
            订阅记录
          </button>
        )
      }
    >
      {!data ? (
        <p className="billing-h5__muted">加载中…</p>
      ) : showHistory ? (
        <div className="billing-h5__history">
          {data.history.length === 0 ? <p className="billing-h5__muted">暂无订阅记录</p> : null}
          {data.history.map((h) => (
            <div key={h.orderNo} className="billing-h5__history-card">
              <div className="billing-h5__history-row">
                <span>付款时间</span>
                <strong>{fmtTime(h.paidAt)}</strong>
              </div>
              <div className="billing-h5__history-row">
                <span>购买产品</span>
                <strong>{h.serviceLabel || "—"}</strong>
              </div>
              <div className="billing-h5__history-row">
                <span>生效时间</span>
                <strong>{fmtTime(h.startsAt)}</strong>
              </div>
              <div className="billing-h5__history-row">
                <span>失效时间</span>
                <strong>{fmtTime(h.endsAt)}</strong>
              </div>
              <div className="billing-h5__history-row">
                <span>金额</span>
                <strong>¥{h.amountYuan}</strong>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="billing-h5">
          <p className="billing-h5__current">
            当前：{data.plan.name}
            <span>
              · 本月拍照入库 {data.usage.inboundPhoto.used}
              {data.usage.inboundPhoto.limit != null ? `/${data.usage.inboundPhoto.limit}` : ""}
            </span>
          </p>

          <div className="billing-h5__tabs">
            {(
              [
                ["free", "免费"],
                ["wealth", "财富"],
                ["ai_pro", "智盈"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`billing-h5__tab${tab === id ? " billing-h5__tab--on" : ""}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {selected && selected.id !== "free" ? (
            <div className="billing-h5__cycles">
              <button
                type="button"
                className={`billing-h5__cycle${cycle === "month" ? " billing-h5__cycle--on" : ""}`}
                onClick={() => setCycle("month")}
              >
                <span>连续包月</span>
                <strong>¥{selected.priceMonth}</strong>
              </button>
              <button
                type="button"
                className={`billing-h5__cycle${cycle === "year" ? " billing-h5__cycle--on" : ""}`}
                onClick={() => setCycle("year")}
              >
                <span>连续包年</span>
                <strong>¥{selected.priceYear}</strong>
              </button>
            </div>
          ) : null}

          {selected ? (
            <div className="billing-h5__benefits">
              <p className="billing-h5__tagline">{selected.tagline}</p>
              <ul>
                {selected.benefits.map((b) => (
                  <li key={b}>{b}</li>
                ))}
                {selected.limitedNotes.map((b) => (
                  <li key={b} className="billing-h5__dash">
                    {b}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {selected && selected.id !== "free" ? (
            <div className="billing-h5__footer">
              <label className="billing-h5__agree">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>
                  已阅读并同意 Voiceila 付费服务协议（到期提醒；自动续费需另行开通微信委托代扣/
                  支付宝周期扣款，当前为手动续费）
                </span>
              </label>
              {channels.includes("wechat") ? (
                <button
                  type="button"
                  className="billing-h5__cta"
                  disabled={paying}
                  onClick={() => void checkout("wechat")}
                >
                  {paying ? "处理中…" : `微信支付升级 ${priceLabel}`}
                </button>
              ) : null}
              {channels.includes("alipay") ? (
                <button
                  type="button"
                  className="billing-h5__cta billing-h5__cta--ghost"
                  disabled={paying}
                  onClick={() => void checkout("alipay")}
                >
                  {paying ? "跳转中…" : `支付宝升级 ${priceLabel}`}
                </button>
              ) : (
                <p className="billing-h5__muted">微信内仅支持微信支付</p>
              )}
              {nativeCodeUrl ? (
                <div className="billing-h5__qr">
                  <p>请使用微信扫码支付</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(nativeCodeUrl)}`}
                    alt="微信支付二维码"
                    width={200}
                    height={200}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <p className="billing-h5__muted">免费版可直接使用；额度用完后将提示升级。</p>
          )}
        </div>
      )}
    </SettingsH5Shell>
  );
}
