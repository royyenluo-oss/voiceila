"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { groupInventoryByProductCode } from "@/lib/product-code-aggregate";
import { exportExcelClient } from "@/lib/merchant/export-excel-client";
import { InventoryMobileList } from "@/components/inventory/InventoryMobileList";
import { StocktakeMobileList } from "@/components/inventory/StocktakeMobileList";
import { IconCameraScan } from "@/components/sales/SalesToolbarIcons";
import { BARCODE_SCAN_ERRORS, useBarcodeInput } from "@/hooks/useBarcodeInput";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { ProductImageViewer } from "@/components/product/ProductImageViewer";
import { useUiHint } from "@/lib/merchant/use-ui-hint";

type ProductType = { id: string; name: string };

type InvRow = {
  id: string;
  store_id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  current_stock: number;
  safe_stock: number;
  cost_price: number;
  sale_price: number;
  member_sale_price: number | null;
  product_type_id: string | null;
  updated_at: string | null;
  last_inbound_at: string | null;
  last_sale_at: string | null;
  barcode?: string;
};

type InvBatchRow = {
  id: string;
  received_at: string;
  qty_initial: number;
  qty_remaining: number;
  unit_cost: number;
  note: string | null;
};

function daysSinceSale(r: InvRow): number | null {
  if (!r.last_sale_at) return null;
  return Math.floor((Date.now() - new Date(r.last_sale_at).getTime()) / 86400000);
}

function isSlowMover(r: InvRow): boolean {
  if (r.current_stock <= 0) return false;
  const d = daysSinceSale(r);
  if (d === null) return true;
  return d > 90;
}

function slowPromoHint(r: InvRow): string {
  const days = daysSinceSale(r);
  if (r.current_stock <= 0) return "-";
  if (days === null) return "从未售出：建议第二件半价或搭配热销款";
  if (days > 180) return "超半年未动销：建议清仓价或满减";
  if (days > 90) return "超90天未售：建议会员专享折扣或赠品搭售";
  return "-";
}

type FlowRow = { at: string; kind: string; detail: string; qty: number };

type TakeOrderRow = { id: string; title: string | null; status: string; created_at: string };
type TakeLineRow = {
  id: string;
  inventory_item_id: string;
  system_qty: number;
  counted_qty: number | null;
  product_code: string;
  style: string;
  color: string;
  size: string;
};

export default function InventoryPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { storeId } = useCurrentStore();
  const { hintFocus, hintClick } = useUiHint();
  const [types, setTypes] = useState<ProductType[]>([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [nameSearch, setNameSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<null | { mode: "adjust" | "stocktake"; row: InvRow }>(null);
  const [adjDelta, setAdjDelta] = useState(0);
  const [countActual, setCountActual] = useState(0);
  const [invTab, setInvTab] = useState<"list" | "take">("list");
  const [flowModal, setFlowModal] = useState<null | InvRow>(null);
  const [flowRows, setFlowRows] = useState<FlowRow[]>([]);
  const [flowLoading, setFlowLoading] = useState(false);
  const [memberPriceModal, setMemberPriceModal] = useState<null | InvRow>(null);
  const [memberPriceInput, setMemberPriceInput] = useState("");
  const [takeOrders, setTakeOrders] = useState<TakeOrderRow[]>([]);
  const [takeTitle, setTakeTitle] = useState("");
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [takeLines, setTakeLines] = useState<TakeLineRow[]>([]);
  const takeLinesRef = useRef(takeLines);
  takeLinesRef.current = takeLines;
  const [takeBusy, setTakeBusy] = useState(false);
  const [listFilterMode, setListFilterMode] = useState<"all" | "slow">("all");
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const PAGE_SIZE = 100;
  const [batchModal, setBatchModal] = useState<null | InvRow>(null);
  const [batchRows, setBatchRows] = useState<InvBatchRow[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [invOcrLoading, setInvOcrLoading] = useState(false);
  const [expandedCodes, setExpandedCodes] = useState<Set<string>>(new Set());
  const invOcrRef = useRef<HTMLInputElement>(null);

  const groupedRows = useMemo(() => groupInventoryByProductCode(rows), [rows]);

  const typeNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of types) m.set(t.id, t.name);
    return m;
  }, [types]);

  const productTypeName = useCallback(
    (row: InvRow) => {
      if (!row.product_type_id) return "-";
      return typeNameById.get(row.product_type_id) ?? "-";
    },
    [typeNameById]
  );

  const loadTypes = useCallback(async () => {
    if (!storeId) return;
    const { data } = await supabase.from("product_types").select("id,name").eq("store_id", storeId);
    setTypes((data as ProductType[]) ?? []);
  }, [storeId, supabase]);

  const loadRows = useCallback(async () => {
    if (!storeId) {
      setRows([]);
      setTotalCount(0);
      return;
    }
    setLoading(true);
    const term = nameSearch.trim();
    let countQ = supabase
      .from("inventory_items")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId);
    let q = supabase
      .from("inventory_items")
      .select(
        "id,store_id,product_code,style,color,size,current_stock,safe_stock,cost_price,sale_price,member_sale_price,product_type_id,updated_at,last_inbound_at,last_sale_at,barcode,barcodes"
      )
      .eq("store_id", storeId)
      .order("updated_at", { ascending: false })
      .limit(PAGE_SIZE)
      .offset(page * PAGE_SIZE);
    if (typeFilter) {
      q = q.eq("product_type_id", typeFilter);
      countQ = countQ.eq("product_type_id", typeFilter);
    }
    if (term) {
      const pattern = `%${term.replace(/[%_\\]/g, "")}%`;
      q = q.orIlike(["style", "product_code", "barcode"], pattern);
      countQ = countQ.orIlike(["style", "product_code", "barcode"], pattern);
    }
    if (dateFrom) {
      const t = new Date(dateFrom).toISOString();
      q = q.gte("updated_at", t);
      countQ = countQ.gte("updated_at", t);
    }
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      const t = end.toISOString();
      q = q.lte("updated_at", t);
      countQ = countQ.lte("updated_at", t);
    }
    const [{ data, error }, { count, error: countErr }] = await Promise.all([q, countQ]);
    setLoading(false);
    if (error || countErr) {
      toast(`加载失败：${error?.message ?? countErr?.message}`, "error");
      return;
    }
    let list = (data as unknown as InvRow[]) ?? [];
    if (term) {
      const low = term.toLowerCase();
      list = list.filter(
        (r) =>
          r.style.toLowerCase().includes(low) ||
          r.product_code.toLowerCase().includes(low) ||
          String(r.barcode ?? "").includes(low)
      );
    }
    if (listFilterMode === "slow") {
      list = list.filter((r) => isSlowMover(r));
    }
    setRows(list);
    setTotalCount(count ?? 0);
  }, [storeId, supabase, typeFilter, nameSearch, dateFrom, dateTo, listFilterMode, page, toast]);

  async function searchByInventoryOcr(file: File) {
    if (!storeId) return;
    setInvOcrLoading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("storeId", storeId);
      body.append("source", "inventory");
      const res = await fetch("/api/ocr-tag", { method: "POST", body });
      const j = (await res.json()) as {
        ok?: boolean;
        data?: { sku?: string; name?: string; barcode?: string };
        error?: string;
      };
      if (!j.ok || !j.data) {
        toast(j.error ?? "识图失败", "error");
        return;
      }
      const d = j.data;
      const term = String(d.sku ?? d.name ?? d.barcode ?? "").trim();
      if (!term) {
        toast("未识别到货号、品名或条码", "error");
        return;
      }
      setNameSearch(term);
      setPage(0);
      toast(`已填入检索：${term}`, "success");
    } finally {
      setInvOcrLoading(false);
    }
  }

  async function openBatches(row: InvRow) {
    setBatchModal(row);
    setBatchLoading(true);
    setBatchRows([]);
    const { data, error } = await supabase
      .from("inventory_batches")
      .select("id,received_at,qty_initial,qty_remaining,unit_cost,note")
      .eq("inventory_item_id", row.id)
      .order("received_at", { ascending: true });
    setBatchLoading(false);
    if (error) {
      toast(`加载批次失败：${error.message}`, "error");
      return;
    }
    setBatchRows((data as InvBatchRow[]) ?? []);
  }

  useEffect(() => {
    queueMicrotask(() => {
      void loadTypes();
    });
  }, [loadTypes]);

  useEffect(() => {
    setPage(0);
  }, [storeId, typeFilter, nameSearch, dateFrom, dateTo, listFilterMode]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadRows();
    });
  }, [loadRows]);

  async function saveAdjustment() {
    if (!modal || !storeId) return;
    const { row, mode } = modal;
    let delta = 0;
    if (mode === "adjust") {
      delta = Math.trunc(adjDelta);
      if (delta === 0) {
        toast("调整数量不能为 0", "error");
        return;
      }
    } else {
      const target = Math.trunc(countActual);
      delta = target - row.current_stock;
      if (delta === 0) {
        toast("实盘与系统库存一致，无需保存", "info");
        return;
      }
    }
    const next = row.current_stock + delta;
    if (next < 0) {
      toast("调整后库存不能为负", "error");
      return;
    }
    const { error: adjErr } = await supabase.from("stock_adjustments").insert({
      store_id: storeId,
      inventory_item_id: row.id,
      delta_qty: delta,
      reason: mode === "stocktake" ? "库存盘点" : "手动调整",
      adj_type: mode === "stocktake" ? "stocktake" : "manual",
    });
    if (adjErr) {
      toast(`记录流水失败：${adjErr.message}`, "error");
      return;
    }
    const { error: upErr } = await supabase
      .from("inventory_items")
      .update({ current_stock: next, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    if (upErr) {
      toast(`更新库存失败：${upErr.message}`, "error");
      return;
    }
    toast("保存成功", "success");
    setModal(null);
    void loadRows();
  }

  const loadTakeOrders = useCallback(async () => {
    if (!storeId) return;
    const { data, error } = await supabase
      .from("stock_take_orders")
      .select("id,title,status,created_at")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      toast(`加载盘点单失败：${error.message}`, "error");
      return;
    }
    setTakeOrders((data as TakeOrderRow[]) ?? []);
  }, [storeId, supabase, toast]);

  useEffect(() => {
    if (invTab === "take" && storeId) {
      queueMicrotask(() => {
        void loadTakeOrders();
      });
    }
  }, [invTab, storeId, loadTakeOrders]);

  async function openStockFlow(row: InvRow) {
    setFlowModal(row);
    setFlowLoading(true);
    setFlowRows([]);
    const itemId = row.id;
    const [{ data: adjs }, { data: salesItems }, { data: inbounds }] = await Promise.all([
      supabase
        .from("stock_adjustments")
        .select("created_at,delta_qty,reason,adj_type")
        .eq("inventory_item_id", itemId)
        .order("created_at", { ascending: false })
        .limit(80),
      supabase
        .from("sales_order_items")
        .select("quantity,created_at,order_id")
        .eq("inventory_item_id", itemId)
        .order("created_at", { ascending: false })
        .limit(80),
      supabase
        .from("inbound_items")
        .select("quantity,created_at")
        .eq("store_id", row.store_id)
        .eq("product_code", row.product_code)
        .eq("color", row.color)
        .eq("size", row.size)
        .order("created_at", { ascending: false })
        .limit(80),
    ]);
    const orderIds = [...new Set((salesItems ?? []).map((s: { order_id: string }) => s.order_id))];
    let orderMap: Record<string, { order_no: string; order_kind: string }> = {};
    if (orderIds.length) {
      const { data: ords } = await supabase
        .from("sales_orders")
        .select("id,order_no,order_kind")
        .in("id", orderIds);
      orderMap = Object.fromEntries(
        ((ords ?? []) as { id: string; order_no: string; order_kind: string }[]).map((o) => [o.id, o])
      );
    }
    const merged: FlowRow[] = [];
    (adjs ?? []).forEach((a: { created_at: string; delta_qty: number; reason: string | null; adj_type: string }) => {
      merged.push({
        at: a.created_at,
        kind: "调整/盘点",
        detail: a.reason || a.adj_type,
        qty: Number(a.delta_qty),
      });
    });
    (inbounds ?? []).forEach((b: { created_at: string; quantity: number }) => {
      merged.push({ at: b.created_at, kind: "入库", detail: "进货入库", qty: Number(b.quantity) });
    });
    (salesItems ?? []).forEach((s: { created_at: string; quantity: number; order_id: string }) => {
      const o = orderMap[s.order_id];
      const refund = o?.order_kind === "refund";
      merged.push({
        at: s.created_at,
        kind: refund ? "退货入库" : "销售出库",
        detail: o?.order_no ?? s.order_id,
        qty: refund ? Number(s.quantity) : -Number(s.quantity),
      });
    });
    merged.sort((a, b) => b.at.localeCompare(a.at));
    setFlowRows(merged);
    setFlowLoading(false);
  }

  async function saveMemberSalePrice() {
    if (!memberPriceModal || !storeId) return;
    const v = Math.max(0, parseFloat(memberPriceInput) || 0);
    const { error } = await supabase
      .from("inventory_items")
      .update({ member_sale_price: v > 0 ? v : null, updated_at: new Date().toISOString() })
      .eq("id", memberPriceModal.id);
    if (error) toast(error.message, "error");
    else {
      toast("会员价已保存", "success");
      setMemberPriceModal(null);
      void loadRows();
    }
  }

  async function createStockTakeOrder() {
    if (!storeId) {
      toast("请选择门店", "error");
      return;
    }
    setTakeBusy(true);
    const { data: ord, error: oe } = await supabase
      .from("stock_take_orders")
      .insert({
        store_id: storeId,
        title: takeTitle.trim() || null,
        status: "open",
      })
      .select("id")
      .single();
    if (oe || !ord) {
      toast(`创建失败：${oe?.message ?? ""}（请执行 voiceila-iteration-1.sql）`, "error");
      setTakeBusy(false);
      return;
    }
    const takeId = (ord as { id: string }).id;
    const { data: invs, error: ie } = await supabase
      .from("inventory_items")
      .select("id,current_stock,product_code,style,color,size")
      .eq("store_id", storeId);
    if (ie || !invs?.length) {
      toast("无库存 SKU 可盘点", "error");
      setTakeBusy(false);
      return;
    }
    const chunk = 150;
    const rows = (invs as { id: string; current_stock: number; product_code: string; style: string; color: string; size: string }[]).map(
      (r) => ({
        take_order_id: takeId,
        inventory_item_id: r.id,
        system_qty: r.current_stock,
        counted_qty: null as number | null,
        product_code: r.product_code,
        style: r.style,
        color: r.color,
        size: r.size,
      })
    );
    for (let i = 0; i < rows.length; i += chunk) {
      const { error: le } = await supabase.from("stock_take_lines").insert(rows.slice(i, i + chunk));
      if (le) {
        toast(`写入盘点行失败：${le.message}`, "error");
        setTakeBusy(false);
        return;
      }
    }
    setTakeTitle("");
    setTakeBusy(false);
    toast("盘点单已生成", "success");
    setActiveTakeId(takeId);
    const { data: lines } = await supabase.from("stock_take_lines").select("*").eq("take_order_id", takeId);
    setTakeLines((lines as TakeLineRow[]) ?? []);
    void loadTakeOrders();
  }

  async function openTakeOrder(id: string) {
    setActiveTakeId(id);
    const { data } = await supabase.from("stock_take_lines").select("*").eq("take_order_id", id);
    setTakeLines((data as TakeLineRow[]) ?? []);
  }

  async function persistTakeLineCount(lineId: string, qty: number) {
    if (Number.isNaN(qty)) return;
    const { error } = await supabase.from("stock_take_lines").update({ counted_qty: qty }).eq("id", lineId);
    if (error) toast(error.message, "error");
  }

  const incrementTakeLine = useCallback((lineId: string, persist = false) => {
    setTakeLines((prev) => {
      const next = prev.map((l) =>
        l.id === lineId ? { ...l, counted_qty: (l.counted_qty ?? 0) + 1 } : l
      );
      if (persist) {
        const line = next.find((l) => l.id === lineId);
        if (line?.counted_qty != null) void persistTakeLineCount(lineId, line.counted_qty);
      }
      return next;
    });
  }, [supabase, toast]);

  const scanTakeByCode = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      if (!activeTakeId) {
        toast("请先打开一张盘点单", "error");
        return;
      }
      if (!storeId) return;

      const direct = takeLinesRef.current.find((l) => l.product_code === trimmed);
      if (direct) {
        incrementTakeLine(direct.id, true);
        toast(`已盘 +1：${direct.style} ${direct.color}/${direct.size}`, "success");
        return;
      }

      const res = await fetch(
        `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(trimmed)}&inStock=0`,
        { credentials: "include" }
      );
      const j = (await res.json()) as {
        ok?: boolean;
        items?: { id: string; product_code: string; style: string; color: string; size: string }[];
      };
      const items = j.items ?? [];
      if (items.length === 0) {
        toast(BARCODE_SCAN_ERRORS.notFound(trimmed), "error");
        return;
      }

      const hit = takeLinesRef.current.find((l) => l.inventory_item_id === items[0].id);
      if (!hit) {
        toast(`该商品不在当前盘点单内：${items[0].style}`, "error");
        return;
      }
      incrementTakeLine(hit.id, true);
      toast(`已盘 +1：${hit.style} ${hit.color}/${hit.size}`, "success");
    },
    [activeTakeId, storeId, toast, incrementTakeLine]
  );

  const takeScan = useBarcodeInput({
    onScan: scanTakeByCode,
    disabled: takeBusy,
  });

  useEffect(() => {
    if (takeScan.error) toast(takeScan.error, "error");
  }, [takeScan.error, toast]);

  async function completeStockTake() {
    if (!activeTakeId || !storeId) {
      toast("请先打开一张未完成盘点单", "error");
      return;
    }
    const { data: ordRow } = await supabase.from("stock_take_orders").select("status").eq("id", activeTakeId).maybeSingle();
    if ((ordRow as { status?: string } | null)?.status !== "open") {
      toast("该单已完成或已取消", "error");
      return;
    }
    setTakeBusy(true);
    for (const line of takeLines) {
      const counted = line.counted_qty ?? line.system_qty;
      const delta = counted - line.system_qty;
      if (delta === 0) continue;
      const { error: a1 } = await supabase.from("stock_adjustments").insert({
        store_id: storeId,
        inventory_item_id: line.inventory_item_id,
        delta_qty: delta,
        reason: `盘点单 ${activeTakeId.slice(0, 8)}`,
        adj_type: "stocktake",
      });
      if (a1) {
        toast(`流水失败：${a1.message}`, "error");
        setTakeBusy(false);
        return;
      }
      const { error: a2 } = await supabase
        .from("inventory_items")
        .update({ current_stock: counted, updated_at: new Date().toISOString() })
        .eq("id", line.inventory_item_id);
      if (a2) {
        toast(`更新库存失败：${a2.message}`, "error");
        setTakeBusy(false);
        return;
      }
    }
    const { error: fin } = await supabase
      .from("stock_take_orders")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", activeTakeId);
    if (fin) toast(fin.message, "error");
    else toast("盘点已完成，库存与盘盈盘亏已入账", "success");
    setTakeBusy(false);
    setActiveTakeId(null);
    setTakeLines([]);
    void loadTakeOrders();
    void loadRows();
  }

  async function exportExcel() {
    const data = rows.map((r) => ({
      类型: productTypeName(r),
      商品名称: r.style,
      编号: r.product_code,
      颜色: r.color,
      尺码: r.size,
      当前库存: r.current_stock,
      会员价: r.member_sale_price != null ? Number(r.member_sale_price) : "",
      成本价: r.cost_price,
      库存总成本: Math.round(r.current_stock * Number(r.cost_price) * 100) / 100,
      安全库存: r.safe_stock,
      最近入库: r.last_inbound_at ?? "",
      最近销售: r.last_sale_at ?? "",
      滞销建议: slowPromoHint(r),
      修改时间: r.updated_at ?? "",
    }));
    await exportExcelClient(`库存_${storeId?.slice(0, 8) ?? "all"}_${Date.now()}`, [{ name: "库存", rows: data }], (msg) =>
      toast(msg, "info")
    );
    toast("已导出 Excel", "success");
  }

  function toggleGroupExpand(key: string) {
    setExpandedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="merchant-page merchant-page--h5">
      <MerchantPageHeader
        title="库存管理"
        subtitle="库存查询、编辑、盘点与条码打印"
        actions={
          <div className="merchant-tabs">
            <button
              type="button"
              onClick={() => setInvTab("list")}
              className={`merchant-tab ${invTab === "list" ? "merchant-tab--active" : ""}`}
            >
              库存列表
            </button>
            <button
              type="button"
              onClick={hintClick("inventory.stocktake", () => setInvTab("take"))}
              className={`merchant-tab ${invTab === "take" ? "merchant-tab--active" : ""}`}
            >
              盘点单
            </button>
          </div>
        }
      />

      <div className="merchant-mobile-tabs mx-3 mb-2 flex gap-2 md:hidden">
        <button
          type="button"
          onClick={() => setInvTab("list")}
          className={`merchant-tab flex-1 ${invTab === "list" ? "merchant-tab--active" : ""}`}
        >
          库存列表
        </button>
        <button
          type="button"
          onClick={() => setInvTab("take")}
          className={`merchant-tab flex-1 ${invTab === "take" ? "merchant-tab--active" : ""}`}
        >
          盘点单
        </button>
      </div>

      {invTab === "take" ? (
        <section className="space-y-4 rounded-xl border border-gray-200 p-4 mx-3 md:mx-0">
          <h3 className="text-lg font-semibold text-gray-800">盘点单（扫码累加实盘数）</h3>
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end">
            <input
              value={takeTitle}
              onChange={(e) => setTakeTitle(e.target.value)}
              placeholder="盘点单标题（可选）"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:min-w-[12rem]"
            />
            <button
              type="button"
              disabled={takeBusy}
              onClick={() => void createStockTakeOrder()}
              className="rounded-lg bg-[#ff6b00] px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              生成盘点单（含当前门店全部 SKU）
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-gray-700">未完成 / 历史</p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">
                {takeOrders.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => void openTakeOrder(o.id)}
                      className={`w-full rounded-lg border px-2 py-1.5 text-left ${activeTakeId === o.id ? "border-orange-400 bg-[#fff3eb]" : "border-gray-100"}`}
                    >
                      {(o.title || "未命名") + ` · ${o.status}`}{" "}
                      <span className="text-xs text-gray-500">{new Date(o.created_at).toLocaleString("zh-CN")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700">扫码盘点</p>
              <div className="mt-2 flex gap-2">
                <input
                  value={takeScan.value}
                  onChange={(e) => takeScan.setValue(e.target.value)}
                  onKeyDown={takeScan.handleKeyDown}
                  onFocus={hintFocus("inventory.stocktake")}
                  disabled={!activeTakeId || takeBusy}
                  placeholder="扫商品条码，回车 +1 实盘"
                  className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"
                />
                <button
                  type="button"
                  title={takeScan.cameraOn ? "关闭摄像头" : "摄像头扫码"}
                  disabled={takeBusy}
                  onClick={hintClick("inventory.stocktake", () => {
                    if (!activeTakeId) {
                      toast("请先生成或打开一张盘点单", "error");
                      return;
                    }
                    takeScan.toggleCamera();
                  })}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 disabled:opacity-50"
                >
                  <IconCameraScan className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={!activeTakeId || takeBusy}
                  onClick={() => void takeScan.submitValue()}
                  className="rounded-lg bg-gray-800 px-3 py-2 text-sm text-white disabled:opacity-50"
                >
                  累加
                </button>
              </div>
              {takeScan.error ? <p className="mt-1 text-xs text-red-600">{takeScan.error}</p> : null}
              <video
                ref={takeScan.videoRef}
                className={`merchant-barcode-camera mt-2 ${takeScan.cameraOn ? "block" : "hidden"}`}
                playsInline
                muted
              />
              <p className="mt-2 text-xs text-gray-500 hidden md:block">
                在右侧表格直接改「实盘」后失焦会保存到服务器；完成后点「完成盘点」写入盘盈盘亏。
              </p>
              <button
                type="button"
                disabled={takeBusy || !activeTakeId}
                onClick={() => void completeStockTake()}
                className="mt-3 w-full rounded-lg bg-green-600 px-4 py-2 text-sm text-white disabled:opacity-50 md:w-auto"
              >
                完成盘点并调整库存
              </button>
            </div>
          </div>
          {activeTakeId && takeLines.length > 0 ? (
            <>
              <div className="md:hidden">
                <StocktakeMobileList
                  lines={takeLines}
                  onCountChange={(lineId, qty) =>
                    setTakeLines((prev) => prev.map((x) => (x.id === lineId ? { ...x, counted_qty: qty } : x)))
                  }
                  onPersistCount={(lineId, qty) => void persistTakeLineCount(lineId, qty)}
                  onQuickAdd={(lineId) => {
                    incrementTakeLine(lineId, true);
                    toast("已累加 +1", "success");
                  }}
                />
              </div>
              <div className="merchant-desktop-only overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="border-b bg-gray-50">
                    <tr>
                      <th className="p-2">条码</th>
                      <th className="p-2">商品</th>
                      <th className="p-2">系统库存</th>
                      <th className="p-2">实盘</th>
                      <th className="p-2">差异</th>
                    </tr>
                  </thead>
                  <tbody>
                    {takeLines.map((l) => {
                      const c = l.counted_qty ?? l.system_qty;
                      const d = c - l.system_qty;
                      return (
                        <tr key={l.id} className="border-b border-gray-100">
                          <td className="p-2 font-mono">{l.product_code}</td>
                          <td className="p-2">
                            {l.style} <span className="text-gray-500">{l.color}/{l.size}</span>
                          </td>
                          <td className="p-2">{l.system_qty}</td>
                          <td className="p-2">
                            <input
                              type="number"
                              min={0}
                              className="w-20 rounded border px-1 py-0.5"
                              value={l.counted_qty ?? ""}
                              placeholder={String(l.system_qty)}
                              onChange={(e) => {
                                const v = e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0);
                                setTakeLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, counted_qty: v } : x)));
                              }}
                              onBlur={(e) => {
                                const v = parseInt(e.target.value, 10);
                                if (!Number.isNaN(v)) void persistTakeLineCount(l.id, v);
                              }}
                            />
                          </td>
                          <td className={`p-2 ${d !== 0 ? "font-medium text-[#ff6b00]" : ""}`}>{d}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {invTab === "list" ? (
      <section className="mx-3 flex flex-col gap-2 rounded-xl border border-gray-200 p-4 md:mx-0 md:flex-row md:flex-wrap md:items-end">
        <label className="text-xs text-gray-600">
          商品类型
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm md:w-40"
          >
            <option value="">全部</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          名称/编号
          <input
            value={nameSearch}
            onChange={(e) => setNameSearch(e.target.value)}
            onFocus={hintFocus("inventory.search")}
            className="mt-1 block w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm md:w-44"
            placeholder="模糊搜索"
          />
        </label>
        <label className="text-xs text-gray-600">
          入库时间起
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="mt-1 block rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-gray-600">
          入库时间止
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="mt-1 block rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
          />
        </label>
        <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 p-1">
          <button
            type="button"
            onClick={() => setListFilterMode("all")}
            className={`rounded px-3 py-1.5 text-sm ${listFilterMode === "all" ? "bg-[#ff6b00] text-white" : "text-gray-700"}`}
          >
            全部 SKU
          </button>
          <button
            type="button"
            onClick={hintClick("inventory.slow-filter", () => setListFilterMode("slow"))}
            className={`rounded px-3 py-1.5 text-sm ${listFilterMode === "slow" ? "bg-amber-600 text-white" : "text-gray-700"}`}
            title="有库存且超过90天无销售，或从未销售"
          >
            滞销分析（90天+）
          </button>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <button
            type="button"
            disabled={page <= 0 || loading}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded border border-gray-300 px-2 py-1 disabled:opacity-50"
          >
            上一页
          </button>
          <span>
            第 {page + 1} / {Math.max(1, Math.ceil(totalCount / PAGE_SIZE))} 页（共 {totalCount} 条）
          </span>
          <button
            type="button"
            disabled={loading || (page + 1) * PAGE_SIZE >= totalCount}
            onClick={() => setPage((p) => p + 1)}
            className="rounded border border-gray-300 px-2 py-1 disabled:opacity-50"
          >
            下一页
          </button>
        </div>
        <button
          type="button"
          onClick={hintClick("inventory.query", () => {
            setPage(0);
            void loadRows();
          })}
          className="rounded-lg bg-[#ff6b00] px-4 py-2 text-sm text-white"
        >
          查询
        </button>
        <button type="button" onClick={exportExcel} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">
          导出 Excel
        </button>
        <button
          type="button"
          disabled={invOcrLoading}
          onClick={hintClick("inventory.tag-ocr", () => invOcrRef.current?.click())}
          className="rounded-lg border border-orange-200 bg-[#fff3eb] px-4 py-2 text-sm text-orange-800 disabled:opacity-50"
        >
          {invOcrLoading ? "识图中…" : "吊牌识图检索"}
        </button>
        <input
          ref={invOcrRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void searchByInventoryOcr(f);
          }}
        />
      </section>
      ) : null}

      {invTab === "list" ? (
      <>
      <InventoryMobileList
        storeId={storeId ?? ""}
        groups={groupedRows}
        expandedCodes={expandedCodes}
        loading={loading}
        onToggleExpand={toggleGroupExpand}
        onAdjust={(row) => {
          setAdjDelta(0);
          setModal({ mode: "adjust", row });
        }}
        onFlow={(row) => void openStockFlow(row)}
      />
      <div className="merchant-desktop-only overflow-x-auto rounded-xl border border-gray-200 mx-3 md:mx-0">
        <table className="min-w-[960px] w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="p-2">类型</th>
              <th className="p-2">图</th>
              <th className="p-2">商品名称</th>
              <th className="p-2">编号</th>
              <th className="p-2">条码</th>
              <th className="p-2">颜色</th>
              <th className="p-2">尺码</th>
              <th className="p-2">当前库存</th>
              <th className="p-2">会员价</th>
              <th className="p-2">成本价</th>
              <th className="p-2">库存总成本</th>
              <th className="p-2">最近销售</th>
              <th className="p-2 max-w-[140px]">促销建议</th>
              <th className="p-2">修改时间</th>
              <th className="p-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={15} className="p-4 text-center text-gray-500">
                  加载中…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={15} className="p-4 text-center text-gray-500">
                  暂无数据
                </td>
              </tr>
            ) : (
              groupedRows.flatMap((g) => {
                const expanded = expandedCodes.has(g.key);
                const variantCount = g.variants.length;
                const summaryRow = (
                  <tr key={`g-${g.key}`} className="border-b border-gray-200 bg-slate-50/80">
                    <td className="p-2" colSpan={2}>
                      <ProductImageViewer storeId={storeId} productCode={g.productCode} title={g.style} />
                    </td>
                    <td className="p-2 font-medium">{g.style}</td>
                    <td className="p-2 font-mono text-xs">{g.productCode}</td>
                    <td className="p-2 text-xs text-gray-500" colSpan={2}>
                      {variantCount} 个规格
                    </td>
                    <td className="p-2 font-semibold">{g.totalStock}</td>
                    <td className="p-2" colSpan={6} />
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCodes((prev) => {
                            const next = new Set(prev);
                            if (next.has(g.key)) next.delete(g.key);
                            else next.add(g.key);
                            return next;
                          })
                        }
                        className="rounded border border-orange-200 bg-[#fff3eb] px-2 py-0.5 text-xs text-orange-800"
                      >
                        {expanded ? "收起规格" : "展开规格"}
                      </button>
                    </td>
                  </tr>
                );
                if (!expanded) return [summaryRow];
                const detailRows = g.variants.map((r) => {
                  const warn = r.current_stock < r.safe_stock;
                  const slow = isSlowMover(r);
                  const totalCost = Math.round(r.current_stock * Number(r.cost_price) * 100) / 100;
                  return (
                    <tr
                      key={r.id}
                      className={
                        warn ? "bg-red-50 text-red-900" : slow ? "border-b border-amber-100 bg-amber-50/40" : "border-b border-gray-100"
                      }
                    >
                      <td className="p-2 pl-6 text-xs text-gray-400">↳</td>
                      <td className="p-2">
                        <ProductImageViewer storeId={storeId} productCode={r.product_code} title={r.style} subtitle={`${r.color}/${r.size}`} />
                      </td>
                      <td className="p-2 text-sm text-gray-700">{r.style}</td>
                      <td className="p-2 font-mono text-xs">{r.product_code}</td>
                      <td className="p-2 font-mono text-xs">{r.barcode || "-"}</td>
                      <td className="p-2">{r.color}</td>
                      <td className="p-2">{r.size}</td>
                      <td className="p-2">{r.current_stock}</td>
                      <td className="p-2 text-xs">
                        {r.member_sale_price != null && Number(r.member_sale_price) > 0
                          ? `¥${Number(r.member_sale_price).toFixed(2)}`
                          : "-"}
                      </td>
                      <td className="p-2">¥{Number(r.cost_price).toFixed(2)}</td>
                      <td className="p-2">¥{totalCost.toFixed(2)}</td>
                      <td className="p-2 text-xs text-gray-600">
                        {r.last_sale_at ? new Date(r.last_sale_at).toLocaleDateString("zh-CN") : "从未"}
                      </td>
                      <td className="p-2 text-[11px] leading-snug text-gray-700">{slowPromoHint(r)}</td>
                      <td className="p-2 text-xs text-gray-500">
                        {r.updated_at ? new Date(r.updated_at).toLocaleString() : "-"}
                      </td>
                      <td className="p-2">
                        <div className="flex flex-wrap gap-1">
                          <button type="button" onClick={() => void openBatches(r)} className="rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs text-violet-800">
                            批次 FIFO
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdjDelta(0);
                              setModal({ mode: "adjust", row: r });
                            }}
                            className="rounded border border-gray-300 px-2 py-0.5 text-xs"
                          >
                            调增/减
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCountActual(r.current_stock);
                              setModal({ mode: "stocktake", row: r });
                            }}
                            className="rounded border border-orange-200 bg-[#fff3eb] px-2 py-0.5 text-xs text-[#ff6b00]"
                          >
                            盘点
                          </button>
                          <button type="button" onClick={() => void openStockFlow(r)} className="rounded border border-gray-300 px-2 py-0.5 text-xs">
                            流水
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMemberPriceModal(r);
                              setMemberPriceInput(
                                r.member_sale_price != null && Number(r.member_sale_price) > 0 ? String(r.member_sale_price) : ""
                              );
                            }}
                            className="rounded border border-purple-200 bg-purple-50 px-2 py-0.5 text-xs text-purple-800"
                          >
                            会员价
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                });
                return [summaryRow, ...detailRows];
              })
            )}
          </tbody>
        </table>
      </div>
      </>
      ) : null}

      {modal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">
              {modal.mode === "stocktake" ? "库存盘点" : "手动调整库存"}
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              {modal.row.style} {modal.row.color}/{modal.row.size}（当前 {modal.row.current_stock}）
            </p>
            {modal.mode === "adjust" ? (
              <label className="mt-4 block text-sm">
                变更数量（正数增加，负数减少）
                <input
                  type="number"
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(parseInt(e.target.value, 10) || 0)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </label>
            ) : (
              <label className="mt-4 block text-sm">
                实盘数量
                <input
                  type="number"
                  value={countActual}
                  onChange={(e) => setCountActual(parseInt(e.target.value, 10) || 0)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </label>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void saveAdjustment()}
                className="rounded-lg bg-[#ff6b00] px-3 py-2 text-sm text-white"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {flowModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">库存流水</h3>
            <p className="text-sm text-gray-600">
              {flowModal.style} · {flowModal.product_code} · {flowModal.color}/{flowModal.size}
            </p>
            {flowLoading ? (
              <p className="mt-4 text-sm text-gray-500">加载中…</p>
            ) : (
              <table className="mt-4 w-full text-left text-xs">
                <thead className="border-b text-gray-500">
                  <tr>
                    <th className="py-2 pr-2">时间</th>
                    <th className="py-2 pr-2">类型</th>
                    <th className="py-2 pr-2">数量±</th>
                    <th className="py-2">说明</th>
                  </tr>
                </thead>
                <tbody>
                  {flowRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-gray-500">
                        暂无流水
                      </td>
                    </tr>
                  ) : (
                    flowRows.map((f, i) => (
                      <tr key={`${f.at}-${i}`} className="border-b border-gray-100">
                        <td className="py-2 pr-2 whitespace-nowrap">{new Date(f.at).toLocaleString("zh-CN")}</td>
                        <td className="py-2 pr-2">{f.kind}</td>
                        <td className="py-2 pr-2">{f.qty > 0 ? `+${f.qty}` : f.qty}</td>
                        <td className="py-2 text-gray-600">{f.detail}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setFlowModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {batchModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">入库批次（先进先出出库顺序）</h3>
            <p className="text-sm text-gray-600">
              {batchModal.style} · {batchModal.product_code} · 当前库存 {batchModal.current_stock}
            </p>
            {batchLoading ? (
              <p className="mt-4 text-sm text-gray-500">加载中…</p>
            ) : (
              <table className="mt-4 w-full text-left text-xs">
                <thead className="border-b text-gray-500">
                  <tr>
                    <th className="py-2 pr-2">入库时间</th>
                    <th className="py-2 pr-2">剩余 / 初始</th>
                    <th className="py-2 pr-2">批次成本</th>
                    <th className="py-2">备注</th>
                  </tr>
                </thead>
                <tbody>
                  {batchRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-gray-500">
                        暂无批次记录（请执行数据库迁移 voiceila-iteration-2.sql，或通过入库生成批次）
                      </td>
                    </tr>
                  ) : (
                    batchRows.map((b) => (
                      <tr key={b.id} className="border-b border-gray-100">
                        <td className="py-2 pr-2 whitespace-nowrap">{new Date(b.received_at).toLocaleString("zh-CN")}</td>
                        <td className="py-2 pr-2">
                          {b.qty_remaining} / {b.qty_initial}
                        </td>
                        <td className="py-2 pr-2">¥{Number(b.unit_cost).toFixed(2)}</td>
                        <td className="py-2 text-gray-600">{b.note ?? "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
            <p className="mt-3 text-xs text-gray-500">出库时按上表从上到下的顺序扣减剩余数量（FIFO）。</p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setBatchModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {memberPriceModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">会员价</h3>
            <p className="mt-1 text-sm text-gray-600">{memberPriceModal.style}</p>
            <p className="text-xs text-gray-500">零售价 ¥{Number(memberPriceModal.sale_price).toFixed(2)}</p>
            <label className="mt-3 block text-sm">
              会员价（留空或 0 表示未设置）
              <input
                type="number"
                min={0}
                step="0.01"
                value={memberPriceInput}
                onChange={(e) => setMemberPriceInput(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setMemberPriceModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void saveMemberSalePrice()}
                className="rounded-lg bg-[#ff6b00] px-3 py-2 text-sm text-white"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
