"use client";

import { H5PageShell } from "@/components/h5/H5PageShell";
import { SettingsPageH5 } from "@/components/settings/h5/SettingsPageH5";
import "@/components/settings/h5/settings-page-h5.css";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { MerchantMobilePcHint } from "@/components/merchant/MerchantMobilePcHint";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { getOwnerUserId } from "@/lib/owner-session";
import { exportWorkbook } from "@/lib/excel-export";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { InboundDictSettings } from "@/components/inbound/InboundDictSettings";
import { TemplateLibraryPanel } from "@/components/settings/TemplateLibraryPanel";
import { AiSettingsPanel } from "@/components/ai/AiSettingsPanel";
import { RoleSettingsPanel } from "@/components/merchant/RoleSettingsPanel";
import { StoreWechatPaySettings } from "@/components/payment/StoreWechatPaySettings";
import { StoreAddressPicker } from "@/components/settings/StoreAddressPicker";
import { useSessionContext } from "@/components/auth/SessionContext";
import { watchMobileH5Viewport } from "@/lib/merchant/is-mobile-h5";
import { getCurrentStoreCookie } from "@/lib/store-session";
import { notifyStoresUpdated, pickValidStoreId, STORES_UPDATED_EVENT } from "@/lib/store-scope";
import { INDUSTRY_OPTIONS, industryLabel as industryLabelOf, normalizeIndustryCode } from "@/lib/industry/field-packs";

type Store = { id: string; name: string; is_active?: boolean | null };
type Tab = "shop" | "stores" | "pay" | "backup" | "migrate" | "dict" | "merchantAi" | "roles";

export default function SettingsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { permissions, roleKey, loading: sessionLoading, merchant } = useSessionContext();
  const [tab, setTab] = useState<Tab>("shop");
  const [aiConfigMode, setAiConfigMode] = useState<"platform" | "merchant">("platform");
  const [canManageRoles, setCanManageRoles] = useState(false);
  const [stores, setStores] = useState<Store[]>([]);
  const [currentStoreName, setCurrentStoreName] = useState("");
  const [shopName, setShopName] = useState("");
  const [shopPhone, setShopPhone] = useState("");
  const [shopAddr, setShopAddr] = useState("");
  const [industryLabel, setIndustryLabel] = useState("");
  const [industryCode, setIndustryCode] = useState("");
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [templateCount, setTemplateCount] = useState(0);
  const [planName, setPlanName] = useState("免费版");
  const [planQuotaHint, setPlanQuotaHint] = useState("");
  const [selStore, setSelStore] = useState<string>("");
  const [pay, setPay] = useState({
    pay_cash_enabled: true,
    pay_wechat_enabled: true,
    pay_alipay_enabled: true,
    pay_card_enabled: true,
    points_per_yuan: 1,
  });
  const [colorName, setColorName] = useState("");
  const [sizeName, setSizeName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [lists, setLists] = useState<{
    colors: { id: string; name: string }[];
    sizes: { id: string; name: string }[];
    types: { id: string; name: string }[];
  }>({ colors: [], sizes: [], types: [] });
  const [importLogs, setImportLogs] = useState<
    {
      id: string;
      source: string;
      data_type: string;
      conflict_mode: string;
      success_count: number;
      fail_count: number;
      summary: string | null;
      created_at: string;
      detail: unknown | null;
    }[]
  >([]);
  const [migrateReportOpen, setMigrateReportOpen] = useState<{ title: string; text: string } | null>(null);

  const refreshStores = useCallback(async () => {
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
    const { data } = await supabase.from("stores").select("id,name,is_active").eq("owner_user_id", oid).order("created_at");
    const list = (data as Store[]) ?? [];
    setStores(list);
    setSelStore((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ""));
    const currentId = pickValidStoreId(
      list.map((s) => ({ id: s.id, name: s.name })),
      getCurrentStoreCookie()
    );
    const current = list.find((s) => s.id === currentId) ?? list[0];
    setCurrentStoreName(current?.name?.trim() || "");
  }, [supabase]);

  const loadShop = useCallback(
    async (opts?: { skipAddress?: boolean }) => {
      const oid = await getOwnerUserId(supabase);
      if (!oid) return;
      const [{ data: profile }, { data: merchantRow }] = await Promise.all([
        supabase.from("business_profiles").select("*").eq("owner_user_id", oid).maybeSingle(),
        supabase.from("merchants").select("industry").eq("owner_user_id", oid).maybeSingle(),
      ]);
      const row = profile as { shop_name?: string; contact_phone?: string; address?: string } | null;
      if (row) {
        setShopName(row.shop_name ?? "");
        setShopPhone(row.contact_phone ?? "");
        if (!opts?.skipAddress) {
          setShopAddr(row.address ?? "");
        }
      }
      const industry = normalizeIndustryCode((merchantRow as { industry?: string } | null)?.industry);
      setIndustryCode(industry);
      setIndustryLabel(industryLabelOf(industry));
    },
    [supabase]
  );

  const loadStoreSettings = useCallback(async () => {
    if (!selStore) return;
    const { data } = await supabase.from("store_settings").select("*").eq("store_id", selStore).maybeSingle();
    if (data) {
      const d = data as typeof pay;
      setPay({
        pay_cash_enabled: d.pay_cash_enabled ?? true,
        pay_wechat_enabled: d.pay_wechat_enabled ?? true,
        pay_alipay_enabled: d.pay_alipay_enabled ?? true,
        pay_card_enabled: d.pay_card_enabled ?? true,
        points_per_yuan: Number(d.points_per_yuan ?? 1),
      });
    }
  }, [selStore, supabase]);

  const loadImportLogs = useCallback(async () => {
    if (!selStore) return;
    const { data, error } = await supabase
      .from("import_logs")
      .select("id,source,data_type,conflict_mode,success_count,fail_count,summary,created_at,detail")
      .eq("store_id", selStore)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      setImportLogs([]);
      return;
    }
    setImportLogs(
      (data as {
        id: string;
        source: string;
        data_type: string;
        conflict_mode: string;
        success_count: number;
        fail_count: number;
        summary: string | null;
        created_at: string;
        detail: unknown | null;
      }[]) ?? []
    );
  }, [selStore, supabase]);

  const loadMaster = useCallback(async () => {
    if (!selStore) return;
    const [c, s, t, dict] = await Promise.all([
      supabase.from("product_color_options").select("id,name").eq("store_id", selStore).order("sort_order"),
      supabase.from("product_size_options").select("id,name").eq("store_id", selStore).order("sort_order"),
      supabase.from("product_types").select("id,name").eq("store_id", selStore).order("created_at"),
      supabase.from("inbound_field_dict").select("id").eq("store_id", selStore),
    ]);
    setLists({
      colors: (c.data as { id: string; name: string }[]) ?? [],
      sizes: (s.data as { id: string; name: string }[]) ?? [],
      types: (t.data as { id: string; name: string }[]) ?? [],
    });
    setTemplateCount(((dict.data as { id: string }[]) ?? []).length > 0 ? 1 : 0);
  }, [selStore, supabase]);

  useEffect(() => watchMobileH5Viewport(setIsMobileH5), []);

  useEffect(() => {
    if (!isMobileH5) return;
    void (async () => {
      try {
        const res = await fetch("/api/billing/summary", { credentials: "include" });
        const j = (await res.json()) as {
          ok?: boolean;
          plan?: { name?: string };
          usage?: { inboundPhoto?: { used?: number; limit?: number | null } };
        };
        if (!res.ok || !j.ok) return;
        setPlanName(j.plan?.name || "免费版");
        const used = j.usage?.inboundPhoto?.used ?? 0;
        const limit = j.usage?.inboundPhoto?.limit;
        setPlanQuotaHint(limit != null ? `本月入库 ${used}/${limit}` : `本月入库 ${used}`);
      } catch {
        /* ignore */
      }
    })();
  }, [isMobileH5]);

  useEffect(() => {
    const onRefresh = () => void refreshStores();
    window.addEventListener(STORES_UPDATED_EVENT, onRefresh);
    window.addEventListener("focus", onRefresh);
    return () => {
      window.removeEventListener(STORES_UPDATED_EVENT, onRefresh);
      window.removeEventListener("focus", onRefresh);
    };
  }, [refreshStores]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshStores();
      if (cancelled) return;
      await loadShop();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadShop, refreshStores]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadStoreSettings();
      void loadMaster();
    });
  }, [loadStoreSettings, loadMaster]);

  useEffect(() => {
    if (tab === "migrate" && selStore) {
      queueMicrotask(() => void loadImportLogs());
    }
  }, [tab, selStore, loadImportLogs]);

  useEffect(() => {
    if (sessionLoading) return;
    setCanManageRoles(
      permissions.includes("roles") || permissions.includes("settings") || roleKey === "owner"
    );
  }, [sessionLoading, permissions, roleKey]);

  useEffect(() => {
    void (async () => {
      const gRes = await fetch("/api/ai/global-config", { credentials: "include" });
      const g = (await gRes.json()) as { global?: { config_mode?: "platform" | "merchant" } };
      if (g.global?.config_mode) setAiConfigMode(g.global.config_mode);
    })();
  }, []);

  function openMigrateImportReport(r: {
    id: string;
    summary: string | null;
    created_at: string;
    detail: unknown | null;
  }) {
    const d = (r.detail ?? null) as {
      report_lines?: string[];
      failures?: { row: number; message: string }[];
    } | null;
    const lines: string[] = [];
    lines.push(r.summary ?? "(无摘要)");
    lines.push("");
    if (Array.isArray(d?.report_lines) && d.report_lines.length) {
      lines.push("—— 导入报告 ——");
      lines.push(...d.report_lines);
      lines.push("");
    }
    if (Array.isArray(d?.failures) && d.failures.length) {
      lines.push("—— 失败明细 ——");
      for (const f of d.failures.slice(0, 80)) {
        lines.push(`第 ${f.row} 行：${f.message}`);
      }
      if (d.failures.length > 80) lines.push(`… 共 ${d.failures.length} 条失败，此处仅展示前 80 条`);
    }
    if (lines.length <= 2) {
      lines.push("(无详细报告内容，可能为早期导入记录)");
    }
    setMigrateReportOpen({
      title: `导入记录 · ${new Date(r.created_at).toLocaleString("zh-CN")}`,
      text: lines.join("\n"),
    });
  }

  async function saveShop(e: FormEvent) {
    e.preventDefault();
    const oid = await getOwnerUserId(supabase);
    if (!oid) {
      toast("未登录", "error");
      return;
    }
    const industry = normalizeIndustryCode(industryCode);
    const [{ error }, { error: merchantErr }] = await Promise.all([
      supabase.from("business_profiles").upsert(
        {
          owner_user_id: oid,
          shop_name: shopName || "Voiceila进销存",
          contact_phone: shopPhone || null,
          address: shopAddr || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "owner_user_id" }
      ),
      supabase
        .from("merchants")
        .update({
          industry,
          shop_name: shopName || "Voiceila进销存",
          contact_phone: shopPhone || null,
          address: shopAddr || null,
          updated_at: new Date().toISOString(),
        })
        .eq("owner_user_id", oid),
    ]);
    if (error || merchantErr) toast(error?.message || merchantErr?.message || "保存失败", "error");
    else {
      toast("店铺信息已保存", "success");
      setIndustryLabel(industryLabelOf(industry));
      const name = shopName.trim() || "Voiceila进销存";
      const storeIds =
        stores.length > 0
          ? stores.map((s) => s.id)
          : (
              await supabase.from("stores").select("id").eq("owner_user_id", oid)
            ).data?.map((s: { id: string }) => s.id) ?? [];
      const currentStoreId = getCurrentStoreCookie();
      const targets =
        storeIds.length <= 1
          ? storeIds
          : currentStoreId && storeIds.includes(currentStoreId)
            ? [currentStoreId]
            : storeIds.slice(0, 1);
      for (const id of targets) {
        await supabase.from("stores").update({ name }).eq("id", id);
      }
      void refreshStores();
      void loadShop();
      notifyStoresUpdated();
    }
  }

  async function toggleStoreActive(s: Store) {
    const next = !(s.is_active ?? true);
    const { error } = await supabase.from("stores").update({ is_active: next }).eq("id", s.id);
    if (error) toast(error.message, "error");
    else {
      toast(next ? "门店已启用" : "门店已停用", "success");
      void refreshStores();
    }
  }

  async function savePaySettings() {
    if (!selStore) return;
    const { error } = await supabase.from("store_settings").upsert(
      {
        store_id: selStore,
        ...pay,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id" }
    );
    if (error) toast(error.message, "error");
    else toast("支付与积分规则已保存", "success");
  }

  async function addColor() {
    if (!selStore || !colorName.trim()) return;
    const { error } = await supabase.from("product_color_options").insert({ store_id: selStore, name: colorName.trim() });
    if (error) toast(error.message, "error");
    else {
      setColorName("");
      void loadMaster();
    }
  }

  async function addSize() {
    if (!selStore || !sizeName.trim()) return;
    const { error } = await supabase.from("product_size_options").insert({ store_id: selStore, name: sizeName.trim() });
    if (error) toast(error.message, "error");
    else {
      setSizeName("");
      void loadMaster();
    }
  }

  async function addType() {
    if (!selStore || !typeName.trim()) return;
    const { error } = await supabase.from("product_types").insert({ store_id: selStore, name: typeName.trim() });
    if (error) toast(error.message, "error");
    else {
      setTypeName("");
      void loadMaster();
    }
  }

  async function exportBackup() {
    const oid = await getOwnerUserId(supabase);
    if (!oid) {
      toast("未登录", "error");
      return;
    }
    const { data: st } = await supabase.from("stores").select("id").eq("owner_user_id", oid);
    const ids = ((st as { id: string }[]) ?? []).map((x) => x.id);
    if (!ids.length) {
      toast("无门店数据", "error");
      return;
    }
    const sheets: { name: string; rows: Record<string, unknown>[] }[] = [];
    const q = async (table: string) => {
      const { data } = await supabase.from(table).select("*").in("store_id", ids);
      return (data as Record<string, unknown>[]) ?? [];
    };
    sheets.push({ name: "库存", rows: await q("inventory_items") });
    sheets.push({ name: "会员", rows: await q("members") });
    sheets.push({ name: "销售单", rows: await q("sales_orders") });
    sheets.push({ name: "销售明细", rows: await q("sales_order_items") });
    sheets.push({ name: "入库", rows: await q("inbound_items") });
    exportWorkbook(`全量备份_${Date.now()}`, sheets);
    toast("备份导出完成", "success");
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "shop", label: "店铺信息" },
    { id: "stores", label: "门店启停" },
    { id: "pay", label: "支付与会员规则" },
    { id: "backup", label: "备份导出" },
    { id: "migrate", label: "搬家记录" },
    { id: "dict", label: "字典配置" },
    ...(aiConfigMode === "merchant" ? [{ id: "merchantAi" as Tab, label: "AI 引擎" }] : []),
    ...(canManageRoles ? [{ id: "roles" as Tab, label: "角色权限" }] : []),
  ];

  return (
    <>
      {isMobileH5 ? (
        <H5PageShell hideHeader>
          <SettingsPageH5
            displayName={merchant?.contact_name ?? ""}
            contactPhone={merchant?.contact_phone ?? shopPhone}
            shopName={currentStoreName || shopName || merchant?.shop_name || ""}
            industryLabel={industryLabel}
            address={shopAddr || merchant?.address || ""}
            templateCount={templateCount}
            sizeCount={lists.sizes.length}
            categoryCount={lists.types.length}
            appVersion="0.1.0"
            planName={planName}
            planQuotaHint={planQuotaHint}
            onOpenProfile={() => {
              router.push("/settings/profile");
            }}
            onOpenBilling={() => {
              router.push("/settings/billing");
            }}
            onOpenShop={() => {
              router.push("/settings/shop");
            }}
            onOpenIndustry={() => {
              router.push("/settings/industry");
            }}
            onOpenAddress={() => {
              router.push("/settings/address");
            }}
            onOpenTemplates={() => {
              router.push("/settings/templates");
            }}
            onOpenSizes={() => {
              router.push("/settings/dict?title=" + encodeURIComponent("尺码表管理"));
            }}
            onOpenCategories={() => {
              router.push("/settings/dict?title=" + encodeURIComponent("分类管理"));
            }}
            onOpenAbout={() => {
              router.push("/settings/about");
            }}
            onOpenHelp={() => {
              router.push("/settings/help");
            }}
            onLogout={() => void handleLogout()}
          />
        </H5PageShell>
      ) : (
        <div className="merchant-page">
          <MerchantPageHeader title="系统设置" subtitle="店铺信息、支付规则、备份与权限配置" />
          <MerchantMobilePcHint feature="系统设置" />
      <div className="merchant-tabs-scroll">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`merchant-tab ${tab === t.id ? "merchant-tab--active" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "shop" ? (
        <form onSubmit={saveShop} className="max-w-lg space-y-3 rounded-xl border border-gray-200 p-4">
          <label className="block text-sm">
            店铺名称
            <input value={shopName} onChange={(e) => setShopName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </label>
          <label className="block text-sm">
            联系电话
            <input value={shopPhone} onChange={(e) => setShopPhone(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </label>
          <label className="block text-sm">
            行业类型
            <select
              value={normalizeIndustryCode(industryCode)}
              onChange={(e) => setIndustryCode(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            >
              {INDUSTRY_OPTIONS.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            地址
            <div className="mt-1">
              <StoreAddressPicker address={shopAddr} onAddressChange={setShopAddr} variant={isMobileH5 ? "h5" : "pc"} />
            </div>
          </label>
          <button type="submit" className="h5-btn-primary md:merchant-btn-primary rounded-lg px-4 py-2 text-sm">
            保存
          </button>
        </form>
      ) : null}

      {tab === "stores" ? (
        <div className="space-y-2 rounded-xl border border-gray-200 p-4">
          <p className="text-sm text-gray-600">门店新增/编辑请前往左侧「门店管理」。此处可快速停用/启用。</p>
          {stores.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2">
              <span>{s.name}</span>
              <button
                type="button"
                onClick={() => void toggleStoreActive(s)}
                className={`rounded-lg px-3 py-1 text-sm ${s.is_active === false ? "bg-amber-100 text-amber-900" : "bg-gray-100"}`}
              >
                {s.is_active === false ? "已停用 · 点击启用" : "启用中 · 点击停用"}
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "pay" ? (
        <div className="max-w-lg space-y-3 rounded-xl border border-gray-200 p-4">
          <select value={selStore} onChange={(e) => setSelStore(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {(["pay_cash_enabled", "pay_wechat_enabled", "pay_alipay_enabled", "pay_card_enabled"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={pay[k]}
                onChange={(e) => setPay((p) => ({ ...p, [k]: e.target.checked }))}
              />
              {k.replace("pay_", "").replace("_enabled", "")}
            </label>
          ))}
          <label className="block text-sm">
            积分比例（每消费 1 元获得积分）
            <input
              type="number"
              step="0.0001"
              value={pay.points_per_yuan}
              onChange={(e) => setPay((p) => ({ ...p, points_per_yuan: parseFloat(e.target.value) || 0 }))}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </label>
          <p className="text-xs text-gray-500">优惠券规则在「优惠券」数据表维护；此处为支付开关与积分换算。</p>
          <StoreWechatPaySettings storeId={selStore} />
          <button type="button" onClick={() => void savePaySettings()} className="rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white">
            保存本门店设置
          </button>
        </div>
      ) : null}

      {tab === "backup" ? (
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-sm text-gray-600">导出当前账号下全部门店的库存、会员、销售、入库等核心表为 Excel 多 Sheet。</p>
          <button type="button" onClick={() => void exportBackup()} className="mt-3 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white">
            一键导出全部业务数据
          </button>
        </div>
      ) : null}

      {tab === "migrate" ? (
        <div className="space-y-3 rounded-xl border border-gray-200 p-4">
          <p className="text-sm text-gray-600">
            展示「一键搬家」页面对当前门店的导入记录。若为空，请先在数据库执行{" "}
            <code className="rounded bg-gray-100 px-1 text-xs">postgres/voiceila-init.sql</code> 创建{" "}
            <code className="rounded bg-gray-100 px-1 text-xs">import_logs</code> 表。
          </p>
          <select value={selStore} onChange={(e) => setSelStore(e.target.value)} className="w-full max-w-md rounded-lg border px-3 py-2 text-sm">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void loadImportLogs()} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm">
            刷新
          </button>
          <div className="overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-2">时间</th>
                  <th className="p-2">来源</th>
                  <th className="p-2">类型</th>
                  <th className="p-2">冲突策略</th>
                  <th className="p-2">成功</th>
                  <th className="p-2">失败</th>
                  <th className="p-2">摘要</th>
                  <th className="p-2">报告</th>
                </tr>
              </thead>
              <tbody>
                {importLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-4 text-center text-gray-500">
                      暂无记录
                    </td>
                  </tr>
                ) : (
                  importLogs.map((r) => (
                    <tr key={r.id} className="border-t border-gray-100">
                      <td className="p-2 whitespace-nowrap">{new Date(r.created_at).toLocaleString("zh-CN")}</td>
                      <td className="p-2">{r.source}</td>
                      <td className="p-2">{r.data_type}</td>
                      <td className="p-2">{r.conflict_mode}</td>
                      <td className="p-2">{r.success_count}</td>
                      <td className="p-2">{r.fail_count}</td>
                      <td className="p-2 text-gray-700">{r.summary ?? "-"}</td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() => openMigrateImportReport(r)}
                          className="rounded border border-indigo-200 bg-[#eef2ff] px-2 py-1 text-indigo-800"
                        >
                          查看
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "dict" ? (
        <div className="space-y-4 rounded-xl border border-gray-200 p-4">
          <TemplateLibraryPanel variant="pc" industryCode={industryCode} />
          <details className="rounded-lg border border-gray-100 p-3">
            <summary className="cursor-pointer text-sm font-medium text-gray-700">高级：字典表编辑 / 导入导出</summary>
            <div className="mt-3">
              <InboundDictSettings />
            </div>
          </details>
        </div>
      ) : null}

      {tab === "merchantAi" ? (
        <div className="rounded-xl border border-gray-200 p-4">
          <h3 className="mb-2 text-lg font-semibold text-gray-800">AI 引擎</h3>
          <p className="mb-4 text-sm text-gray-500">在管理员授权范围内为本商户选择 OCR 与结构化引擎，或新增自有服务商。</p>
          <AiSettingsPanel portal="merchant" />
        </div>
      ) : null}

      {tab === "roles" ? (
        <div className="rounded-xl border border-gray-200 p-4">
          <h3 className="mb-2 text-lg font-semibold text-gray-800">角色权限</h3>
          <RoleSettingsPanel />
        </div>
      ) : null}

      {migrateReportOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setMigrateReportOpen(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-900">
              {migrateReportOpen.title}
            </div>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap p-4 text-xs leading-relaxed text-gray-800">
              {migrateReportOpen.text}
            </pre>
            <div className="border-t border-gray-100 px-4 py-3 text-right">
              <button
                type="button"
                onClick={() => setMigrateReportOpen(null)}
                className="h5-btn-primary md:merchant-btn-primary rounded-lg px-4 py-2 text-sm"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}
        </div>
      )}
    </>
  );
}
