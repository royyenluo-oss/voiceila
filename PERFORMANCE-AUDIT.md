# Voiceila 性能审计报告

> 审计日期：2026-05-24  

> 项目版本：Next.js 16.2.4 · React 19.2.4 · PostgreSQL  

> 范围：架构层性能瓶颈、安全隐患、工程配置缺失

---

## 目录

1. [架构概览](#1-架构概览)
2. [安全与可靠性隐患](#2-安全与可靠性隐患)
3. [性能瓶颈](#3-性能瓶颈)
4. [配置与工程缺失](#4-配置与工程缺失)
5. [解决方案](#5-解决方案)
6. [执行优先级矩阵](#6-执行优先级矩阵)

---

## 1. 架构概览

Voiceila 是基于 **Next.js 16 App Router** 的进销存 SaaS，几乎全部采用客户端渲染（CSR）。数据通过自研的泛型代理层访问数据库：

```

浏览器 Client Components

  └── createAppDbClient（lib/app-db/client.ts）

       └── POST /api/db/execute（每次查询独立 HTTP 请求）

            └── executeDbRequest → pg.Pool → PostgreSQL

```

**关键特征：**

| 维度 | 现状 |

|------|------|

| 渲染模式 | 几乎全 CSR，无 SSR/SSG/ISR |

| 数据获取 | 客户端发起，每查询一次 HTTP |

| 状态管理 | 纯 `useState` + `useEffect`，无 SWR/React Query |

| 缓存层 | 无 Redis，无服务端缓存，无客户端查询缓存 |

| 代码分割 | 无 `next/dynamic`，重型依赖静态打包 |

| 身份验证 | Cookie + 各 API 自行校验，Middleware 放行所有 `/api/`* |

---

## 2. 安全与可靠性隐患

### 隐患 S-1：API 路由完全绕过 Middleware 鉴权

**文件：** `middleware.ts` 第 34 行  

**严重性：** 高

```typescript

// middleware.ts:34

if (pathname.startsWith("/api/")) return [NextResponse.next](http://NextResponse.next)();

```

所有 `/api/*` 请求由 Middleware 直接放行，依赖每个 Route Handler 自行实现鉴权。若任一 handler 遗漏校验，攻击者可直接调用 `/api/db/execute` 执行任意数据库操作。

---

### 隐患 S-2：管理员身份仅靠固定字符串 Cookie

**文件：** `middleware.ts` 第 28–30 行  

**严重性：** 中

```typescript

function isAdminLoggedIn(req: NextRequest) {

  return req.cookies.get("voiceila_admin_session")?.value === "1";

}

```

任意用户在浏览器设置 `voiceila_admin_session=1` 即可绕过管理员页面路由保护。

---

### 隐患 S-3：短信验证码存于进程内存，多实例部署失效

**文件：** `lib/auth/sms-memory.ts` 第 3–8 行  

**严重性：** 高（影响生产可用性）

```typescript

const g = globalThis as unknown as { __voiceilaSms?: Map<string, Entry> };

function map(): Map<string, Entry> {

  if (!g.__voiceilaSms) g.__voiceilaSms = new Map();

  return g.__voiceilaSms;

}

```

`lastSend` 防刷限制（第 29 行）同样是内存级。水平扩容时，发送和验证可能打到不同实例，**短信登录功能直接失效**。

---

### 隐患 S-4：微信登录 state 内存存储，无跨实例共享

**文件：** `lib/auth/wechat-login-state.ts` 第 10 行  

**严重性：** 高（代码注释已标注）

```typescript

/** 内存态扫码登录 state（本地开发；生产建议 Redis） */

const store = new Map<string, Entry>();

```

多实例部署时，微信回调和客户端轮询可能打到不同服务器实例，导致扫码永远处于 pending 状态。

---

### 隐患 S-5：数据库连接池无超时保护

**文件：** `lib/db/pool.ts` 第 14 行  

**严重性：** 中

```typescript

g.__voiceilaPgPool = new Pool({ connectionString: url, max: 10 });

```

无 `connectionTimeoutMillis`（连接等待超时）、无 `idleTimeoutMillis`（空闲连接释放）。高并发超过 10 个连接时，后续请求将**无限期挂起**直至超时或连接可用。

---

## 3. 性能瓶颈

### 瓶颈 P-1：每次数据库查询触发独立 HTTP 往返

**文件：** `lib/app-db/client.ts` 第 9–15 行  

**影响：** 首页加载 10+ 次请求，网络瀑布流过深

```typescript

async function postExecute(fetchImpl: typeof fetch, body: DbRequest) {

  const res = await fetchImpl("/api/db/execute", {

    method: "POST",

    credentials: "include",

    headers: { "Content-Type": "application/json" },

    body: JSON.stringify(body),

  });

```

每个 `.from().select()` 链式调用 = 一次完整 HTTP POST → API 路由 → SQL → 返回 JSON。一次页面加载的查询链路：**浏览器 → Next.js Server → PostgreSQL**，至少 2 跳网络延迟。

---

### 瓶颈 P-2：首页全量拉取会员数据在客户端计算

**文件：** `app/(protected)/page.tsx` 第 167–212 行  

**影响：** 数据量越大，客户端内存和 CPU 耗时线性增长

首页拉取全部会员记录（无 `limit`），在 JavaScript 中逐条调用 `daysUntilNextBirthday()` 计算，再过滤出近 7 天生日和 90 天未消费（沉睡）会员。10000 条会员数据时，这部分计算将导致明显卡顿。

---

### 瓶颈 P-3：首页分店库存 N+1 查询

**文件：** `app/(protected)/page.tsx` 第 277–285 行  

**影响：** 门店数量越多，请求数线性增长

每个门店触发一次独立的 `count` 查询。5 个门店 = 5 次请求，20 个门店 = 20 次请求，均为串行或并行 HTTP POST。

---

### 瓶颈 P-4：库存、会员、订单列表无服务端分页

**文件：**

- `inventory/page.tsx` 第 126–167 行
- `members/page.tsx` 第 67–126 行
- `orders/page.tsx` 第 70–87 行

**影响：** 数据增长后响应体过大、浏览器内存飙升、渲染卡顿

三个核心列表页均全表拉取，搜索、过滤、排序逻辑在客户端内存中执行。当 SKU 超过 5000、会员超过 10000 时，JSON 响应体可达数十 MB。

---

### 瓶颈 P-5：分析页两次全表扫描

**文件：** `analytics/page.tsx` 第 110–167 行  

**影响：** 大数据量时查询超时，占满连接池

- 全量拉取 `inventory_items` 计算库存价值（无时间/分页条件）
- 全量拉取 `sales_order_items`，再按 400 条一批追加 `in(order_id)` 子查询

两次扫表叠加，历史数据积累后将严重拖慢分析页加载。

---

### 瓶颈 P-6：重型依赖打入客户端首屏 Bundle

**文件：**

- `components/inbound/AiInboundSection.tsx` 第 5、68 行`tesseract.js`）
- `lib/migrate-excel.ts:1lib/inbound-excel.ts:1lib/excel-export.ts:1xlsx`）
- `lib/china-region.ts:1element-china-area-data`）

**影响：** 首屏下载体积增加约 3–5MB，FCP/LCP 严重劣化

| 依赖 | 估算体积 | 实际使用场景 |

|------|----------|-------------|

| `tesseract.js` + chi_sim 模型 | ~20MB（含 WASM） | 仅 AI 入库页 |

| `xlsx` / `xlsx-js-style` | ~500KB–1MB | 仅导入/导出时 |

| `element-china-area-data` | ~300KB | 仅商户资料填写 |

即使用户永远不使用 OCR 入库或 Excel 功能，这些依赖仍会在每次首屏加载时被下载解析。

---

### 瓶颈 P-7：session-context 在同一会话多处重复请求

**文件：** `app/(protected)/layout.tsx:20–28MerchantProfileGate.tsx:35–37sales/page.tsx:236–240`  

**影响：** 每次页面加载触发 2–3 次冗余 RBAC 鉴权请求

三处组件独立发起 `/api/auth/session-context`，无任何共享缓存，同一 session 信息被重复查询数据库。

---

### 瓶颈 P-8：微信登录轮询频率过高

**文件：** `LoginScreen.tsx` 第 181 行  

**影响：** 登录窗口打开期间每秒 2 次请求持续打压服务器

```typescript

setInterval(pollWechat, 500)

```

扫码二维码有效期通常 2–5 分钟，期间产生 240–600 次不必要请求。

---

## 4. 配置与工程缺失

### 缺失 C-1：next.config.ts 完全空白

**文件：** `next.config.ts`

```typescript

const nextConfig: NextConfig = {

  /* config options here */

};

```

未配置：图片格式优化（avif/webp）、Gzip/Brotli 压缩、HTTP 安全响应头、Bundle 分析工具。

---

### 缺失 C-2：Middleware 路由保护使用精确匹配

**文件：** `middleware.ts` 第 3–15、57 行

```typescript

const MERCHANT_PROTECTED = ["/", "/store-select", "/stores", ...];

// ...

const isMerchantProtected = MERCHANT_PROTECTED.includes(pathname);

```

精确字符串匹配，新增子路由（如 `/inventory/batch-edit`）需手动维护数组，遗漏则不受保护。

---

### 缺失 C-3：全局状态缺失，无任何查询缓存

项目无 SWR、TanStack Query、Redis 或 Next.js `cache()`。Dashboard 统计、AI 配置、门店列表等每次访问均重新查询数据库，无法受益于缓存加速。

---

## 5. 解决方案

### 方案 S-1：统一 API 鉴权工具函数

```typescript

// lib/api/require-auth.ts

import { cookies } from "next/headers";

export function requireMerchantAuth(): string {

  const uid = cookies().get("voiceila_user_id")?.value ?? "";

  if (!/^[0-9a-f-]{36}$/i.test(uid)) {

    throw new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });

  }

  return uid;

}

```

所有 Route Handler 强制调用，代码审查阶段静态检查覆盖。

---

### 方案 S-2：管理员 Session 改为签名 Token

将 `voiceila_admin_session=1` 替换为随机 UUID token，存入数据库 `admin_sessions` 表（含过期时间），Middleware 或 API 校验时查表验证。

---

### 方案 S-3 & S-4：内存 State 迁移 Redis

```typescript

// lib/auth/sms-redis.ts

import { createClient } from "redis";

const redis = createClient({ url: process.env.REDIS_URL });

export async function storeSmsCode(phone: string, code: string) {

  await redis.setEx`sms:${phone}`, 300, code);           // 5 分钟 TTL

}

export async function verifySmsCode(phone: string, code: string) {

  const stored = await redis.get`sms:${phone}`);

  if (!stored || stored !== code.trim()) return false;

  await redis.del`sms:${phone}`);

  return true;

}

export async function canSendSms(phone: string) {

  const key = `sms:ratelimit:${phone}`;

  const ok = await redis.set(key, "1", { NX: true, EX: 50 });

  return ok ? { ok: true } : { ok: false, waitSec: await redis.ttl(key) };

}

```

微信 state 同理`wechat:state:{uuid}`，TTL 300 秒。

---

### 方案 S-5：连接池补全超时配置

```typescript

// lib/db/pool.ts

g.__voiceilaPgPool = new Pool({

  connectionString: url,

  max: 20,

  idleTimeoutMillis: 30_000,

  connectionTimeoutMillis: 5_000,

  allowExitOnIdle: true,

});

```

---

### 方案 P-1：新增 Dashboard 聚合 API

```typescript

// app/api/dashboard/summary/route.ts

export async function GET() {

  const pool = getPool();

  const [inventory, todayOrders, birthdays, dormant, storeStocks] =

    await Promise.all([

      pool.query`SELECT COUNT(*) FROM inventory_items WHERE store_id = $1`, [storeId]),

      pool.query(`SELECT COUNT(*), SUM(total_amount) FROM sales_orders

                  WHERE store_id = $1 AND created_at >= CURRENT_DATE`, [storeId]),

      pool.query(`SELECT id, name, phone, birthday FROM members

                  WHERE merchant_id = $1

                    AND TO_CHAR(birthday::date,'MM-DD')

                        BETWEEN TO_CHAR(CURRENT_DATE,'MM-DD')

                            AND TO_CHAR(CURRENT_DATE + 7,'MM-DD')`, [merchantId]),

      pool.query(`SELECT id, name, phone FROM members

                  WHERE merchant_id = $1

                    AND last_purchase_at < NOW() - INTERVAL '90 days'

                  LIMIT 50`, [merchantId]),

      pool.query(`SELECT store_id, COUNT(*) FROM inventory_items

                  WHERE merchant_id = $1 GROUP BY store_id`, [merchantId]),

    ]);

  return Response.json({ inventory, todayOrders, birthdays, dormant, storeStocks });

}

```

首页从 10+ 次独立请求变为 1 次聚合请求。

---

### 方案 P-2 & P-3：服务端分页

```typescript

// 以 inventory 为例，扩展 QueryBuilder 支持 offset

// 调用方：

const { data, count } = await db

  .from("inventory_items")

  .select("id, name, current_stock, safe_stock, unit")

  .eq("store_id", storeId)

  .ilike("name", `%${search}%`)      // 搜索条件下推 SQL

  .order("name")

  .limit(50)

  .offset(page * 50);

```

同时在 `lib/app-db/server-execute.ts` 中支持 `offset` 参数传递。

---

### 方案 P-4：分析页改为聚合 SQL

```sql

-- 替代全量拉取 sales_order_items 后客户端聚合

SELECT

  DATE_TRUNC('day', o.created_at)    AS day,

  SUM(i.quantity * i.unit_price)     AS revenue,

  SUM(i.quantity * i.cost_price)     AS cost,

  SUM(i.quantity)                    AS units_sold

FROM sales_orders o

JOIN sales_order_items i ON i.order_id = [o.id](http://o.id)

WHERE [o.store](http://o.store)_id = $1

  AND o.created_at BETWEEN $2 AND $3

  AND o.lifecycle_status != 'voided'

GROUP BY 1

ORDER BY 1;

```

```sql

-- 替代全量拉取 inventory_items

SELECT SUM(current_stock * cost_price) AS total_value

FROM inventory_items

WHERE store_id = $1;

```

---

### 方案 P-5：动态导入重型依赖

```typescript

// AiInboundSection.tsx：移除顶部静态 import

// 改为操作触发时按需加载

async function runClientOcr(imageData: string) {

  const { createWorker } = await import("tesseract.js");

  const worker = await createWorker("chi_sim+eng");

  const { data } = await worker.recognize(imageData);

  await worker.terminate();

  return data.text;

}

// analytics/page.tsx 和 migrate/page.tsx：导出时加载

async function handleExport(rows: Row[]) {

  const { utils, writeFile } = await import("xlsx");

  const wb = [utils.book](http://utils.book)_new();

  // ...

  writeFile(wb, "export.xlsx");

}

// lib/china-region.ts：改为异步加载

export async function getRegionData() {

  const { regionData } = await import("element-china-area-data");

  return regionData;

}

```

或更彻底地将 OCR 统一移到服务端，客户端只负责上传文件。

---

### 方案 P-6：session-context 缓存去重

```typescript

// 服务端：使用 React cache() 在单次请求内去重

import { cache } from "react";

export const getSessionContext = cache(async () => {

  // 仅在服务端组件中调用，同一请求内复用结果

  return pool.query`SELECT ... FROM merchants WHERE ...`);

});

// 客户端：使用 SWR 去重

import useSWR from "swr";

export function useSessionContext() {

  return useSWR("/api/auth/session-context", fetcher, {

    dedupingInterval: 60_000, // 60 秒内重复调用不发请求

    revalidateOnFocus: false,

  });

}

```

---

### 方案 P-7：降低微信轮询频率

```typescript

// LoginScreen.tsx：500ms → 2000ms

useEffect(() => {

  if (!polling) return;

  const timer = setInterval(pollWechat, 2_000); // 从 500 改为 2000

  return () => clearInterval(timer);

}, [polling]);

```

长期方案：改用 Server-Sent Events（SSE）推送扫码结果，彻底消除轮询。

---

### 方案 C-1：补全 next.config.ts

```typescript

// next.config.ts

import type { NextConfig } from "next";

const nextConfig: NextConfig = {

  compress: true,

  images: {

    formats: ["image/avif", "image/webp"],

    remotePatterns: [],

  },

  async headers() {

    return [

      {

        source: "/(.*)",

        headers: [

          { key: "X-Content-Type-Options", value: "nosniff" },

          { key: "X-Frame-Options", value: "DENY" },

          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },

        ],

      },

    ];

  },

};

export default nextConfig;

```

---

### 方案 C-2：Middleware 改为前缀匹配

```typescript

// middleware.ts

const MERCHANT_PROTECTED_PREFIXES = [

  "/store-select",

  "/stores",

  "/sales",

  "/inbound",

  "/inventory",

  "/members",

  "/orders",

  "/analytics",

  "/migrate",

  "/settings",

];

const isMerchantProtected =

  pathname === "/" ||

  MERCHANT_PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));

```

---

## 6. 执行优先级矩阵

```

影响力

  ▲

高 │ [S-3,S-4] 内存 State→Redis     [P-5] 动态导入重型依赖

  │ [P-1] Dashboard 聚合 API         [P-2,P-3] 服务端分页

  │

中 │ [S-5] 连接池调优                [P-4] 分析页聚合 SQL

  │ [P-6] session-context 缓存       [S-1] API 鉴权工具函数

  │

低 │ [C-1] next.config.ts            [P-7] 降低轮询频率

  │ [C-2] Middleware 前缀匹配        [S-2] 管理员 Token

  │

  └──────────────────────────────────────────────────────▶ 实施成本

                 低                中               高

```

### 推荐执行顺序

| 阶段 | 时间 | 任务 | 原因 |

|------|------|------|------|

| **第 1 周** | 立即 | S-3、S-4：内存 State → Redis | 生产多实例部署直接崩溃，阻断性风险 |

| **第 1 周** | 立即 | S-5：连接池超时配置 | 一行配置，防止高并发接口挂起 |

| **第 1 周** | 立即 | P-2、P-3：列表分页 | 防止数据量增长后出现 OOM 和超时 |

| **第 2 周** | 近期 | P-5：动态导入 `tesseract.jsxlsx` | 改动小，首屏体积减少最明显 |

| **第 2 周** | 近期 | P-1：Dashboard 聚合 API | 用户体验提升最直观 |

| **第 3 周** | 近期 | P-4：分析页聚合 SQL | 消除全表扫描，防止超时 |

| **第 3 周** | 近期 | P-6：session-context 缓存 | 减少冗余请求 |

| **第 4 周** | 迭代 | C-1：next.config.ts | 低风险，随时可做 |

| **第 4 周** | 迭代 | C-2：Middleware 前缀匹配 | 防止路由保护遗漏 |

| **规划期** | 评估 | S-1、S-2：鉴权强化 | 需配合 Redis，统一规划 |

---

*本报告基于源码静态分析，建议结合生产环境监控数据（慢查询日志、APM 链路追踪）进一步验证优先级。*