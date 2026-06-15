export type ReceiptPrintJob = {
  orderNo: string;
  storeName: string;
  createdAt: string;
  staff: string;
  lines: { style: string; code: string; qty: number; price: number; lineTotal: number }[];
  subtotal: number;
  couponDiscount: number;
  pointsDeduct: number;
  receivableRounded: number;
  balanceDeduct: number;
  paidCash: number;
  paidAlipay: number;
  paidWechat: number;
  paidCard: number;
  total: number;
  memberName?: string | null;
};

export type OrderDetailReceipt = {
  orderNo: string;
  storeName: string;
  createdAt: string;
  staff: string | null;
  totalAmount: number;
  paidCash: number;
  paidAlipay: number;
  paidWechat: number;
  paidCard: number;
  pointsDeduct: number;
  couponDiscount: number;
  lines: { style: string; productCode: string; color: string; size: string; quantity: number; unitPrice: number; lineTotal: number }[];
};

export function buildReceiptPlainText(job: ReceiptPrintJob): string {
  const lines = job.lines
    .map((r) => `${r.style} ×${r.qty}  ¥${r.lineTotal.toFixed(2)}`)
    .join("\n");
  const memberLine = job.memberName ? `会员：${job.memberName}\n` : "";
  return [
    "Voiceila进销存",
    job.storeName,
    `单号 ${job.orderNo}`,
    job.createdAt,
    `店员 ${job.staff}`,
    memberLine.trim(),
    "—— 商品 ——",
    lines,
    `小计 ¥${job.subtotal.toFixed(2)}`,
    `优惠券 -¥${job.couponDiscount.toFixed(2)}`,
    `积分抵扣 -¥${job.pointsDeduct.toFixed(2)}`,
    `应收 ¥${job.receivableRounded.toFixed(2)}`,
    job.balanceDeduct > 0 ? `余额抵扣 ¥${job.balanceDeduct.toFixed(2)}` : "",
    `现金¥${job.paidCash.toFixed(2)} 支付宝¥${job.paidAlipay.toFixed(2)} 微信¥${job.paidWechat.toFixed(2)} 银行卡¥${job.paidCard.toFixed(2)}`,
    `合计实收 ¥${job.total.toFixed(2)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildOrderDetailReceiptText(d: OrderDetailReceipt): string {
  const lines = d.lines
    .map((l) => `${l.style} ${l.color}/${l.size} ×${l.quantity} @¥${l.unitPrice}  ¥${l.lineTotal.toFixed(2)}`)
    .join("\n");
  return [
    "Voiceila进销存",
    d.storeName,
    `单号 ${d.orderNo}`,
    d.createdAt,
    `销售员 ${d.staff ?? "-"}`,
    "—— 商品 ——",
    lines,
    `积分抵扣 ¥${d.pointsDeduct.toFixed(2)}  券 ¥${d.couponDiscount.toFixed(2)}`,
    `现金¥${d.paidCash} 支付宝¥${d.paidAlipay} 微信¥${d.paidWechat} 银行卡¥${d.paidCard}`,
    `合计 ¥${Number(d.totalAmount).toFixed(2)}`,
  ].join("\n");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
