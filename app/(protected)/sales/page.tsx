"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { groupSearchResultsByProductCode } from "@/lib/product-code-aggregate";
import { consumeFifoBatches, addReturnBatch } from "@/lib/fifo-batches";
import { printProductBarcodes } from "@/lib/barcode-print";
import { ProductThumb } from "@/components/sales/ProductThumb";
import { SalesSizePickerModal, type SizePickerItem } from "@/components/sales/SalesSizePickerModal";

const STAFF_STORAGE_KEY = "voiceila_sales_staff_name";
const POINTS_PER_YUAN = 1;

type InventoryRow = {
  id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  sale_price: number;
  member_sale_price: number | null;
  current_stock: number;
};

type OrderLine = {
  rowId: string;
  inventory_item_id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  stock: number;
  quantity: number;
  unit_price: number;
  discount_percent: number;
};

type MemberRow = {
  id: string;
  member_no: string;
  name: string | null;
  phone: string | null;
  points_balance: number;
  balance: number;
};

type RoundingPreset = "none" | "round_yuan" | "floor_yuan" | "ceil_yuan";

function applyReceivableRounding(amount: number, preset: RoundingPreset): number {
  const x = Math.max(0, Math.round(amount * 100) / 100);
  if (preset === "none") return x;
  if (preset === "round_yuan") return Math.round(x);
  if (preset === "floor_yuan") return Math.floor(x + 1e-6);
  if (preset === "ceil_yuan") return Math.ceil(x - 1e-6);
  return x;
}

type SalesDraftPayload = {
  lines: OrderLine[];
  customerType: "walk_in" | "member";
  memberId: string | null;
  memberSearch: string;
  pointsToUse: number;
  couponCode: string;
  appliedCoupon: { id: string; discount_type: string; discount_value: number } | null;
  salesMode: "retail" | "wholesale";
  salesStaff: string;
  paidCash: number;
  paidAlipay: number;
  paidWechat: number;
  paidCard: number;
  roundingPreset: RoundingPreset;
  balanceToUse: number;
};

function lineSubtotal(line: OrderLine) {
  const rate = 1 - Math.min(100, Math.max(0, line.discount_percent)) / 100;
  return Math.round(line.quantity * line.unit_price * rate * 100) / 100;
}

function generateOrderNo(prefix: string) {
  return `${prefix}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export default function SalesPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { storeId, storeName } = useCurrentStore();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const [lines, setLines] = useState<OrderLine[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<InventoryRow[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchingImage, setSearchingImage] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [refundExpanded, setRefundExpanded] = useState(false);
  const [roleKey, setRoleKey] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const imageSearchRef = useRef<HTMLInputElement>(null);
  const searchDebounceRef = useRef<number | null>(null);

  const [customerType, setCustomerType] = useState<"walk_in" | "member">("walk_in");
  const [memberSearch, setMemberSearch] = useState("");
  const [member, setMember] = useState<MemberRow | null>(null);
  const memberRef = useRef<MemberRow | null>(null);
  memberRef.current = member;
  const customerTypeRef = useRef(customerType);
  customerTypeRef.current = customerType;
  const [pointsToUse, setPointsToUse] = useState(0);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    id: string;
    discount_type: string;
    discount_value: number;
  } | null>(null);

  const [salesMode, setSalesMode] = useState<"retail" | "wholesale">("retail");
  const [salesStaff, setSalesStaff] = useState(() => {
    if (typeof window === "undefined") return "店员";
    return localStorage.getItem(STAFF_STORAGE_KEY) ?? "店员";
  });

  const [paidCash, setPaidCash] = useState(0);
  const [paidAlipay, setPaidAlipay] = useState(0);
  const [paidWechat, setPaidWechat] = useState(0);
  const [paidCard, setPaidCard] = useState(0);
  const [roundingPreset, setRoundingPreset] = useState<RoundingPreset>("none");
  const [balanceToUse, setBalanceToUse] = useState(0);
  const [draftNameInput, setDraftNameInput] = useState("");
  const [draftsList, setDraftsList] = useState<{ id: string; draft_name: string; updated_at: string }[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [printJob, setPrintJob] = useState<null | {
    orderNo: string;
    storeName: string;
    createdAt: string;
    staff: string;
    lines: { style: string; code: string; qty: number; price: number; lineTotal: number }[];
    subtotal: number;
    couponDiscount: number;
    pointsDeduct: number;
    receivableRaw: number;
    roundingDelta: number;
    receivableRounded: number;
    balanceDeduct: number;
    paidCash: number;
    paidAlipay: number;
    paidWechat: number;
    paidCard: number;
    total: number;
    memberName?: string | null;
  }>(null);

  const [sizePickerOpen, setSizePickerOpen] = useState(false);
  const [sizePickerCode, setSizePickerCode] = useState("");

  const openSizePicker = useCallback((productCode: string) => {
    if (!productCode.trim()) return;
    setSizePickerCode(productCode.trim());
    setSizePickerOpen(true);
  }, []);

  const linesRef = useRef(lines);
  linesRef.current = lines;
  const addProductRowRef = useRef<(row: InventoryRow) => Promise<void>>(async () => {});

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const scanRafRef = useRef<number | null>(null);
  const cameraActiveRef = useRef(false);

  const [copyOpen, setCopyOpen] = useState(false);
  const [copyOrders, setCopyOrders] = useState<
    { id: string; order_no: string; created_at: string; total_amount: number; sales_staff: string | null }[]
  >([]);
  const [perfDays, setPerfDays] = useState(30);
  const [perfRows, setPerfRows] = useState<{ name: string; amount: number; orders: number; qty: number }[]>([]);
  const [perfOpen, setPerfOpen] = useState(false);

  const [refundOrderNo, setRefundOrderNo] = useState("");
  const [refundOriginalId, setRefundOriginalId] = useState<string | null>(null);
  const [refundLines, setRefundLines] = useState<
    {
      id: string;
      style: string;
      product_code: string;
      color: string;
      size: string;
      maxQty: number;
      returnQty: number;
      unit_price: number;
      discount_percent: number;
      inventory_item_id: string | null;
    }[]
  >([]);

  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + lineSubtotal(l), 0),
    [lines]
  );

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (appliedCoupon.discount_type === "percent") {
      return Math.round(subtotal * (appliedCoupon.discount_value / 100) * 100) / 100;
    }
    return Math.min(appliedCoupon.discount_value, subtotal);
  }, [appliedCoupon, subtotal]);

  const afterCoupon = Math.max(0, subtotal - couponDiscount);
  const maxPointsValue = member ? Math.min(member.points_balance * POINTS_PER_YUAN, afterCoupon) : 0;
  const pointsDeductAmount = member
    ? Math.min(pointsToUse * POINTS_PER_YUAN, afterCoupon, maxPointsValue)
    : 0;
  /** 优惠与积分抵扣后、抹零/凑整前的应收 */
  const receivableRaw = Math.max(0, Math.round((afterCoupon - pointsDeductAmount) * 100) / 100);
  const receivableRounded = Math.max(
    0,
    Math.round(applyReceivableRounding(receivableRaw, roundingPreset) * 100) / 100
  );
  const roundingDelta = Math.round((receivableRounded - receivableRaw) * 100) / 100;
  const maxBalanceUse =
    member && customerType === "member"
      ? Math.min(Math.max(0, Number(member.balance) || 0), receivableRounded)
      : 0;
  const effectiveBalanceUse = Math.max(0, Math.min(balanceToUse, maxBalanceUse));
  const paidSum = paidCash + paidAlipay + paidWechat + paidCard;
  /** 渠道实付 + 余额抵扣 */
  const actualPaidTotal = Math.round((paidSum + effectiveBalanceUse) * 100) / 100;
  const paidDiff = Math.round((actualPaidTotal - receivableRounded) * 100) / 100;
  const changeAmount = paidDiff > 0.009 ? paidDiff : 0;

  const canSeeStaffPerf = roleKey !== "staff";

  useEffect(() => {
    fetch("/api/auth/session-context", { credentials: "include" })
      .then((r) => r.json())
      .then((j: { roleKey?: string }) => setRoleKey(j.roleKey ?? null))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    const q = searchInput.trim();
    if (q.length < 2 || !storeId) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      void (async () => {
        const res = await fetch(
          `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(q)}&inStock=1`,
          { credentials: "include" }
        );
        const j = (await res.json()) as { ok?: boolean; items?: InventoryRow[] };
        setSearchResults((j.items ?? []) as InventoryRow[]);
        setSearchOpen(true);
      })();
    }, 220);
    return () => {
      if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    };
  }, [searchInput, storeId, supabase]);

  const groupedSearchResults = useMemo(() => groupSearchResultsByProductCode(searchResults), [searchResults]);

  useEffect(() => {
    queueMicrotask(() => {
      if (customerType !== "member" || !member) {
        setBalanceToUse(0);
        return;
      }
      const cap = Math.min(Math.max(0, Number(member.balance) || 0), receivableRounded);
      setBalanceToUse((b) => Math.min(Math.max(0, b), cap));
    });
  }, [customerType, member, receivableRounded]);

  function updateLine(rowId: string, patch: Partial<OrderLine>) {
    setLines((prev) =>
      prev.map((l) => (l.rowId === rowId ? { ...l, ...patch } : l))
    );
  }

  function removeLine(rowId: string) {
    setLines((prev) => prev.filter((l) => l.rowId !== rowId));
  }

  const lookupByBarcode = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!trimmed || !storeId) return;
      setMessage("");
      setSearchOpen(false);

      const res = await fetch(
        `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(trimmed)}&inStock=1`,
        { credentials: "include" }
      );
      const j = (await res.json()) as { ok?: boolean; items?: InventoryRow[] };
      const rows = j.items ?? [];

      if (rows.length === 0) {
        setMessage(`未找到条码/货号「${trimmed}」对应商品`);
        return;
      }
      const productCode = rows[0].product_code;
      openSizePicker(productCode);
      setSearchInput("");
    },
    [storeId, openSizePicker]
  );

  async function addProductRow(row: InventoryRow) {
    const { data: inv, error: invErr } = await supabase
      .from("inventory_items")
      .select("current_stock,sale_price,member_sale_price")
      .eq("id", row.id)
      .single();
    if (invErr || !inv) {
      setMessage(`无法校验库存：${invErr?.message ?? "无记录"}`);
      return;
    }
    const liveStock = Number((inv as { current_stock: number }).current_stock);
    const enriched: InventoryRow = {
      ...row,
      current_stock: liveStock,
      sale_price: Number((inv as { sale_price: number }).sale_price) || row.sale_price,
      member_sale_price:
        (inv as { member_sale_price: number | null }).member_sale_price ?? row.member_sale_price,
    };
    if (liveStock <= 0) {
      setMessage(`「${row.style}」库存为 0，无法开单`);
      return;
    }
    const m = memberRef.current;
    const ct = customerTypeRef.current;
    let price = Number(enriched.sale_price) || 0;
    if (ct === "member" && m) {
      const mp = enriched.member_sale_price != null ? Number(enriched.member_sale_price) : null;
      if (mp != null && mp > 0) price = mp;
    }
    let blocked = false;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.inventory_item_id === enriched.id);
      if (idx >= 0) {
        const l = prev[idx];
        const nq = l.quantity + 1;
        if (nq > liveStock) {
          blocked = true;
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...l, quantity: nq, stock: liveStock };
        return next;
      }
      return [
        ...prev,
        {
          rowId: crypto.randomUUID(),
          inventory_item_id: enriched.id,
          product_code: enriched.product_code,
          style: enriched.style,
          color: enriched.color,
          size: enriched.size,
          stock: liveStock,
          quantity: 1,
          unit_price: price,
          discount_percent: 0,
        },
      ];
    });
    if (blocked) {
      setMessage(`「${row.style}」库存不足（当前 ${liveStock}），已拦截超卖`);
      return;
    }
    setMessage(`已添加：${row.style} ${row.color} ${row.size}`);
    setSearchOpen(false);
    setSearchInput("");
    searchRef.current?.focus();
  }
  addProductRowRef.current = addProductRow;

  async function addLinesFromPicker(selections: { item: SizePickerItem; quantity: number }[]) {
    for (const { item, quantity } of selections) {
      for (let i = 0; i < quantity; i++) {
        await addProductRow({
          id: item.id,
          product_code: item.product_code,
          style: item.style,
          color: item.color,
          size: item.size,
          sale_price: item.sale_price,
          member_sale_price: item.member_sale_price,
          current_stock: item.current_stock,
        });
      }
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      setSearchOpen(false);
      void lookupByBarcode(searchInput);
    }
    if (e.key === "Escape") setSearchOpen(false);
  }

  async function searchByImage(file: File) {
    if (!storeId) return;
    setSearchingImage(true);
    setMessage("");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("storeId", storeId);
      body.append("source", "sales");
      const res = await fetch("/api/ocr-tag", { method: "POST", body });
      const j = (await res.json()) as {
        ok?: boolean;
        data?: { sku?: string; name?: string; barcode?: string };
        error?: string;
      };
      if (!res.ok || !j.ok || !j.data) {
        setMessage(j.error ?? "识图失败");
        return;
      }
      const sku = String(j.data.sku ?? "").trim();
      const barcode = String(j.data.barcode ?? "").trim();
      const lookup = barcode || sku;
      if (lookup) {
        const searchRes = await fetch(
          `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(lookup)}&inStock=1`,
          { credentials: "include" }
        );
        const sj = (await searchRes.json()) as { items?: InventoryRow[] };
        if ((sj.items ?? []).length > 0) {
          openSizePicker(sj.items![0].product_code);
          setMessage(`识图匹配货号 ${sj.items![0].product_code}`);
          return;
        }
      }
      const name = String(j.data.name ?? "").trim();
      const term = name || sku || barcode;
      if (!term) {
        setMessage("未识别到可匹配的商品信息");
        return;
      }
      setSearchInput(term);
      setMessage(`识图完成，已填入「${term}」请点选商品`);
    } finally {
      setSearchingImage(false);
    }
  }

  async function loadMember() {
    setMessage("");
    if (!storeId || !memberSearch.trim()) {
      setMessage("请输入或扫描会员编号");
      return;
    }
    const { data, error } = await supabase
      .from("members")
      .select("id,member_no,name,phone,points_balance,balance")
      .eq("store_id", storeId)
      .eq("member_no", memberSearch.trim())
      .maybeSingle();
    if (error) {
      setMessage(`查询会员失败：${error.message}`);
      return;
    }
    if (!data) {
      setMember(null);
      setMessage("未找到该会员");
      return;
    }
    const row = data as MemberRow;
    setMember(row);
    setMessage(`已加载会员：${row.name ?? row.member_no}`);
    const cur = linesRef.current;
    if (cur.length === 0) return;
    const ids = cur.map((l) => l.inventory_item_id);
    const { data: invs } = await supabase
      .from("inventory_items")
      .select("id,member_sale_price,sale_price")
      .in("id", ids);
    const map = Object.fromEntries(
      (invs ?? []).map((r: { id: string; member_sale_price: number | null; sale_price: number }) => [r.id, r])
    );
    setLines((prev) =>
      prev.map((l) => {
        const inv = map[l.inventory_item_id] as
          | { member_sale_price: number | null; sale_price: number }
          | undefined;
        if (!inv) return l;
        const mp = inv.member_sale_price != null ? Number(inv.member_sale_price) : null;
        const useMember = mp != null && mp > 0;
        const np = useMember ? mp : Number(inv.sale_price) || l.unit_price;
        return { ...l, unit_price: np };
      })
    );
  }

  async function applyCoupon() {
    setMessage("");
    if (!storeId || !couponCode.trim()) {
      setMessage("请输入优惠券码");
      return;
    }
    const { data, error } = await supabase
      .from("coupons")
      .select("id,discount_type,discount_value,max_uses,used_count,active")
      .eq("store_id", storeId)
      .eq("code", couponCode.trim())
      .maybeSingle();
    if (error || !data) {
      setAppliedCoupon(null);
      setMessage("优惠券无效或不存在");
      return;
    }
    const c = data as {
      id: string;
      discount_type: string;
      discount_value: number;
      max_uses: number | null;
      used_count: number;
      active: boolean;
    };
    if (!c.active) {
      setMessage("优惠券已停用");
      return;
    }
    if (c.max_uses != null && c.used_count >= c.max_uses) {
      setMessage("优惠券已用完");
      return;
    }
    setAppliedCoupon({
      id: c.id,
      discount_type: c.discount_type,
      discount_value: Number(c.discount_value),
    });
    setMessage("优惠券已应用");
  }

  function persistStaff(name: string) {
    setSalesStaff(name);
    if (typeof window !== "undefined") localStorage.setItem(STAFF_STORAGE_KEY, name);
  }

  const loadDraftsList = useCallback(async () => {
    if (!storeId) return;
    const { data } = await supabase
      .from("sales_drafts")
      .select("id,draft_name,updated_at")
      .eq("store_id", storeId)
      .order("updated_at", { ascending: false })
      .limit(30);
    setDraftsList((data as { id: string; draft_name: string; updated_at: string }[]) ?? []);
  }, [storeId, supabase]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadDraftsList();
    });
  }, [loadDraftsList]);

  async function hangOrder() {
    if (!storeId) {
      setMessage("请先选择门店");
      return;
    }
    if (lines.length === 0) {
      setMessage("无商品，无法挂单");
      return;
    }
    const payload: SalesDraftPayload = {
      lines,
      customerType,
      memberId: member?.id ?? null,
      memberSearch,
      pointsToUse,
      couponCode,
      appliedCoupon,
      salesMode,
      salesStaff,
      paidCash,
      paidAlipay,
      paidWechat,
      paidCard,
      roundingPreset,
      balanceToUse,
    };
    const name = draftNameInput.trim() || `挂单 ${new Date().toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
    const { error } = await supabase.from("sales_drafts").insert({
      store_id: storeId,
      draft_name: name,
      payload: payload as unknown as Record<string, unknown>,
    });
    if (error) {
      setMessage(`挂单失败：${error.message}（请确认已执行 postgres/voiceila-init.sql 且含 sales_drafts 表）`);
      return;
    }
    setLines([]);
    setPointsToUse(0);
    setAppliedCoupon(null);
    setCouponCode("");
    setPaidCash(0);
    setPaidAlipay(0);
    setPaidWechat(0);
    setPaidCard(0);
    setRoundingPreset("none");
    setBalanceToUse(0);
    setDraftNameInput("");
    setMessage("挂单成功");
    void loadDraftsList();
  }

  async function takeDraft(id: string) {
    if (!storeId) return;
    const { data, error } = await supabase.from("sales_drafts").select("payload").eq("id", id).maybeSingle();
    if (error || !data?.payload) {
      setMessage("读取挂单失败");
      return;
    }
    const p = data.payload as unknown as SalesDraftPayload;
    setLines(
      p.lines.map((l) => ({
        ...l,
        rowId: crypto.randomUUID(),
      }))
    );
    setCustomerType(p.customerType);
    setMemberSearch(p.memberSearch);
    setPointsToUse(p.pointsToUse);
    setCouponCode(p.couponCode);
    setAppliedCoupon(p.appliedCoupon);
    setSalesMode(p.salesMode);
    persistStaff(p.salesStaff);
    setPaidCash(p.paidCash);
    setPaidAlipay(p.paidAlipay);
    setPaidWechat(p.paidWechat);
    setPaidCard(p.paidCard);
    setRoundingPreset(p.roundingPreset ?? "none");
    setBalanceToUse(p.balanceToUse ?? 0);
    setMember(null);
    if (p.customerType === "member" && p.memberId) {
      const { data: m } = await supabase
        .from("members")
        .select("id,member_no,name,phone,points_balance,balance")
        .eq("id", p.memberId)
        .maybeSingle();
      if (m) setMember(m as MemberRow);
    }
    await supabase.from("sales_drafts").delete().eq("id", id);
    setMessage("已取单");
    setDraftsOpen(false);
    void loadDraftsList();
  }

  function printReceipt() {
    if (!printJob || typeof window === "undefined") return;
    const j = printJob;
    const rows = j.lines
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.style)}</td><td>${r.qty}</td><td>${r.price.toFixed(2)}</td><td>${r.lineTotal.toFixed(2)}</td></tr>`
      )
      .join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>小票</title>
      <style>
        body{font-family:system-ui,sans-serif;padding:8px;max-width:280px;margin:0 auto;font-size:12px;}
        h1{font-size:14px;text-align:center;margin:4px 0;}
        table{width:100%;border-collapse:collapse;} th,td{border-bottom:1px solid #eee;padding:4px 2px;text-align:left;}
        .muted{color:#666;font-size:11px;}
      </style></head><body>
      <h1>Voiceila进销存</h1>
      <p class="muted">${escapeHtml(j.storeName)}</p>
      <p class="muted">单号 ${escapeHtml(j.orderNo)} · ${escapeHtml(j.createdAt)}</p>
      <p class="muted">店员 ${escapeHtml(j.staff)}${j.memberName ? ` · 会员 ${escapeHtml(j.memberName)}` : ""}</p>
      <table><thead><tr><th>商品</th><th>数</th><th>单价</th><th>小计</th></tr></thead><tbody>${rows}</tbody></table>
      <p>小计 ¥${j.subtotal.toFixed(2)}</p>
      <p>优惠券 -¥${j.couponDiscount.toFixed(2)}</p>
      <p>积分抵扣 -¥${j.pointsDeduct.toFixed(2)}</p>
      <p>应收(抹零前) ¥${j.receivableRaw.toFixed(2)}${j.roundingDelta !== 0 ? ` · 抹零/凑整 ${j.roundingDelta >= 0 ? "+" : ""}${j.roundingDelta.toFixed(2)}` : ""}</p>
      <p><strong>应收 ¥${j.receivableRounded.toFixed(2)}</strong></p>
      ${j.balanceDeduct > 0 ? `<p>余额抵扣 ¥${j.balanceDeduct.toFixed(2)}</p>` : ""}
      <p>现金¥${j.paidCash.toFixed(2)} 支付宝¥${j.paidAlipay.toFixed(2)} 微信¥${j.paidWechat.toFixed(2)} 银行卡¥${j.paidCard.toFixed(2)}</p>
      <p><strong>合计实收 ¥${j.total.toFixed(2)}</strong></p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`;
    const w = window.open("", "_blank");
    if (!w) {
      setMessage("请允许浏览器弹窗以打印小票");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  function escapeHtml(s: string) {
    return s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  async function submitSale(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!storeId) {
      setMessage("请先选择门店");
      return;
    }
    if (lines.length === 0) {
      setMessage("请添加至少一件商品");
      return;
    }
    for (const l of lines) {
      if (l.quantity < 1 || !Number.isInteger(l.quantity)) {
        setMessage("商品数量须为正整数");
        return;
      }
      if (l.quantity > l.stock) {
        setMessage(`「${l.style}」行内库存快照不足（请重新扫码同步）`);
        return;
      }
    }
    const ids = [...new Set(lines.map((l) => l.inventory_item_id))];
    const { data: liveInv, error: liveErr } = await supabase
      .from("inventory_items")
      .select("id,current_stock")
      .in("id", ids);
    if (liveErr || !liveInv?.length) {
      setMessage(`库存校验失败：${liveErr?.message ?? "无数据"}`);
      return;
    }
    const stockMap = Object.fromEntries(
      (liveInv as { id: string; current_stock: number }[]).map((r) => [r.id, Number(r.current_stock)])
    );
    for (const l of lines) {
      const cur = stockMap[l.inventory_item_id];
      if (cur === undefined || l.quantity > cur) {
        setMessage(`「${l.style}」库存超卖拦截：需要 ${l.quantity}，实时库存 ${cur ?? 0}`);
        return;
      }
    }

    setLoading(true);
    const orderNo = generateOrderNo("S");
    const orderStoreName = storeName || "";
    const { data: orderRow, error: orderErr } = await supabase
      .from("sales_orders")
      .insert({
        store_id: storeId,
        order_no: orderNo,
        customer_type: customerType,
        member_id: customerType === "member" ? member?.id ?? null : null,
        sales_mode: salesMode,
        sales_staff: salesStaff || "店员",
        subtotal,
        points_used: pointsToUse,
        points_deduct_amount: pointsDeductAmount,
        coupon_id: appliedCoupon?.id ?? null,
        coupon_discount: couponDiscount,
        total_amount: actualPaidTotal,
        balance_deduct_amount: effectiveBalanceUse,
        rounding_delta: roundingDelta,
        receivable_raw: receivableRaw,
        paid_cash: paidCash,
        paid_alipay: paidAlipay,
        paid_wechat: paidWechat,
        paid_card: paidCard,
        order_kind: "sale",
        ref_order_id: null,
        status: "completed",
      })
      .select("id")
      .single();

    if (orderErr || !orderRow) {
      setLoading(false);
      setMessage(`开单失败：${orderErr?.message ?? "未知错误"}`);
      return;
    }

    const orderId = (orderRow as { id: string }).id;

    const itemRows = lines.map((l) => ({
      store_id: storeId,
      order_id: orderId,
      inventory_item_id: l.inventory_item_id,
      product_code: l.product_code,
      style: l.style,
      color: l.color,
      size: l.size,
      quantity: l.quantity,
      unit_price: l.unit_price,
      discount_percent: l.discount_percent,
      line_total: lineSubtotal(l),
    }));

    const { error: itemsErr } = await supabase.from("sales_order_items").insert(itemRows);
    if (itemsErr) {
      setLoading(false);
      setMessage(`保存明细失败：${itemsErr.message}`);
      return;
    }

    for (const l of lines) {
      const { data: inv, error: invErr } = await supabase
        .from("inventory_items")
        .select("current_stock")
        .eq("id", l.inventory_item_id)
        .single();
      if (invErr || !inv) {
        setLoading(false);
        setMessage(`扣减库存失败：${invErr?.message ?? "无库存记录"}`);
        return;
      }
      const cur = Number((inv as { current_stock: number }).current_stock);
      const next = cur - l.quantity;
      if (next < 0) {
        setLoading(false);
        setMessage(`「${l.style}」并发扣减导致库存为负，已中止（请人工核对库存）`);
        return;
      }
      const nowIso = new Date().toISOString();
      const { error: upErr } = await supabase
        .from("inventory_items")
        .update({ current_stock: next, updated_at: nowIso, last_sale_at: nowIso })
        .eq("id", l.inventory_item_id);
      if (upErr) {
        setLoading(false);
        setMessage(`扣减库存失败：${upErr.message}`);
        return;
      }
      const fifo = await consumeFifoBatches(supabase, l.inventory_item_id, l.quantity);
      if (!fifo.ok) {
        setLoading(false);
        setMessage(`批次扣减失败：${fifo.error ?? ""}`);
        return;
      }
    }

    if (member && customerType === "member" && effectiveBalanceUse > 0) {
      const nb = Math.round((Number(member.balance) - effectiveBalanceUse) * 100) / 100;
      if (nb < -0.01) {
        setLoading(false);
        setMessage("会员余额不足");
        return;
      }
      const { error: be } = await supabase.from("members").update({ balance: nb }).eq("id", member.id);
      if (be) {
        setLoading(false);
        setMessage(`扣减余额失败：${be.message}`);
        return;
      }
      await supabase.from("member_transactions").insert({
        store_id: storeId,
        member_id: member.id,
        txn_type: "balance_sub",
        points_delta: 0,
        amount_delta: -effectiveBalanceUse,
        related_order_id: orderId,
        note: `订单${orderNo} 余额抵扣`,
      });
    }

    if (member && pointsToUse > 0) {
      const newPoints = member.points_balance - pointsToUse;
      const { error: ptErr } = await supabase
        .from("members")
        .update({ points_balance: newPoints })
        .eq("id", member.id);
      if (ptErr) {
        setLoading(false);
        setMessage(`扣减积分失败：${ptErr.message}`);
        return;
      }
      await supabase.from("member_transactions").insert({
        store_id: storeId,
        member_id: member.id,
        txn_type: "points_sub",
        points_delta: -pointsToUse,
        amount_delta: 0,
        related_order_id: orderId,
        note: `订单${orderNo} 积分抵扣`,
      });
    }

    if (member && customerType === "member") {
      await supabase.from("member_transactions").insert({
        store_id: storeId,
        member_id: member.id,
        txn_type: "consume",
        points_delta: 0,
        amount_delta: actualPaidTotal,
        related_order_id: orderId,
        note: `消费单 ${orderNo}`,
      });
      await supabase.from("members").update({ last_purchase_at: new Date().toISOString() }).eq("id", member.id);
    }

    if (appliedCoupon) {
      const { data: c } = await supabase
        .from("coupons")
        .select("used_count")
        .eq("id", appliedCoupon.id)
        .single();
      const uc = Number((c as { used_count?: number })?.used_count ?? 0);
      await supabase.from("coupons").update({ used_count: uc + 1 }).eq("id", appliedCoupon.id);
    }

    setPrintJob({
      orderNo,
      storeName,
      createdAt: new Date().toLocaleString("zh-CN"),
      staff: salesStaff || "店员",
      lines: lines.map((l) => ({
        style: `${l.style} ${l.color}/${l.size}`,
        code: l.product_code,
        qty: l.quantity,
        price: l.unit_price,
        lineTotal: lineSubtotal(l),
      })),
      subtotal,
      couponDiscount,
      pointsDeduct: pointsDeductAmount,
      receivableRaw,
      roundingDelta,
      receivableRounded,
      balanceDeduct: effectiveBalanceUse,
      paidCash,
      paidAlipay,
      paidWechat,
      paidCard,
      total: actualPaidTotal,
      memberName: member?.name ?? member?.member_no ?? null,
    });

    setLoading(false);
    setMessage(`开单成功，单号：${orderNo} · 可点击下方「打印小票」`);
    setLines([]);
    setPointsToUse(0);
    setAppliedCoupon(null);
    setCouponCode("");
    setPaidCash(0);
    setPaidAlipay(0);
    setPaidWechat(0);
    setPaidCard(0);
    setRoundingPreset("none");
    setBalanceToUse(0);
    if (member) {
      setMember({
        ...member,
        points_balance: member.points_balance - pointsToUse,
        balance: Math.round((Number(member.balance) - effectiveBalanceUse) * 100) / 100,
      });
    }
  }

  async function loadRefundOrder() {
    setMessage("");
    if (!storeId || !refundOrderNo.trim()) {
      setMessage("请输入原销售单号");
      return;
    }
    const { data: ord, error } = await supabase
      .from("sales_orders")
      .select("id,order_kind")
      .eq("store_id", storeId)
      .eq("order_no", refundOrderNo.trim())
      .maybeSingle();
    if (error || !ord) {
      setMessage("未找到该订单");
      setRefundLines([]);
      setRefundOriginalId(null);
      return;
    }
    if ((ord as { order_kind: string }).order_kind !== "sale") {
      setMessage("仅支持对销售单退货");
      return;
    }
    const oid = (ord as { id: string }).id;
    const { data: items, error: ie } = await supabase
      .from("sales_order_items")
      .select("id,quantity,style,product_code,color,size,unit_price,discount_percent,inventory_item_id")
      .eq("order_id", oid);
    if (ie || !items?.length) {
      setMessage("该订单无明细");
      return;
    }
    setRefundOriginalId(oid);
    type RefundLineSrc = {
      id: string;
      style: string;
      product_code: string;
      color: string;
      size: string;
      quantity: number;
      unit_price: number;
      discount_percent: number;
      inventory_item_id: string | null;
    };
    setRefundLines(
      (items as RefundLineSrc[]).map((it) => ({
        id: it.id,
        style: it.style,
        product_code: it.product_code,
        color: it.color,
        size: it.size,
        maxQty: it.quantity,
        returnQty: 0,
        unit_price: Number(it.unit_price),
        discount_percent: Number(it.discount_percent ?? 0),
        inventory_item_id: it.inventory_item_id ?? null,
      }))
    );
    setMessage("已加载原单，请填写退货数量后提交退货");
  }

  async function submitRefund(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!storeId || !refundOriginalId) {
      setMessage("请先加载原销售单");
      return;
    }
    const active = refundLines.filter((l) => l.returnQty > 0);
    if (active.length === 0) {
      setMessage("请至少填写一条退货数量");
      return;
    }
    for (const l of active) {
      if (l.returnQty > l.maxQty || l.returnQty < 1 || !Number.isInteger(l.returnQty)) {
        setMessage("退货数量不合法");
        return;
      }
    }

    setLoading(true);
    const orderNo = generateOrderNo("R");
    let refundTotal = 0;
    const itemPayload = active.map((l) => {
      const linePortion =
        Math.round(l.returnQty * l.unit_price * (1 - Math.min(100, l.discount_percent) / 100) * 100) / 100;
      refundTotal += linePortion;
      return {
        store_id: storeId,
        order_id: "",
        inventory_item_id: l.inventory_item_id,
        product_code: l.product_code,
        style: l.style,
        color: l.color,
        size: l.size,
        quantity: l.returnQty,
        unit_price: l.unit_price,
        discount_percent: l.discount_percent,
        line_total: linePortion,
      };
    });

    const { data: orderRow, error: orderErr } = await supabase
      .from("sales_orders")
      .insert({
        store_id: storeId,
        order_no: orderNo,
        customer_type: "walk_in",
        member_id: null,
        sales_mode: "retail",
        sales_staff: salesStaff || "店员",
        subtotal: refundTotal,
        points_used: 0,
        points_deduct_amount: 0,
        coupon_id: null,
        coupon_discount: 0,
        total_amount: refundTotal,
        paid_cash: refundTotal,
        paid_alipay: 0,
        paid_wechat: 0,
        paid_card: 0,
        order_kind: "refund",
        ref_order_id: refundOriginalId,
        status: "completed",
      })
      .select("id")
      .single();

    if (orderErr || !orderRow) {
      setLoading(false);
      setMessage(`退货单创建失败：${orderErr?.message ?? ""}`);
      return;
    }
    const newOrderId = (orderRow as { id: string }).id;

    const { error: itemsErr } = await supabase.from("sales_order_items").insert(
      itemPayload.map((row) => ({
        ...row,
        order_id: newOrderId,
      }))
    );
    if (itemsErr) {
      setLoading(false);
      setMessage(`退货明细失败：${itemsErr.message}`);
      return;
    }

    for (const l of active) {
      if (!l.inventory_item_id) continue;
      const { data: inv } = await supabase
        .from("inventory_items")
        .select("current_stock,cost_price")
        .eq("id", l.inventory_item_id)
        .single();
      const cur = Number((inv as { current_stock?: number })?.current_stock ?? 0);
      const cost = Number((inv as { cost_price?: number })?.cost_price ?? 0);
      await supabase
        .from("inventory_items")
        .update({ current_stock: cur + l.returnQty })
        .eq("id", l.inventory_item_id);
      await addReturnBatch(supabase, storeId!, l.inventory_item_id, l.returnQty, cost, `退货入库 ${orderNo}`);
    }

    setLoading(false);
    setMessage(`退货成功，退款单号：${orderNo}，已回补库存`);
    setRefundOrderNo("");
    setRefundOriginalId(null);
    setRefundLines([]);
  }

  useEffect(() => {
    return () => {
      if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const refreshCartStocks = useCallback(async () => {
    const cur = linesRef.current;
    if (!storeId || cur.length === 0) {
      setMessage(cur.length === 0 ? "当前购物车无商品" : "请先选择门店");
      return;
    }
    const ids = [...new Set(cur.map((l) => l.inventory_item_id))];
    const { data, error } = await supabase
      .from("inventory_items")
      .select("id,current_stock,sale_price,member_sale_price")
      .in("id", ids);
    if (error) {
      setMessage(`刷新失败：${error.message}`);
      return;
    }
    const map = Object.fromEntries(
      (data ?? []).map((r: { id: string; current_stock: number; sale_price: number; member_sale_price: number | null }) => [
        r.id,
        r,
      ])
    );
    setLines((prev) =>
      prev.map((l) => {
        const inv = map[l.inventory_item_id] as
          | { current_stock: number; sale_price: number; member_sale_price: number | null }
          | undefined;
        if (!inv) return l;
        const st = Number(inv.current_stock);
        return {
          ...l,
          stock: st,
          quantity: Math.min(l.quantity, Math.max(1, st)),
        };
      })
    );
    setMessage("已刷新购物车行内库存（F5）");
  }, [storeId, supabase]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName?.toLowerCase();
      const inField = tag === "input" || tag === "textarea" || tag === "select";
      if (e.key === "F5") {
        e.preventDefault();
        void refreshCartStocks();
        return;
      }
      if (e.key === "Enter" && !inField && searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refreshCartStocks]);

  async function openCopyOrderModal() {
    if (!storeId) {
      setMessage("请先选择门店");
      return;
    }
    const { data, error } = await supabase
      .from("sales_orders")
      .select("id,order_no,created_at,total_amount,sales_staff")
      .eq("store_id", storeId)
      .eq("order_kind", "sale")
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) {
      setMessage(`加载历史单失败：${error.message}`);
      return;
    }
    setCopyOrders((data ?? []) as typeof copyOrders);
    setCopyOpen(true);
  }

  async function applyCopyFromOrder(orderId: string) {
    if (!storeId) return;
    const { data: items, error } = await supabase.from("sales_order_items").select("*").eq("order_id", orderId);
    if (error || !items?.length) {
      setMessage("该单无明细");
      return;
    }
    const appended: OrderLine[] = [];
    for (const it of items as {
      inventory_item_id: string | null;
      product_code: string;
      style: string;
      color: string;
      size: string;
      quantity: number;
      unit_price: number;
      discount_percent: number;
    }[]) {
      if (!it.inventory_item_id) continue;
      const { data: row } = await supabase
        .from("inventory_items")
        .select("id,product_code,style,color,size,sale_price,member_sale_price,current_stock")
        .eq("id", it.inventory_item_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (!row) continue;
      const r = row as InventoryRow;
      if (r.current_stock <= 0) continue;
      const q = Math.min(Math.max(1, it.quantity), r.current_stock);
      const m = memberRef.current;
      const ct = customerTypeRef.current;
      let unit = Number(r.sale_price) || 0;
      if (ct === "member" && m) {
        const mp = r.member_sale_price != null ? Number(r.member_sale_price) : null;
        if (mp != null && mp > 0) unit = mp;
      }
      appended.push({
        rowId: crypto.randomUUID(),
        inventory_item_id: r.id,
        product_code: r.product_code,
        style: r.style,
        color: r.color,
        size: r.size,
        stock: r.current_stock,
        quantity: q,
        unit_price: unit,
        discount_percent: Math.min(100, Math.max(0, Number(it.discount_percent) || 0)),
      });
    }
    if (appended.length === 0) {
      setMessage("无法复制：明细中 SKU 在当前门店无库存或已下架");
      return;
    }
    setLines((prev) => [...prev, ...appended]);
    setCopyOpen(false);
    setMessage(`已合并 ${appended.length} 条明细到当前订单，请核对数量与价格`);
  }

  async function loadStaffPerformance() {
    if (!storeId) return;
    const since = new Date();
    since.setDate(since.getDate() - perfDays);
    const sinceIso = since.toISOString();
    const { data: ords, error } = await supabase
      .from("sales_orders")
      .select("id,sales_staff,total_amount")
      .eq("store_id", storeId)
      .eq("order_kind", "sale")
      .gte("created_at", sinceIso);
    if (error) {
      setMessage(error.message);
      return;
    }
    const list = (ords ?? []) as { id: string; sales_staff: string | null; total_amount: number }[];
    const orderIds = list.map((o) => o.id);
    const staffByOrder: Record<string, string> = {};
    list.forEach((o) => {
      staffByOrder[o.id] = o.sales_staff?.trim() || "未登记";
    });
    let qtyByOrder: Record<string, number> = {};
    if (orderIds.length) {
      const { data: lines } = await supabase.from("sales_order_items").select("order_id,quantity").in("order_id", orderIds);
      qtyByOrder = {};
      (lines ?? []).forEach((r: { order_id: string; quantity: number }) => {
        qtyByOrder[r.order_id] = (qtyByOrder[r.order_id] ?? 0) + r.quantity;
      });
    }
    const agg: Record<string, { amount: number; orders: number; qty: number }> = {};
    list.forEach((o) => {
      const k = staffByOrder[o.id];
      if (!agg[k]) agg[k] = { amount: 0, orders: 0, qty: 0 };
      agg[k].amount += Number(o.total_amount);
      agg[k].orders += 1;
      agg[k].qty += qtyByOrder[o.id] ?? 0;
    });
    setPerfRows(
      Object.entries(agg)
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.amount - a.amount)
    );
    setPerfOpen(true);
  }

  function printSkuBarcodes() {
    if (lines.length === 0) {
      setMessage("请先添加商品再打印条码");
      return;
    }
    const uniq = new Map<string, { code: string; title: string }>();
    lines.forEach((l) => {
      uniq.set(l.inventory_item_id, {
        code: l.product_code,
        title: `${l.style} ${l.color}/${l.size}`,
      });
    });
    printProductBarcodes([...uniq.values()], storeName);
  }

  async function startCameraScan() {
    if (!("BarcodeDetector" in window)) {
      setMessage("当前浏览器不支持摄像头条码识别，请使用扫码枪或手动输入条码");
      return;
    }
    setMessage("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      cameraActiveRef.current = true;
      type BarcodeDetectorClass = new (opts: { formats: string[] }) => {
        detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
      };
      const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
      if (!BD) {
        setMessage("当前浏览器不支持 BarcodeDetector");
        stopCameraScan();
        return;
      }
      const detector = new BD({
        formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code"],
      });
      const tick = async () => {
        if (!videoRef.current || !cameraActiveRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0) {
            const v = codes[0].rawValue;
            await lookupByBarcode(v);
            stopCameraScan();
            return;
          }
        } catch {
          /* ignore frame errors */
        }
        scanRafRef.current = requestAnimationFrame(tick);
      };
      scanRafRef.current = requestAnimationFrame(tick);
    } catch {
      setMessage("无法打开摄像头，请检查权限或使用手机浏览器重试");
    }
  }

  function stopCameraScan() {
    cameraActiveRef.current = false;
    if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
    scanRafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }

  return (
    <div className="flex min-h-[calc(100vh-10rem)] flex-col gap-4">
      <header>
        <h2 className="text-2xl font-bold text-gray-800">销售开单</h2>
        <p className="mt-1 text-sm text-gray-500">扫码或搜索添加商品</p>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <input
            ref={searchRef}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            onFocus={() => searchInput.trim().length >= 2 && setSearchOpen(true)}
            placeholder="搜索条码 / 款号 / 品名，或扫码枪直接扫"
            className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            autoComplete="off"
          />
          {searchOpen && groupedSearchResults.length > 0 ? (
            <ul className="absolute z-40 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
              {groupedSearchResults.map((g) => (
                <li key={g.productCode || g.style}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-indigo-50"
                    onClick={() => {
                      openSizePicker(g.productCode);
                      setSearchOpen(false);
                      setSearchInput("");
                    }}
                  >
                    <ProductThumb title={g.style} storeId={storeId} productCode={g.productCode} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{g.style}</p>
                      <p className="truncate text-xs text-gray-500">
                        {g.productCode} · {g.variantCount} 个规格 · 总库存 {g.totalStock}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-indigo-700">
                      ¥{g.samplePrice.toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <button
          type="button"
          title="摄像头扫码"
          onClick={() => (cameraOn ? stopCameraScan() : void startCameraScan())}
          className="rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm hover:bg-gray-50"
        >
          {cameraOn ? "关摄像头" : "📷"}
        </button>
        <button
          type="button"
          title="图片识图搜商品"
          disabled={searchingImage}
          onClick={() => imageSearchRef.current?.click()}
          className="rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm hover:bg-gray-50 disabled:opacity-50"
        >
          {searchingImage ? "…" : "🖼"}
        </button>
        <input
          ref={imageSearchRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void searchByImage(f);
          }}
        />
        <button
          type="button"
          onClick={() => void hangOrder()}
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          挂单
        </button>
        <button
          type="button"
          onClick={() => {
            setDraftsOpen((v) => !v);
            void loadDraftsList();
          }}
          className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium"
        >
          取单{draftsList.length ? ` (${draftsList.length})` : ""}
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700"
          >
            更多 ▾
          </button>
          {moreOpen ? (
            <div className="absolute right-0 z-50 mt-1 min-w-[11rem] rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                className="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
                onClick={() => {
                  setMoreOpen(false);
                  void openCopyOrderModal();
                }}
              >
                复制订单
              </button>
              <button
                type="button"
                className="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
                onClick={() => {
                  setMoreOpen(false);
                  printSkuBarcodes();
                }}
              >
                条码打印
              </button>
              {canSeeStaffPerf ? (
                <button
                  type="button"
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
                  onClick={() => {
                    setMoreOpen(false);
                    void loadStaffPerformance();
                  }}
                >
                  员工业绩
                </button>
              ) : null}
              {printJob ? (
                <button
                  type="button"
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
                  onClick={() => {
                    setMoreOpen(false);
                    printReceipt();
                  }}
                >
                  打印小票
                </button>
              ) : null}
              <div className="border-t border-gray-100 px-3 py-2">
                <label className="block text-xs text-gray-500">
                  销售方式
                  <select
                    value={salesMode}
                    onChange={(e) => setSalesMode(e.target.value as "retail" | "wholesale")}
                    className="mt-1 w-full rounded border px-2 py-1 text-sm"
                  >
                    <option value="retail">零售</option>
                    <option value="wholesale">批发</option>
                  </select>
                </label>
                <label className="mt-2 block text-xs text-gray-500">
                  店员
                  <input
                    value={salesStaff}
                    onChange={(e) => persistStaff(e.target.value)}
                    className="mt-1 w-full rounded border px-2 py-1 text-sm"
                  />
                </label>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <video
        ref={videoRef}
        className={`max-h-28 w-full max-w-xs rounded-lg border ${cameraOn ? "block" : "hidden"}`}
        playsInline
        muted
      />

      {draftsOpen ? (
        <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-sm">
          {draftsList.length === 0 ? (
            <p className="text-gray-500">暂无挂单</p>
          ) : (
            <ul className="space-y-1">
              {draftsList.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                  <span className="truncate">{d.draft_name}</span>
                  <button
                    type="button"
                    onClick={() => void takeDraft(d.id)}
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1 text-xs text-white"
                  >
                    取单
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {copyOpen ? (
        <div className="max-h-48 overflow-y-auto rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-sm">
          <div className="mb-2 flex justify-between">
            <span className="font-medium">复制历史单</span>
            <button type="button" onClick={() => setCopyOpen(false)} className="text-xs text-gray-500">
              关闭
            </button>
          </div>
          <ul className="space-y-1">
            {copyOrders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1.5">
                <span className="truncate text-xs">
                  {o.order_no} · ¥{Number(o.total_amount).toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => void applyCopyFromOrder(o.id)}
                  className="shrink-0 rounded bg-indigo-600 px-2 py-0.5 text-xs text-white"
                >
                  合并
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {perfOpen && canSeeStaffPerf ? (
        <div className="rounded-xl border border-green-100 bg-green-50/50 p-3 text-sm">
          <div className="mb-2 flex justify-between">
            <span className="font-medium">员工业绩</span>
            <button type="button" onClick={() => setPerfOpen(false)} className="text-xs">
              关闭
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-500">
                <th className="py-1 text-left">店员</th>
                <th>销售额</th>
                <th>单数</th>
              </tr>
            </thead>
            <tbody>
              {perfRows.map((r) => (
                <tr key={r.name} className="border-t border-green-100">
                  <td>{r.name}</td>
                  <td className="text-center">¥{r.amount.toFixed(2)}</td>
                  <td className="text-center">{r.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grid flex-1 gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-h-[280px] rounded-2xl border border-gray-100 bg-white p-2 shadow-sm">
          {lines.length === 0 ? (
            <p className="flex h-40 items-center justify-center text-sm text-gray-400">扫码或搜索添加商品</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b text-xs text-gray-400">
                    <th className="w-12 py-2 pl-1" />
                    <th className="py-2 text-left">商品</th>
                    <th className="w-20 py-2">数量</th>
                    <th className="w-24 py-2">单价</th>
                    <th className="w-20 py-2">小计</th>
                    <th className="w-10 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.rowId} className="border-b border-gray-50">
                      <td className="py-2 pl-1">
                        <ProductThumb title={l.style} subtitle={`${l.color}/${l.size}`} storeId={storeId} productCode={l.product_code} />
                      </td>
                      <td className="py-2 pr-2">
                        <p className="font-medium text-gray-900">{l.style}</p>
                        <p className="text-xs text-gray-500">
                          {l.product_code} · {l.color}/{l.size} · 库存{l.stock}
                        </p>
                      </td>
                      <td className="py-2">
                        <input
                          type="number"
                          min={1}
                          max={l.stock}
                          tabIndex={0}
                          value={l.quantity}
                          onChange={(e) => {
                            const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                            updateLine(l.rowId, { quantity: Math.min(v, l.stock) });
                          }}
                          className="w-16 rounded-lg border border-gray-200 px-2 py-1.5 text-center"
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          tabIndex={0}
                          value={l.unit_price}
                          onChange={(e) => updateLine(l.rowId, { unit_price: parseFloat(e.target.value) || 0 })}
                          className="w-20 rounded-lg border border-gray-200 px-2 py-1.5"
                        />
                      </td>
                      <td className="py-2 font-medium">¥{lineSubtotal(l).toFixed(2)}</td>
                      <td className="py-2">
                        <button type="button" onClick={() => removeLine(l.rowId)} className="text-gray-400 hover:text-red-600">
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setCustomerType("walk_in");
                setMember(null);
                setPointsToUse(0);
                setBalanceToUse(0);
              }}
              className={`flex-1 rounded-lg py-2 text-sm ${customerType === "walk_in" ? "bg-indigo-600 text-white" : "border border-gray-200"}`}
            >
              散客
            </button>
            <button
              type="button"
              onClick={() => setCustomerType("member")}
              className={`flex-1 rounded-lg py-2 text-sm ${customerType === "member" ? "bg-indigo-600 text-white" : "border border-gray-200"}`}
            >
              会员
            </button>
          </div>
          {customerType === "member" ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void loadMember())}
                  placeholder="会员编号"
                  className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
                <button type="button" onClick={() => void loadMember()} className="rounded-lg bg-gray-800 px-3 py-2 text-sm text-white">
                  加载
                </button>
              </div>
              {member ? (
                <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  {member.name ?? member.member_no} · 积分 {member.points_balance} · 余额 ¥
                  {Number(member.balance).toFixed(2)}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      max={member.points_balance}
                      value={pointsToUse}
                      onChange={(e) => setPointsToUse(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      placeholder="用积分"
                      className="rounded border px-2 py-1"
                    />
                    <input
                      type="number"
                      min={0}
                      max={maxBalanceUse}
                      step="0.01"
                      value={balanceToUse || ""}
                      onChange={(e) =>
                        setBalanceToUse(Math.max(0, Math.min(maxBalanceUse, parseFloat(e.target.value) || 0)))
                      }
                      placeholder="用余额"
                      className="rounded border px-2 py-1"
                    />
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="优惠券"
                      className="flex-1 rounded border px-2 py-1"
                    />
                    <button type="button" onClick={() => void applyCoupon()} className="rounded bg-indigo-100 px-2 py-1 text-indigo-800">
                      核销
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["none", "不抹零"],
                ["round_yuan", "四舍五入"],
                ["floor_yuan", "抹零"],
                ["ceil_yuan", "凑整"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRoundingPreset(id)}
                className={`rounded-lg px-2 py-1 text-xs ${roundingPreset === id ? "bg-indigo-600 text-white" : "border border-gray-200 text-gray-600"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["现金", paidCash, setPaidCash],
                ["微信", paidWechat, setPaidWechat],
                ["支付宝", paidAlipay, setPaidAlipay],
                ["刷卡", paidCard, setPaidCard],
              ] as const
            ).map(([label, val, setVal]) => (
              <label key={label} className="text-xs text-gray-500">
                {label}
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={val || ""}
                  onChange={(e) => setVal(parseFloat(e.target.value) || 0)}
                  className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm"
                />
              </label>
            ))}
          </div>
          <div className="space-y-1 border-t border-gray-100 pt-3 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>小计</span>
              <span>¥{subtotal.toFixed(2)}</span>
            </div>
            {couponDiscount > 0 || pointsDeductAmount > 0 ? (
              <div className="flex justify-between text-xs text-gray-500">
                <span>优惠/积分</span>
                <span>-¥{(couponDiscount + pointsDeductAmount).toFixed(2)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-semibold text-gray-900">
              <span>应收</span>
              <span>¥{receivableRounded.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-gray-700">
              <span>实收</span>
              <span>¥{actualPaidTotal.toFixed(2)}</span>
            </div>
            {changeAmount > 0 ? (
              <div className="flex justify-between text-emerald-700">
                <span>找零</span>
                <span>¥{changeAmount.toFixed(2)}</span>
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      <form onSubmit={submitSale} className="sticky bottom-0 z-10 -mx-2 bg-gradient-to-t from-indigo-50/90 to-transparent px-2 pb-2 pt-4">
        <button
          type="submit"
          disabled={loading || lines.length === 0}
          className="w-full rounded-2xl bg-indigo-600 py-4 text-base font-semibold text-white shadow-lg disabled:opacity-50"
        >
          {loading ? "提交中…" : "确认收款并出库"}
        </button>
      </form>

      <section className="rounded-xl border border-gray-100 bg-white">
        <button
          type="button"
          onClick={() => setRefundExpanded((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-gray-700"
        >
          退货退款
          <span className="text-gray-400">{refundExpanded ? "▴" : "▾"}</span>
        </button>
        {refundExpanded ? (
          <div className="border-t border-gray-100 px-4 pb-4 pt-2">
            <div className="flex gap-2">
              <input
                value={refundOrderNo}
                onChange={(e) => setRefundOrderNo(e.target.value)}
                placeholder="原销售单号"
                className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <button type="button" onClick={() => void loadRefundOrder()} className="rounded-lg bg-gray-800 px-3 py-2 text-sm text-white">
                加载
              </button>
            </div>
            {refundLines.length > 0 ? (
              <form onSubmit={submitRefund} className="mt-3 space-y-2">
                {refundLines.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">
                      {l.style} {l.color}/{l.size}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={l.maxQty}
                      value={l.returnQty || ""}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10) || 0;
                        setRefundLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, returnQty: v } : x)));
                      }}
                      className="w-16 rounded border px-2 py-1"
                    />
                  </div>
                ))}
                <button type="submit" disabled={loading} className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white">
                  提交退货
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </section>

      {message ? (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${message.includes("成功") ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}
        >
          {message}
        </p>
      ) : null}

      {storeId ? (
        <SalesSizePickerModal
          open={sizePickerOpen}
          storeId={storeId}
          productCode={sizePickerCode}
          onClose={() => setSizePickerOpen(false)}
          onConfirm={(selections) => void addLinesFromPicker(selections)}
        />
      ) : null}
    </div>
  );
}
