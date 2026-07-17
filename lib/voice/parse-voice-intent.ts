import { extractLetterSizeFromText, normalizeLetterSize } from "@/lib/inbound-size-grid";
import { normalizeSizeToken } from "@/lib/inbound-merge";
import type { VoiceIntent } from "./types";

const COLOR_WORDS =
  /(花灰|深灰|浅灰|灰色|黑色|白色|红色|粉色|蓝色|绿色|黄色|紫色|橙色|米色|卡其|藏青|杏色|咖啡|棕色)/g;

const CN_NUM: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

function parseQty(raw: string): number {
  const m = raw.match(/(\d+)\s*件/);
  if (m) return Math.max(1, Math.min(99, Number(m[1])));
  const cn = raw.match(/([一二两三四五六七八九十]+)\s*件/);
  if (cn) {
    const s = cn[1];
    if (s === "十") return 10;
    if (s.length === 2 && s[0] === "十") return Math.min(99, 10 + (CN_NUM[s[1]] ?? 0));
    if (s.length === 2 && s[1] === "十") return Math.min(99, (CN_NUM[s[0]] ?? 1) * 10);
    return Math.max(1, CN_NUM[s] ?? 1);
  }
  return 1;
}

function extractColor(text: string): string | undefined {
  const m = text.match(COLOR_WORDS);
  return m?.[0];
}

function extractSize(text: string): string | undefined {
  const letter = extractLetterSizeFromText(text) ?? normalizeLetterSize(text);
  if (letter) return letter;
  const num = text.match(/(?:^|\s)(\d{2,3})\s*(?:码|cm|CM)?(?:\s|$|[^\d])/);
  if (num) {
    const token = normalizeSizeToken(num[1]);
    if (token) return token;
    return num[1];
  }
  const sizeWord = text.match(/\b(XS|S|M|L|XL|XXL|3XL|均码)\b/i);
  if (sizeWord) return normalizeLetterSize(sizeWord[1]) ?? sizeWord[1].toUpperCase();
  return undefined;
}

function stripNoise(text: string): string {
  return text
    .replace(/[，,。.!！?？、；;：:""''「」【】]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** ASR 常重复同一句，优先取最后一次「帮我…」片段 */
function dedupeAsrRepeat(text: string): string {
  const byHelp = text.split(/(?=帮我)/).map((s) => s.trim()).filter(Boolean);
  if (byHelp.length > 1) return byHelp[byHelp.length - 1];

  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length >= 4) {
    const half = Math.floor(parts.length / 2);
    const first = parts.slice(0, half).join(" ");
    const second = parts.slice(half).join(" ");
    if (first === second) return second;
  }
  return text;
}

/** 从开单口语里抽出商品关键词，如「帮我下一单套装」→「套装」 */
function extractSalesProductQuery(text: string): string {
  const t = dedupeAsrRepeat(stripNoise(text));

  const orderTail = t.match(/(?:帮我)?下(?:一)?单[，,\s]*(.+)$/);
  if (orderTail?.[1]?.trim()) return stripSalesNoiseFromProduct(orderTail[1].trim());

  const afterKaiDan = t.match(/^开(?:一个|个|一)?(?:单子|单)[，,\s]*(.+)$/);
  if (afterKaiDan?.[1]?.trim()) return stripSalesNoiseFromProduct(afterKaiDan[1].trim());

  const wrapped = t.match(/^开(?:一个|个|一)?(.+?)(?:的)?(?:单子|单|订单)$/);
  if (wrapped?.[1]?.trim()) return stripSalesNoiseFromProduct(wrapped[1].trim());

  const afterCmd = t.match(/^开(?:一个|个|一)?(?:单子|单|下单|开单)[，,\s]+(.+)$/);
  if (afterCmd?.[1]?.trim()) return stripSalesNoiseFromProduct(afterCmd[1].trim());

  const direct = t.match(/^开(?:一个|个|一)?(?:件)?(.+)$/);
  if (direct?.[1]?.trim()) {
    const p = stripSalesNoiseFromProduct(direct[1].trim());
    if (p && !/^(单子|单|下单|开单|订单)$/.test(p)) return p;
  }

  return stripSalesNoiseFromProduct(
    t
      .replace(
        /(?:快速)?下单|下一单|下个单|下个|开单|开个?[单子]?|开个子|买单|加购|购物车|加一件|来一件|来[个一]?单|我要|帮我|卖|要/g,
        " "
      )
      .replace(/(\d+|[一二两三四五六七八九十]+)\s*件?/g, " ")
      .replace(COLOR_WORDS, " ")
      .replace(/\d{2,3}\s*码?/g, " ")
      .replace(/\b(XS|S|M|L|XL|XXL|3XL|均码)\b/gi, " ")
      .replace(/货号|条码|编号|sku/gi, " ")
      .replace(/(?:的)?(?:单子|单|订单)$/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function stripSalesNoiseFromProduct(raw: string): string {
  return raw
    .replace(/^(?:的|一个|件)+/g, "")
    .replace(/(?:的)?(?:单子|单|订单)$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isSalesOrderUtterance(text: string): boolean {
  return (
    /(?:下单|下一单|下个单|下个|开单|开个?[单子]?|开个子|开一个|买单|加购|购物车|加一件|来一件|来[个一]?单|帮我下)/.test(
      text
    ) || /^开(?:一个|个|一).+(?:单子|单|订单)/.test(text)
  );
}

function parseNavigate(text: string): VoiceIntent | null {
  if (/^开单$|^去开单|^打开开单/.test(text)) return { kind: "navigate", tab: "sales" };
  if (/^入库$|^去入库|^打开入库/.test(text)) return { kind: "navigate", tab: "inbound" };
  if (/^(?:我要)?看数据$|^去数据$|^打开数据$|^数据页面$/.test(text)) {
    return { kind: "navigate", tab: "analytics" };
  }
  if (/我要看数据|打开数据页|看经营数据/.test(text)) {
    return { kind: "navigate", tab: "analytics" };
  }
  return null;
}

function parseDataQuery(text: string): VoiceIntent | null {
  const q = text.toLowerCase();
  if (/开单|下单/.test(text) && !/入库/.test(text)) return null;
  if (/今日|今天/.test(text) && /销售|卖|营业额|业绩|卖了多少|卖了/.test(text)) {
    return { kind: "data_query", topic: "today_sales", raw: text };
  }
  if (/昨日|昨天/.test(text) && /销售|卖/.test(text)) {
    return { kind: "data_query", topic: "yesterday_sales", raw: text };
  }
  if (/本月|这个月|当月/.test(text) && /销售|卖|业绩/.test(text)) {
    return { kind: "data_query", topic: "month_sales", raw: text };
  }
  if (/库存|备货|缺货|存货|有多少货/.test(text)) {
    return { kind: "data_query", topic: "inventory", raw: text };
  }
  if (/会员|客户/.test(text)) {
    return { kind: "data_query", topic: "member", raw: text };
  }
  if (/热销|最好卖|畅销|top/.test(q)) {
    return { kind: "data_query", topic: "hot", raw: text };
  }
  if (/低库存|安全库存|补货/.test(text)) {
    return { kind: "data_query", topic: "low_stock", raw: text };
  }
  if (/周转|动销/.test(text)) {
    return { kind: "data_query", topic: "turnover", raw: text };
  }
  if (/趋势|近7|近七|七天/.test(text)) {
    return { kind: "data_query", topic: "trend", raw: text };
  }
  if (/今日销售|今天卖了多少|今日业绩/.test(text)) {
    return { kind: "data_query", topic: "today_sales", raw: text };
  }
  if (/数据|统计|报表|经营/.test(text) && !/看数据|打开数据/.test(text)) {
    return { kind: "data_query", topic: "summary", raw: text };
  }
  return null;
}

function extractInboundProductName(text: string): string {
  const color = extractColor(text);
  const size = extractSize(text);
  const t = dedupeAsrRepeat(stripNoise(text));
  const after = t.match(/(?:今天)?到货(?:记一下|记录|登记)?[，,\s]*(.+)$/);
  let name = after?.[1]?.trim() ?? stripInboundNoise(
    t
      .replace(/(?:快速)?入库|今天入库|今天到货|到货记一下|记一下|入货|进货|我要/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
  if (color) name = name.replace(color, " ");
  if (size) name = name.replace(new RegExp(size, "gi"), " ");
  name = name.replace(/(\d+|[一二两三四五六七八九十]+)\s*件/g, " ");
  name = name.replace(/\d{2,3}\s*码?/g, " ");
  name = stripInboundNoise(name);
  return name || "新商品";
}

function stripInboundNoise(raw: string): string {
  return raw.replace(/^(?:的|一个|件)+/g, "").trim();
}

function parseInbound(text: string): VoiceIntent | null {
  if (!/(?:快速)?入库|今天入库|今天到货|到货记一下|记一下|入货|进货|我要入库/.test(text)) return null;
  const qty = parseQty(text);
  const color = extractColor(text);
  const size = extractSize(text);
  const name = extractInboundProductName(text);
  if (!name) return null;
  return {
    kind: "inbound_add",
    name,
    color: color || undefined,
    size: size || undefined,
    qty,
  };
}

function parseSalesOrder(text: string): VoiceIntent | null {
  if (!isSalesOrderUtterance(text)) return null;
  const qty = parseQty(text);
  const color = extractColor(text);
  const size = extractSize(text);
  const rest = extractSalesProductQuery(text);
  if (!rest || rest.length < 1) return null;
  return {
    kind: "sales_order",
    query: rest,
    color,
    size,
    qty,
  };
}

/** 将 ASR 文本解析为可执行指令 */
export function parseVoiceIntent(raw: string): VoiceIntent {
  const text = stripNoise(raw);
  if (!text) return { kind: "unknown", raw };

  const nav = parseNavigate(text);
  if (nav) return nav;

  const inbound = parseInbound(text);
  if (inbound) return inbound;

  const data = parseDataQuery(text);
  if (data) return data;

  const sales = parseSalesOrder(text);
  if (sales) return sales;

  if (text.length >= 2 && !/^(取消|关闭|返回|退出)$/.test(text) && isSalesOrderUtterance(text)) {
    const color = extractColor(text);
    const size = extractSize(text);
    const rest = extractSalesProductQuery(text);
    if (!rest) return { kind: "unknown", raw: text };
    return {
      kind: "sales_order",
      query: rest,
      color,
      size,
      qty: parseQty(text),
    };
  }

  return { kind: "unknown", raw: text };
}
