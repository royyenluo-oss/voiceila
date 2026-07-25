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
import { printProductBarcodes } from "@/lib/barcode-print";
import { buildReceiptPlainText, copyTextToClipboard } from "@/lib/sales/receipt-text";
import { ProductThumb } from "@/components/sales/ProductThumb";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { IconCameraScan, IconUploadImage } from "@/components/sales/SalesToolbarIcons";
import { SalesSizePickerModal, type SizePickerItem } from "@/components/sales/SalesSizePickerModal";
import { useSessionContext } from "@/components/auth/SessionContext";
import { useUiHint } from "@/lib/merchant/use-ui-hint";
import { useH5CameraScanner } from "@/hooks/useH5CameraScanner";
import { useRegisterH5SalesVoice } from "@/hooks/h5-voice/useRegisterH5SalesVoice";
import { prepareTagImageForOcr } from "@/lib/ocr-tag/prepare-tag-image";
import { isMobileH5Viewport, watchMobileH5Viewport } from "@/lib/merchant/is-mobile-h5";
import { SalesPageH5 } from "@/components/sales/h5/SalesPageH5";
import { BARCODE_SCAN_ERRORS, useBarcodeInput } from "@/hooks/useBarcodeInput";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { WechatMicropayModal } from "@/components/payment/WechatMicropayModal";
import { AlipayBarpayModal } from "@/components/payment/AlipayBarpayModal";
import "./sales-page.css";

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
  const { toast } = useVoiceilaToast();
  const { hintFocus, hintClick } = useUiHint();
  const assistant = useVoiceAssistantOptional();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const [lines, setLines] = useState<OrderLine[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<InventoryRow[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchingImage, setSearchingImage] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [refundExpanded, setRefundExpanded] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const checkoutFormRef = useRef<HTMLFormElement>(null);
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
  const [balanceToUse, setBalanceToUse] = useState(0);
  const [payToggles, setPayToggles] = useState({
    pay_cash_enabled: true,
    pay_wechat_enabled: true,
    pay_alipay_enabled: true,
    pay_card_enabled: true,
  });
  const [wechatMicropayActive, setWechatMicropayActive] = useState(false);
  const [alipayBarActive, setAlipayBarActive] = useState(false);
  const [wechatPaymentId, setWechatPaymentId] = useState<string | null>(null);
  const [alipayPaymentId, setAlipayPaymentId] = useState<string | null>(null);
  const [wechatPayOpen, setWechatPayOpen] = useState(false);
  const [alipayPayOpen, setAlipayPayOpen] = useState(false);
  const [wechatPayLoading, setWechatPayLoading] = useState(false);
  const [alipayPayLoading, setAlipayPayLoading] = useState(false);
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
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [searchMode, setSearchMode] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q?.trim()) {
      setSearchInput(q.trim());
      setSearchMode(true);
    }
  }, []);
  const [heldDraftQty, setHeldDraftQty] = useState(0);
  const [pendingScanQuery, setPendingScanQuery] = useState<string | null>(null);

  useEffect(() => watchMobileH5Viewport(setIsMobileH5), []);

  useEffect(() => {
    if (searchInput.trim().length >= 2) setSearchMode(true);
  }, [searchInput]);

  const openSizePicker = useCallback((productCode: string) => {
    if (!productCode.trim()) return;
    setSizePickerCode(productCode.trim());
    setSizePickerOpen(true);
  }, []);

  const linesRef = useRef(lines);
  linesRef.current = lines;
  const addProductRowRef = useRef<(row: InventoryRow, addQty?: number) => Promise<void>>(async () => {});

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
  /** 优惠与积分抵扣后的应收 */
  const receivableRaw = Math.max(0, Math.round((afterCoupon - pointsDeductAmount) * 100) / 100);
  const receivableRounded = receivableRaw;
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
  const wechatDue = Math.max(
    0,
    Math.round((receivableRounded - paidCash - paidAlipay - paidCard - effectiveBalanceUse - paidWechat) * 100) / 100
  );
  const alipayDue = Math.max(
    0,
    Math.round((receivableRounded - paidCash - paidWechat - paidCard - effectiveBalanceUse - paidAlipay) * 100) / 100
  );

  const { roleKey } = useSessionContext();
  const canSeeStaffPerf = roleKey !== "staff";

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [moreOpen]);

  useEffect(() => {
    if (!storeId) {
      setWechatMicropayActive(false);
      setAlipayBarActive(false);
      return;
    }
    void (async () => {
      try {
        const [statusRes, settingsRes] = await Promise.all([
          fetch(`/api/store/payment-config/status?storeId=${encodeURIComponent(storeId)}`, { credentials: "include" }),
          supabase.from("store_settings").select("pay_cash_enabled,pay_wechat_enabled,pay_alipay_enabled,pay_card_enabled").eq("store_id", storeId).maybeSingle(),
        ]);
        const statusJson = (await statusRes.json()) as { wechatMicropayActive?: boolean; alipayBarActive?: boolean; alipayPageActive?: boolean };
        setWechatMicropayActive(Boolean(statusJson.wechatMicropayActive));
        setAlipayBarActive(Boolean(statusJson.alipayBarActive ?? statusJson.alipayPageActive));
        const s = settingsRes.data as typeof payToggles | null;
        if (s) {
          setPayToggles({
            pay_cash_enabled: s.pay_cash_enabled ?? true,
            pay_wechat_enabled: s.pay_wechat_enabled ?? true,
            pay_alipay_enabled: s.pay_alipay_enabled ?? true,
            pay_card_enabled: s.pay_card_enabled ?? true,
          });
        }
      } catch {
        setWechatMicropayActive(false);
        setAlipayBarActive(false);
      }
    })();
  }, [storeId, supabase]);

  useEffect(() => {
    if (!wechatMicropayActive) {
      setWechatPaymentId(null);
    }
  }, [wechatMicropayActive, storeId]);

  useEffect(() => {
    if (!alipayBarActive) {
      setAlipayPaymentId(null);
    }
  }, [alipayBarActive, storeId]);

  async function handleAlipayBarPay(authCode: string) {
    if (!storeId) return;
    if (alipayDue <= 0) {
      setMessage("当前无需支付宝收款");
      return;
    }
    setAlipayPayLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/payment/alipay/bar-pay", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          authCode,
          amountYuan: alipayDue,
          description: `门店销售收款 ¥${alipayDue.toFixed(2)}`,
        }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        paymentId?: string;
        amountYuan?: number;
        error?: string;
      };
      if (!res.ok || !j.ok || !j.paymentId) {
        setMessage(j.error ?? "支付宝收款失败");
        return;
      }
      setAlipayPaymentId(j.paymentId);
      setPaidAlipay((prev) => Math.round((prev + (j.amountYuan ?? alipayDue)) * 100) / 100);
      setAlipayPayOpen(false);
      setMessage(`支付宝收款成功 ¥${(j.amountYuan ?? alipayDue).toFixed(2)}，可确认出库`);
      void assistant?.speakAction("支付宝收款成功", "actionSuccess");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "支付宝收款失败");
    } finally {
      setAlipayPayLoading(false);
    }
  }

  async function handleWechatMicropay(authCode: string) {
    if (!storeId) return;
    if (wechatDue <= 0) {
      setMessage("当前无需微信收款");
      return;
    }
    setWechatPayLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/payment/wechat/micropay", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          authCode,
          amountYuan: wechatDue,
          description: `门店销售收款 ¥${wechatDue.toFixed(2)}`,
        }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        paymentId?: string;
        amountYuan?: number;
        error?: string;
      };
      if (!res.ok || !j.ok || !j.paymentId) {
        setMessage(j.error ?? "微信收款失败");
        return;
      }
      setWechatPaymentId(j.paymentId);
      setPaidWechat((prev) => Math.round((prev + (j.amountYuan ?? wechatDue)) * 100) / 100);
      setWechatPayOpen(false);
      setMessage(`微信收款成功 ¥${(j.amountYuan ?? wechatDue).toFixed(2)}，可确认出库`);
      void assistant?.speakAction("微信收款成功", "actionSuccess");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "微信收款失败");
    } finally {
      setWechatPayLoading(false);
    }
  }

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
        setMessage(BARCODE_SCAN_ERRORS.notFound(trimmed));
        return;
      }
      const productCode = rows[0].product_code;
      setPendingScanQuery(trimmed);
      setSearchInput(trimmed);
      setSearchMode(true);
      openSizePicker(productCode);
    },
    [storeId, openSizePicker]
  );

  const barcodeScan = useBarcodeInput({ onScan: lookupByBarcode });

  const h5Camera = useH5CameraScanner({
    onBarcode: (code) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      setMessage("");
      setSearchInput(trimmed);
      setSearchMode(true);
      setSearchOpen(false);
      window.setTimeout(() => void lookupByBarcode(trimmed), 0);
    },
    onPhoto: (blob) => {
      void searchByImage(blob);
    },
    onError: (msg) => setMessage(msg),
  });

  useEffect(() => {
    if (barcodeScan.error) setMessage(barcodeScan.error);
  }, [barcodeScan.error]);

  async function addProductRow(row: InventoryRow, addQty = 1) {
    const qtyToAdd = Math.max(1, Math.min(99, Math.floor(addQty) || 1));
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
        const nq = l.quantity + qtyToAdd;
        if (nq > liveStock) {
          blocked = true;
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...l, quantity: nq, stock: liveStock };
        return next;
      }
      if (qtyToAdd > liveStock) {
        blocked = true;
        return prev;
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
          quantity: qtyToAdd,
          unit_price: price,
          discount_percent: 0,
        },
      ];
    });
    if (blocked) {
      setMessage(`「${row.style}」库存不足（当前 ${liveStock}），已拦截超卖`);
      return;
    }
    setMessage(`已添加：${row.style} ${row.color} ${row.size}${qtyToAdd > 1 ? ` ×${qtyToAdd}` : ""}`);
    void assistant?.speakAddProduct(row.style, row.color, row.size);
    setSearchOpen(false);
    setSearchInput("");
    setSearchMode(false);
    searchRef.current?.focus();
  }
  addProductRowRef.current = addProductRow;

  /** 对话助手直达加购：/dashboard?addId=&qty= */
  useEffect(() => {
    if (typeof window === "undefined" || !storeId) return;
    const params = new URLSearchParams(window.location.search);
    const addId = params.get("addId")?.trim();
    if (!addId) return;
    const qty = Math.max(1, Math.min(99, Number(params.get("qty")) || 1));
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("inventory_items")
          .select("id,product_code,style,color,size,sale_price,member_sale_price,current_stock")
          .eq("id", addId)
          .eq("store_id", storeId)
          .maybeSingle();
        if (cancelled) return;
        if (error || !data) {
          setMessage("助手指定的商品未找到");
          return;
        }
        await addProductRowRef.current(data as InventoryRow, qty);
        const url = new URL(window.location.href);
        url.searchParams.delete("addId");
        url.searchParams.delete("qty");
        window.history.replaceState({}, "", url.pathname + (url.search || ""));
      } catch {
        if (!cancelled) setMessage("助手加购失败，请手动搜索商品");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeId, supabase]);

  useRegisterH5SalesVoice({
    storeId,
    setSearchInput,
    setSearchMode,
  });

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
    if (isMobileH5) {
      setSearchMode(false);
      setSearchInput("");
      setPendingScanQuery(null);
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

  async function searchByImage(file: File | Blob) {
    if (!storeId) return;
    setSearchingImage(true);
    setMessage("");
    try {
      const prepared = await prepareTagImageForOcr(file);
      const body = new FormData();
      body.append("file", prepared, "tag.jpg");
      body.append("storeId", storeId);
      body.append("source", "sales");
      const res = await fetch("/api/ocr-tag", { method: "POST", body });
      const j = (await res.json()) as {
        ok?: boolean;
        data?: { sku?: string; name?: string; barcode?: string };
        error?: string;
      };
      if (!res.ok || !j.ok || !j.data) {
        if (res.status === 402 || (j as { code?: string }).code === "QUOTA_EXCEEDED") {
          window.dispatchEvent(
            new CustomEvent("voiceila:quota-exceeded", {
              detail: { message: j.error ?? "本月额度已用完" },
            })
          );
        }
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
    const limit = isMobileH5 ? 1 : 30;
    const { data } = await supabase
      .from("sales_drafts")
      .select("id,draft_name,updated_at,payload")
      .eq("store_id", storeId)
      .order("updated_at", { ascending: false })
      .limit(limit);
    const rows = (data as { id: string; draft_name: string; updated_at: string; payload?: SalesDraftPayload }[]) ?? [];
    setDraftsList(rows.map(({ id, draft_name, updated_at }) => ({ id, draft_name, updated_at })));
    const held = rows[0]?.payload?.lines ?? [];
    setHeldDraftQty(held.reduce((s, l) => s + (l.quantity ?? 0), 0));
  }, [storeId, supabase, isMobileH5]);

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
      balanceToUse,
    };
    const name = draftNameInput.trim() || `挂单 ${new Date().toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
    if (isMobileH5) {
      await supabase.from("sales_drafts").delete().eq("store_id", storeId);
    }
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
    setWechatPaymentId(null);
    setBalanceToUse(0);
    setDraftNameInput("");
    setMessage("挂单成功");
    void loadDraftsList();
  }

  async function takeDraftH5() {
    if (!storeId || draftsList.length === 0) return;
    const draftId = draftsList[0].id;
    const { data, error } = await supabase.from("sales_drafts").select("payload").eq("id", draftId).maybeSingle();
    if (error || !data?.payload) {
      setMessage("读取挂单失败");
      return;
    }
    const held = data.payload as unknown as SalesDraftPayload;

    if (lines.length > 0) {
      const currentPayload: SalesDraftPayload = {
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
        balanceToUse,
      };
      await supabase
        .from("sales_drafts")
        .update({
          draft_name: `挂单 ${new Date().toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`,
          payload: currentPayload as unknown as Record<string, unknown>,
        })
        .eq("id", draftId);
      setLines(
        held.lines.map((l) => ({
          ...l,
          rowId: crypto.randomUUID(),
        }))
      );
      setCustomerType(held.customerType);
      setMemberSearch(held.memberSearch);
      setPointsToUse(held.pointsToUse);
      setCouponCode(held.couponCode);
      setAppliedCoupon(held.appliedCoupon);
      setSalesMode(held.salesMode);
      persistStaff(held.salesStaff);
      setPaidCash(held.paidCash);
      setPaidAlipay(held.paidAlipay);
      setPaidWechat(held.paidWechat);
      setPaidCard(held.paidCard);
      setBalanceToUse(held.balanceToUse ?? 0);
      setMember(null);
      if (held.customerType === "member" && held.memberId) {
        const { data: m } = await supabase
          .from("members")
          .select("id,member_no,name,phone,points_balance,balance")
          .eq("id", held.memberId)
          .maybeSingle();
        if (m) setMember(m as MemberRow);
      }
      setMessage("已取单，当前购物车已自动挂单");
      void loadDraftsList();
      return;
    }

    await takeDraft(draftId);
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

  async function copyReceipt() {
    if (!printJob) {
      setMessage("暂无可复制的小票");
      return;
    }
    const ok = await copyTextToClipboard(buildReceiptPlainText(printJob));
    setMessage(ok ? "小票已复制到剪贴板" : "复制失败，请长按手动选择");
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
        setMessage(`「${l.style}」行内库存不足（当前 ${l.stock}），请点击「刷新库存」后重试`);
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
        setMessage(`「${l.style}」库存不足：需要 ${l.quantity}，实时库存 ${cur ?? 0}，请刷新库存后重试`);
        return;
      }
    }

    setLoading(true);
    const orderNo = generateOrderNo("S");

    const checkoutRes = await fetch("/api/sales/checkout", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId,
        orderNo,
        customerType,
        memberId: customerType === "member" ? member?.id ?? null : null,
        salesMode,
        salesStaff: salesStaff || "店员",
        subtotal,
        pointsUsed: pointsToUse,
        pointsDeductAmount,
        couponId: appliedCoupon?.id ?? null,
        couponDiscount,
        totalAmount: actualPaidTotal,
        balanceDeductAmount: effectiveBalanceUse,
        roundingDelta: 0,
        receivableRaw,
        paidCash,
        paidAlipay,
        paidWechat,
        paidCard,
        wechatPaymentId: wechatMicropayActive && paidWechat > 0 ? wechatPaymentId : null,
        alipayPaymentId: alipayBarActive && paidAlipay > 0 ? alipayPaymentId : null,
        lines: lines.map((l) => ({
          inventory_item_id: l.inventory_item_id,
          product_code: l.product_code,
          style: l.style,
          color: l.color,
          size: l.size,
          quantity: l.quantity,
          unit_price: l.unit_price,
          discount_percent: l.discount_percent,
          line_total: lineSubtotal(l),
        })),
      }),
    });
    const checkoutJson = (await checkoutRes.json()) as { ok?: boolean; message?: string; orderNo?: string };
    if (!checkoutRes.ok || !checkoutJson.ok) {
      setLoading(false);
      const errMsg = checkoutJson.message ?? `开单失败（HTTP ${checkoutRes.status}）`;
      if (/并发|库存不足|超卖|FIFO/.test(errMsg)) {
        await refreshCartStocks({ silent: true });
        setMessage(`${errMsg}。已自动刷新购物车库存，请核对数量后重试`);
      } else {
        setMessage(errMsg);
      }
      void assistant?.speakAction(errMsg, "actionError");
      return;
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
    setMessage(`开单成功，单号：${orderNo} · 可点击「复制小票」`);
    void assistant?.speakCheckoutSuccess(orderNo);
    setLines([]);
    setPointsToUse(0);
    setAppliedCoupon(null);
    setCouponCode("");
    setPaidCash(0);
    setPaidAlipay(0);
    setPaidWechat(0);
    setPaidCard(0);
    setWechatPaymentId(null);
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
    const refundTotal = active.reduce((sum, l) => {
      const linePortion =
        Math.round(l.returnQty * l.unit_price * (1 - Math.min(100, l.discount_percent) / 100) * 100) / 100;
      return sum + linePortion;
    }, 0);

    const refundRes = await fetch("/api/sales/refund", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId,
        orderNo,
        refOrderId: refundOriginalId,
        salesStaff: salesStaff || "店员",
        refundTotal,
        lines: active.map((l) => ({
          inventory_item_id: l.inventory_item_id,
          product_code: l.product_code,
          style: l.style,
          color: l.color,
          size: l.size,
          return_qty: l.returnQty,
          max_qty: l.maxQty,
          unit_price: l.unit_price,
          discount_percent: l.discount_percent,
          line_total:
            Math.round(l.returnQty * l.unit_price * (1 - Math.min(100, l.discount_percent) / 100) * 100) / 100,
        })),
      }),
    });
    const refundJson = (await refundRes.json()) as { ok?: boolean; message?: string; orderNo?: string };
    if (!refundRes.ok || !refundJson.ok) {
      setLoading(false);
      setMessage(refundJson.message ?? `退货失败（HTTP ${refundRes.status}）`);
      return;
    }

    setLoading(false);
    setMessage(`退货成功，退款单号：${refundJson.orderNo ?? orderNo}，已回补库存`);
    setRefundOrderNo("");
    setRefundOriginalId(null);
    setRefundLines([]);
  }

  useEffect(() => {
    return () => {
      barcodeScan.stopCamera();
    };
  }, [barcodeScan.stopCamera]);

  const refreshCartStocks = useCallback(async (opts?: { silent?: boolean }) => {
    const cur = linesRef.current;
    if (!storeId) {
      const msg = "请先选择门店";
      setMessage(msg);
      toast(msg, "error");
      return;
    }
    if (cur.length === 0) {
      const msg = "当前购物车无商品，请先扫码加购";
      setMessage(msg);
      toast(msg, "info");
      return;
    }
    const ids = [...new Set(cur.map((l) => l.inventory_item_id))];
    const { data, error } = await supabase
      .from("inventory_items")
      .select("id,current_stock,sale_price,member_sale_price")
      .in("id", ids);
    if (error) {
      const msg = `刷新失败：${error.message}`;
      setMessage(msg);
      toast(msg, "error");
      return;
    }
    const map = Object.fromEntries(
      (data ?? []).map((r: { id: string; current_stock: number; sale_price: number; member_sale_price: number | null }) => [
        r.id,
        r,
      ])
    );
    let changed = false;
    let removed = 0;
    setLines((prev) => {
      const next = prev
        .map((l) => {
          const inv = map[l.inventory_item_id] as
            | { current_stock: number; sale_price: number; member_sale_price: number | null }
            | undefined;
          if (!inv) {
            removed += 1;
            changed = true;
            return null;
          }
          const st = Number(inv.current_stock);
          const nextQty = Math.min(l.quantity, Math.max(0, st));
          if (st !== l.stock || nextQty !== l.quantity) changed = true;
          if (st <= 0) {
            removed += 1;
            return null;
          }
          return {
            ...l,
            stock: st,
            quantity: Math.max(1, nextQty),
          };
        })
        .filter((l): l is OrderLine => l != null);
      return next;
    });
    if (opts?.silent) {
      setMessage("");
      return;
    }
    const msg = changed
      ? removed > 0
        ? `已刷新库存，${removed} 件无货已从购物车移除`
        : isMobileH5Viewport()
          ? "已刷新购物车库存"
          : "已刷新购物车行内库存（F5）"
      : "库存无变化，与服务器一致";
    setMessage(msg);
    toast(msg, changed ? "success" : "info");
  }, [storeId, supabase, toast]);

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
    barcodeScan.toggleCamera();
  }

  function handleSizePickerClose() {
    setSizePickerOpen(false);
    if (pendingScanQuery) {
      setSearchMode(true);
      setSearchInput(pendingScanQuery);
      setPendingScanQuery(null);
    }
  }

  function getProductQtyInCart(productCode: string) {
    return lines
      .filter((l) => l.product_code === productCode)
      .reduce((s, l) => s + l.quantity, 0);
  }

  function onSearchResultQtyChange(productCode: string, delta: number) {
    const matching = lines.filter((l) => l.product_code === productCode);
    if (matching.length === 0) {
      if (delta > 0) openSizePicker(productCode);
      return;
    }
    const line = matching[0];
    const next = line.quantity + delta;
    if (next <= 0) {
      removeLine(line.rowId);
      return;
    }
    updateLine(line.rowId, { quantity: Math.min(next, line.stock) });
  }

  function onH5LineQtyChange(rowId: string, qty: number) {
    const line = lines.find((l) => l.rowId === rowId);
    if (!line) return;
    if (qty <= 0) {
      removeLine(rowId);
      return;
    }
    updateLine(rowId, { quantity: Math.min(qty, line.stock) });
  }

  function clearCart() {
    setLines([]);
    setPointsToUse(0);
    setAppliedCoupon(null);
    setCouponCode("");
    setPaidCash(0);
    setPaidAlipay(0);
    setPaidWechat(0);
    setPaidCard(0);
    setWechatPaymentId(null);
    setBalanceToUse(0);
  }

  const totalQty = useMemo(() => lines.reduce((s, l) => s + l.quantity, 0), [lines]);

  function stopCameraScan() {
    barcodeScan.stopCamera();
  }

  if (isMobileH5) {
    return (
      <div className="merchant-page sales-page merchant-page--h5 merchant-page--h5-focus">
        <SalesPageH5
          storeId={storeId}
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          searchMode={searchMode}
          onExitSearch={() => {
            setSearchMode(false);
            setSearchInput("");
            setSearchOpen(false);
            setPendingScanQuery(null);
          }}
          groupedSearchResults={groupedSearchResults}
          lines={lines}
          totalQty={totalQty}
          actualPaidTotal={actualPaidTotal}
          loading={loading}
          heldDraftQty={heldDraftQty}
          hasHeldDraft={draftsList.length > 0}
          camera={{
            open: h5Camera.open,
            mode: h5Camera.mode,
            videoRef: h5Camera.videoRef,
            albumPreview: h5Camera.albumPreview,
            capturedPreview: h5Camera.capturedPreview,
            onClose: h5Camera.close,
            onSwitchMode: h5Camera.switchMode,
            onCapture: h5Camera.capturePhoto,
            onConfirmCapture: h5Camera.confirmCapture,
            onDiscardCapture: h5Camera.discardCapture,
            onAlbumPick: h5Camera.pickAlbum,
          }}
          onOpenScan={() => h5Camera.openCamera("scan")}
          onOpenSizePicker={openSizePicker}
          onSearchResultQtyChange={onSearchResultQtyChange}
          getProductQtyInCart={getProductQtyInCart}
          onLineQtyChange={onH5LineQtyChange}
          onClearCart={clearCart}
          onHangOrder={() => void hangOrder()}
          onTakeDraft={() => void takeDraftH5()}
          onCheckout={() => checkoutFormRef.current?.requestSubmit()}
        />

        <form ref={checkoutFormRef} onSubmit={submitSale} className="hidden" aria-hidden />

        {storeId ? (
          <SalesSizePickerModal
            open={sizePickerOpen}
            storeId={storeId}
            productCode={sizePickerCode}
            variant="h5"
            onClose={handleSizePickerClose}
            onConfirm={(selections) => void addLinesFromPicker(selections)}
          />
        ) : null}

        <WechatMicropayModal
          open={wechatPayOpen}
          loading={wechatPayLoading}
          amountYuan={wechatDue}
          onClose={() => setWechatPayOpen(false)}
          onSubmit={handleWechatMicropay}
        />
        <AlipayBarpayModal
          open={alipayPayOpen}
          amountYuan={alipayDue}
          loading={alipayPayLoading}
          onClose={() => setAlipayPayOpen(false)}
          onSubmit={handleAlipayBarPay}
        />
      </div>
    );
  }

  return (
    <div className="merchant-page sales-page merchant-page--h5 merchant-page--h5-focus">
      <MerchantPageHeader
        title="销售开单"
        subtitle="扫码或搜索添加商品，Enter 聚焦搜索 · F5 刷新库存"
        tag={storeName ?? undefined}
      />

      <div className="sales-page__toolbar">
        <div className="sales-page__search-wrap">
          <img src="/dashboard/icon-search.png" alt="" className="sales-page__search-icon" aria-hidden />
          <input
            ref={searchRef}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            onFocus={hintFocus("dashboard.search", () => {
              if (searchInput.trim().length >= 2) setSearchOpen(true);
            })}
            placeholder="搜索条码 / 款号 / 品名，或扫码枪直接扫"
            className="sales-page__search"
            autoComplete="off"
          />
          {searchOpen && groupedSearchResults.length > 0 ? (
            <ul className="sales-page__search-dropdown">
              {groupedSearchResults.map((g) => (
                <li key={g.productCode || g.style}>
                  <button
                    type="button"
                    className="sales-page__search-item"
                    onClick={() => {
                      openSizePicker(g.productCode);
                      setSearchOpen(false);
                      setSearchInput("");
                    }}
                  >
                    <ProductThumb title={g.style} storeId={storeId} productCode={g.productCode} brandPlaceholder />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{g.style}</p>
                      <p className="truncate text-xs text-gray-500">
                        {g.productCode} · {g.variantCount} 个规格 · 总库存 {g.totalStock}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold" style={{ color: "var(--sales-accent)" }}>
                      ¥{g.samplePrice.toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="sales-page__tool-group">
          <button
            type="button"
            title={barcodeScan.cameraOn ? "关闭摄像头" : "摄像头扫码"}
            onClick={hintClick("dashboard.camera-scan", () => (barcodeScan.cameraOn ? stopCameraScan() : void startCameraScan()))}
            className="sales-page__icon-btn sales-page__icon-btn--camera"
          >
            <IconCameraScan />
          </button>
          <button
            type="button"
            title="上传图片识图搜商品"
            disabled={searchingImage}
            onClick={hintClick("dashboard.image-search", () => imageSearchRef.current?.click())}
            className="sales-page__icon-btn"
          >
            <IconUploadImage />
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
            title="刷新购物车库存"
            onClick={() => void refreshCartStocks()}
            className="sales-page__btn sales-page__btn--ghost md:hidden"
          >
            刷新库存
          </button>
          <button type="button" onClick={hintClick("dashboard.hang-order", () => void hangOrder())} className="sales-page__btn sales-page__btn--amber">
            挂单
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftsOpen((v) => !v);
              void loadDraftsList();
            }}
            className="sales-page__btn sales-page__btn--ghost"
          >
            取单{draftsList.length ? ` (${draftsList.length})` : ""}
          </button>
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="sales-page__btn sales-page__btn--ghost sales-page__btn--more"
            >
              更多 ▾
            </button>
            {moreOpen ? (
              <>
                <button
                  type="button"
                  aria-label="关闭菜单"
                  className="sales-page__more-backdrop md:hidden"
                  onClick={() => setMoreOpen(false)}
                />
                <div className="sales-page__dropdown sales-page__dropdown--mobile-sheet">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void openCopyOrderModal();
                  }}
                >
                  复制订单
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    printSkuBarcodes();
                  }}
                  className="hidden md:block"
                >
                  条码打印
                </button>
                {canSeeStaffPerf ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void loadStaffPerformance();
                    }}
                  >
                    员工业绩
                  </button>
                ) : null}
                {printJob ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        void copyReceipt();
                      }}
                      className="md:hidden"
                    >
                      复制小票
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        printReceipt();
                      }}
                      className="hidden md:block"
                    >
                      打印小票
                    </button>
                  </>
                ) : null}
                <div className="sales-page__dropdown-divider">
                  <label className="block text-xs text-gray-500">
                    销售方式
                    <select
                      value={salesMode}
                      onChange={(e) => setSalesMode(e.target.value as "retail" | "wholesale")}
                      className="sales-page__input mt-1"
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
                      className="sales-page__input mt-1"
                    />
                  </label>
                </div>
              </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <video ref={barcodeScan.videoRef} className={`sales-page__camera ${barcodeScan.cameraOn ? "block" : "hidden"}`} playsInline muted />

      {draftsOpen ? (
        <div className="sales-page__panel sales-page__panel--amber text-sm">
          {draftsList.length === 0 ? (
            <p className="text-gray-500">暂无挂单</p>
          ) : (
            <ul className="space-y-1">
              {draftsList.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
                  <span className="truncate">{d.draft_name}</span>
                  <button type="button" onClick={() => void takeDraft(d.id)} className="sales-page__btn--primary-sm">
                    取单
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {copyOpen ? (
        <div className="sales-page__panel sales-page__panel--accent max-h-48 overflow-y-auto text-sm">
          <div className="sales-page__panel-head">
            <span>复制历史单</span>
            <button type="button" onClick={() => setCopyOpen(false)} className="text-xs text-gray-500">
              关闭
            </button>
          </div>
          <ul className="space-y-1">
            {copyOrders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1.5">
                <span className="truncate text-xs">
                  {o.order_no} · ¥{Number(o.total_amount).toFixed(2)}
                </span>
                <button type="button" onClick={() => void applyCopyFromOrder(o.id)} className="sales-page__btn--primary-sm">
                  合并
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {perfOpen && canSeeStaffPerf ? (
        <div className="sales-page__panel text-sm">
          <div className="sales-page__panel-head">
            <span>员工业绩（近 {perfDays} 天）</span>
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
                <tr key={r.name} className="border-t border-gray-100">
                  <td>{r.name}</td>
                  <td className="text-center">¥{r.amount.toFixed(2)}</td>
                  <td className="text-center">{r.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="sales-page__main">
        <div className="sales-page__cart">
          {lines.length === 0 ? (
            <div className="sales-page__cart-empty">
              <img src="/dashboard/icon-cart.png" alt="" />
              <p className="text-sm">扫码或搜索添加商品</p>
            </div>
          ) : (
            <div className="sales-page__table-wrap">
              <table className="sales-page__table">
                <thead>
                  <tr>
                    <th className="w-12 pl-2" />
                    <th>商品</th>
                    <th className="w-20">数量</th>
                    <th className="w-24">单价</th>
                    <th className="w-20">小计</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.rowId}>
                      <td className="pl-2">
                        <ProductThumb
                          title={l.style}
                          subtitle={`${l.color}/${l.size}`}
                          storeId={storeId}
                          productCode={l.product_code}
                          brandPlaceholder
                        />
                      </td>
                      <td className="pr-2">
                        <p className="font-semibold">{l.style}</p>
                        <p className="text-xs text-gray-500">
                          {l.product_code} · {l.color}/{l.size} · 库存{l.stock}
                        </p>
                      </td>
                      <td>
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
                          className="sales-page__input sales-page__input--qty"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          tabIndex={0}
                          value={l.unit_price}
                          onChange={(e) => updateLine(l.rowId, { unit_price: parseFloat(e.target.value) || 0 })}
                          className="sales-page__input sales-page__input--price"
                        />
                      </td>
                      <td className="font-semibold" style={{ color: "var(--sales-accent)" }}>
                        ¥{lineSubtotal(l).toFixed(2)}
                      </td>
                      <td>
                        <button type="button" onClick={() => removeLine(l.rowId)} className="sales-page__remove">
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

        <aside className="sales-page__checkout">
          <div className="sales-page__tabs">
            <button
              type="button"
              onClick={() => {
                setCustomerType("walk_in");
                setMember(null);
                setPointsToUse(0);
                setBalanceToUse(0);
              }}
              className={`sales-page__tab ${customerType === "walk_in" ? "sales-page__tab--active" : ""}`}
            >
              散客
            </button>
            <button
              type="button"
              onClick={hintClick("dashboard.member-tab", () => setCustomerType("member"))}
              className={`sales-page__tab ${customerType === "member" ? "sales-page__tab--active" : ""}`}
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
                  onFocus={hintFocus("dashboard.member-search")}
                  placeholder="会员编号 / 手机号"
                  className="sales-page__input flex-1"
                />
                <button type="button" onClick={() => void loadMember()} className="sales-page__btn--dark-sm">
                  加载
                </button>
              </div>
              {member ? (
                <div className="sales-page__member-box">
                  {member.name ?? member.member_no} · 积分 {member.points_balance} · 余额 ¥
                  {Number(member.balance).toFixed(2)}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      max={member.points_balance}
                      value={pointsToUse}
                      onChange={(e) => setPointsToUse(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      onFocus={hintFocus("dashboard.member-points")}
                      placeholder="用积分"
                      className="sales-page__input"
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
                      onFocus={hintFocus("dashboard.member-balance")}
                      placeholder="用余额"
                      className="sales-page__input"
                    />
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      onFocus={hintFocus("dashboard.coupon")}
                      placeholder="优惠券"
                      className="sales-page__input flex-1"
                    />
                    <button type="button" onClick={() => void applyCoupon()} className="sales-page__btn--coupon">
                      核销
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="sales-page__pay-grid">
            {payToggles.pay_cash_enabled ? (
              <label>
                <span className="sales-page__pay-label">现金</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={paidCash || ""}
                  onChange={(e) => setPaidCash(parseFloat(e.target.value) || 0)}
                  onFocus={hintFocus("dashboard.payment")}
                  className="sales-page__input mt-0.5"
                />
              </label>
            ) : null}
            {payToggles.pay_wechat_enabled ? (
              wechatMicropayActive ? (
                <div>
                  <span className="sales-page__pay-label">微信</span>
                  <div className="mt-0.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (wechatDue <= 0) {
                          setMessage("当前无需微信收款");
                          return;
                        }
                        setWechatPayOpen(true);
                      }}
                      className="sales-page__btn--wechat-pay w-full rounded-lg bg-[#07c160] px-3 py-2 text-sm font-medium text-white"
                    >
                      {paidWechat > 0 ? `已收 ¥${paidWechat.toFixed(2)} · 再扫` : `微信收款 ¥${wechatDue.toFixed(2)}`}
                    </button>
                    {paidWechat > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPaidWechat(0);
                          setWechatPaymentId(null);
                        }}
                        className="text-xs text-slate-500 underline"
                      >
                        清除微信收款
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <label>
                  <span className="sales-page__pay-label">微信</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={paidWechat || ""}
                    onChange={(e) => setPaidWechat(parseFloat(e.target.value) || 0)}
                    onFocus={hintFocus("dashboard.payment")}
                    className="sales-page__input mt-0.5"
                  />
                </label>
              )
            ) : null}
            {payToggles.pay_alipay_enabled ? (
              alipayBarActive ? (
                <div>
                  <span className="sales-page__pay-label">支付宝</span>
                  <div className="mt-0.5 space-y-1">
                    <button
                      type="button"
                      disabled={alipayPayLoading}
                      onClick={() => {
                        if (alipayDue <= 0) {
                          setMessage("当前无需支付宝收款");
                          return;
                        }
                        setAlipayPayOpen(true);
                      }}
                      className="sales-page__btn--alipay-pay w-full rounded-lg bg-[#1677ff] px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                    >
                      {paidAlipay > 0 ? `已收 ¥${paidAlipay.toFixed(2)} · 再扫` : `支付宝收款 ¥${alipayDue.toFixed(2)}`}
                    </button>
                    {paidAlipay > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPaidAlipay(0);
                          setAlipayPaymentId(null);
                        }}
                        className="text-xs text-slate-500 underline"
                      >
                        清除支付宝收款
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <label>
                  <span className="sales-page__pay-label">支付宝</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={paidAlipay || ""}
                    onChange={(e) => setPaidAlipay(parseFloat(e.target.value) || 0)}
                    onFocus={hintFocus("dashboard.payment")}
                    className="sales-page__input mt-0.5"
                  />
                </label>
              )
            ) : null}
            {payToggles.pay_card_enabled ? (
              <label>
                <span className="sales-page__pay-label">刷卡</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={paidCard || ""}
                  onChange={(e) => setPaidCard(parseFloat(e.target.value) || 0)}
                  onFocus={hintFocus("dashboard.payment")}
                  className="sales-page__input mt-0.5"
                />
              </label>
            ) : null}
          </div>
          <WechatMicropayModal
            open={wechatPayOpen}
            amountYuan={wechatDue}
            loading={wechatPayLoading}
            onClose={() => {
              if (!wechatPayLoading) setWechatPayOpen(false);
            }}
            onSubmit={handleWechatMicropay}
          />
          <AlipayBarpayModal
            open={alipayPayOpen}
            amountYuan={alipayDue}
            loading={alipayPayLoading}
            onClose={() => {
              if (!alipayPayLoading) setAlipayPayOpen(false);
            }}
            onSubmit={handleAlipayBarPay}
          />
          <div className="sales-page__totals">
            <div className="sales-page__totals-row">
              <span>小计</span>
              <span>¥{subtotal.toFixed(2)}</span>
            </div>
            {couponDiscount > 0 || pointsDeductAmount > 0 ? (
              <div className="sales-page__totals-row text-xs">
                <span>优惠/积分</span>
                <span>-¥{(couponDiscount + pointsDeductAmount).toFixed(2)}</span>
              </div>
            ) : null}
            <div className="sales-page__totals-row sales-page__totals-row--strong">
              <span>应收</span>
              <span>¥{receivableRounded.toFixed(2)}</span>
            </div>
            <div className="sales-page__totals-row sales-page__totals-row--accent">
              <span>实收</span>
              <span>¥{actualPaidTotal.toFixed(2)}</span>
            </div>
            {changeAmount > 0 ? (
              <div className="sales-page__totals-row sales-page__totals-row--change">
                <span>找零</span>
                <span>¥{changeAmount.toFixed(2)}</span>
              </div>
            ) : null}
          </div>
          <form ref={checkoutFormRef} onSubmit={submitSale} className="sales-page__submit-wrap">
            <button
              type="submit"
              disabled={loading || lines.length === 0}
              className="sales-page__submit"
              onClick={hintClick("dashboard.checkout")}
            >
              {loading ? "提交中…" : "确认收款并出库"}
            </button>
          </form>
        </aside>
      </div>

      <section className="sales-page__refund">
        <button type="button" onClick={hintClick("dashboard.refund", () => setRefundExpanded((v) => !v))} className="sales-page__refund-toggle">
          退货退款
          <span className="text-gray-400">{refundExpanded ? "▴" : "▾"}</span>
        </button>
        {refundExpanded ? (
          <div className="sales-page__refund-body">
            <div className="flex gap-2">
              <input
                value={refundOrderNo}
                onChange={(e) => setRefundOrderNo(e.target.value)}
                placeholder="原销售单号"
                className="sales-page__input flex-1"
              />
              <button type="button" onClick={() => void loadRefundOrder()} className="sales-page__btn--dark-sm">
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
                      className="sales-page__input sales-page__input--qty"
                    />
                  </div>
                ))}
                <button type="submit" disabled={loading} className="sales-page__btn--danger-sm">
                  提交退货
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </section>

      {message ? (
        <p className={`sales-page__message ${message.includes("成功") ? "sales-page__message--ok" : "sales-page__message--warn"}`}>
          {message}
        </p>
      ) : null}

      <div className="sales-page__mobile-checkout md:hidden">
        <div className="sales-page__mobile-checkout-summary">
          <span className="text-xs text-gray-500">实收</span>
          <strong>¥{actualPaidTotal.toFixed(2)}</strong>
          <span className="text-xs text-gray-500">共 {lines.length} 件</span>
        </div>
        <button
          type="button"
          disabled={loading || lines.length === 0}
          className="sales-page__mobile-checkout-btn"
          onClick={hintClick("dashboard.checkout", () => checkoutFormRef.current?.requestSubmit())}
        >
          {loading ? "提交中…" : "确认收款"}
        </button>
      </div>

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
