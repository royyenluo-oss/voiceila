# Voiceila 测试方案与执行计划

> 系统：Voicella 进销存（Next.js 16 + PostgreSQL + PM2）  
> 功能地图：`map/system-function-map.xml`（当前 V2.9）  
> 更新日期：2026-06-13  
> 关联文档：`DEPLOY-PRODUCTION.md`、`scripts/RELEASE.md`、`PERFORMANCE-AUDIT.md`、`docs/运维指导手册.md`

---

## 1. 测试目标与原则

### 1.1 目标

| 维度 | 目标 |
|------|------|
| **功能** | 全功能由人工收官；自动化/半自动只覆盖 **精简核心流程**（黄金路径 + 高风险 API） |
| **性能** | 建立可重复基线，发版前自动对比，P95 不超上次 2 倍 |
| **稳定性** | 7×24 探针 + 进程自愈，无需人工每日盯站 |
| **安全** | 依赖漏洞、密钥泄露、租户隔离、会话伪造 — CI 自动拦截 |
| **兼容性** | Playwright 覆盖 PC + H5 视口；微信/真机保留轻量 checklist |

### 1.2 原则

1. **分层门禁**：L0 日常自动 → L1 发版自动 → L2 轻人工 → L3 全功能人工
2. **工具一次配置**：CLI + CI + cron，避免每次下载 GUI 手工压测
3. **以功能地图为索引**：每版对照 `changeLogs` 增量补测，不全量重复
4. **测试环境隔离**：独立库 `voiceila_test`（或预发），禁止压测打生产

---

## 2. 测试分层架构

```
┌─────────────────────────────────────────────────────────────┐
│ L3 全功能人工验收（发版前 1–2 天，按业务 checklist）         │
├─────────────────────────────────────────────────────────────┤
│ L2 轻人工（微信 H5 / 真机 / 扫码枪，约 15–30 分钟）          │
├─────────────────────────────────────────────────────────────┤
│ L1 发版门禁（CI manual 或 npm run test:gate）                │
│   k6 性能 · Lighthouse · ZAP baseline · Playwright 黄金路径  │
├─────────────────────────────────────────────────────────────┤
│ L0 持续自动（cron / 每次 PR）                                │
│   health-check · smoke · npm audit · gitleaks · API 单元   │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. 精简核心功能流程（自动化 + 人工共用）

从全功能地图中抽取 **8 条黄金路径** 与 **6 组高风险 API**。全功能人工验收时以此为骨架，其余模块按 changeLogs 增量测。

### 3.1 黄金路径（E2E / 人工 P0）

| ID | 流程 | 关键步骤 | 通过标准 | 自动化 |
|----|------|----------|----------|--------|
| **F-01** | 访客 → 登录 | `/` 官网 → `/login` 短信 6 位 → 协议勾选 | 进入 `/store-select` 或已选店进 `/dashboard` | Playwright + 人工 |
| **F-02** | 选店与切换 | 选门店 → 顶栏 `StoreSwitcher` 换店 | 各页数据随门店变化，无跨店数据 | 人工 |
| **F-03** | 销售开单 | 搜款号/扫码 → 加购 → checkout | 库存扣减、订单生成、小票可复制 | Playwright + 人工 |
| **F-04** | 退货 | 历史开单 → 选单 → refund | 库存回补、FIFO 正确 | API 测试 + 人工 |
| **F-05** | 商品入库 | 上传吊牌/Excel → 识别 → 入库 | `inventory_items` 有记录，识别日志可查 | smoke OCR + 人工 |
| **F-06** | 库存盘点 H5 | 创建盘点 → 扫码累加 → 完成 | 无 `store_id` 报错，差异调整正确 | 人工（H5） |
| **F-07** | 会员 | 新增会员 → 积分/储值一次 | 流水与余额一致 | 人工 |
| **F-08** | 超管后台 | `/admin/login` → 商户列表 | 与普通商户 Cookie 隔离，15min 空闲退出 | API + 人工 |

### 3.2 高风险 API（集成测试 P0，不依赖 UI）

| ID | 端点 | 场景 | 预期 |
|----|------|------|------|
| **A-01** | `POST /api/sales/checkout` | 库存不足 | 4xx，无负库存 |
| **A-02** | `POST /api/sales/checkout` | 并发两笔同 SKU | 仅成功扣减可用量 |
| **A-03** | `POST /api/sales/refund` | 超额退款 | 拒绝或按规则部分退 |
| **A-04** | `POST /api/db/execute` | 访问 `ai_provider` 表 | 拒绝 |
| **A-05** | `POST /api/db/execute` | 伪造其他 `store_id` | 租户隔离拒绝 |
| **A-06** | `GET /api/orders/list` | 无 Cookie | 401/403 |
| **A-07** | `POST /api/auth/send-code` | 连续请求 | 429 + `retryAfterSec` |
| **A-08** | `GET /api/product-images/raw/...` | 其他门店 ID | 403 |
| **A-09** | 伪造 `voiceila_admin_session` | 访问 `/admin/*` | Middleware 拒绝 |
| **A-10** | `GET /api/health` | 正常 | `{"ok":true}` + DB up |

### 3.3 非核心功能（人工 L3，按迭代增量）

以下 **不在每次发版全测**，仅当 `changeLogs` 涉及时加入本轮 checklist：

- 一键搬家、AI 经营总结、Voiceila AI 助手/TTS、优惠券复杂组合、RBAC 自定义角色、支付微信 micropay、会员公开注册链接、系统设置全 Tab

---

## 4. 非功能测试方案

### 4.1 性能

| 项 | 工具 | 场景 | 基线目标（单机 4C8G 参考） | 频率 |
|----|------|------|---------------------------|------|
| 健康接口 | k6 / autocannon | `GET /api/health` | P95 < 100ms | 每次发版 |
| 读多接口 | k6 | `GET /api/orders/list`、`/api/analytics/summary` | P95 < 500ms | 每次发版 |
| 写核心 | k6 | `POST /api/sales/checkout`（预置会话+库存） | P95 < 800ms，错误率 < 1% | 大版本前 |
| 页面 | Lighthouse CI | `/`、`/login`、`/dashboard` | Performance ≥ 70，LCP < 2.5s(PC) | 每次发版 |
| OCR 链路 | `scripts/benchmark-ocr-llm.mjs` | `123456.jpg` | 记录耗时，回归 ±20% | OCR/LLM 变更时 |
| 慢 SQL | `pg_stat_statements` | TOP 10 | 无新增 > 1s 查询 | 月度 |

### 4.2 稳定性

| 项 | 手段 | 频率 |
|----|------|------|
| 进程存活 | PM2 `autorestart` + `max_memory_restart 1800M` | 持续 |
| 健康探针 | `scripts/health-check.sh` cron 每 5 分钟 | 持续 |
| 公网可达 | 探针 `https://www.zhihongxuan.com/login` | 持续 |
| Soak | k6 5 VU × 8h 低并发 health | 大版本前 |
| 故障恢复 | `pm2 stop voiceila` → 30s 内恢复 | 季度 1 次 |
| 会话 | 商户 24h 滑动、超管 15min 无操作 | 人工季度 1 次 |

### 4.3 安全

| 项 | 工具 | 频率 |
|----|------|------|
| 依赖漏洞 | `npm audit --audit-level=high` | 每次 PR |
| 密钥泄露 | `gitleaks detect` | 每次 PR |
| 被动扫描 | OWASP ZAP baseline（Docker） | 每次发版 |
| 租户/会话 | Vitest API 用例 A-04～A-09 | 每次 PR |
| 响应头 | HSTS、Cookie Secure（生产 HTTPS） | 发版抽检 |
| 深度渗透 | Burp / 第三方 | 年度可选 |

### 4.4 兼容性

| 维度 | 自动化 | 人工 L2 |
|------|--------|---------|
| PC Chrome | Playwright `desktop` 1280×720 | — |
| H5 移动 | Playwright `mobile-h5` 390×844 | 底栏/顶栏/结算条 |
| Safari | Playwright `webkit`（近似） | iOS 真机抽测 |
| 微信内置浏览器 | — | 登录隐藏扫码、绑手机、导出提示 |
| 弱网 | Playwright network 节流 | 开单/checkout 超时表现 |
| 扫码枪 | — | 开单/盘点各 1 次 |

---

## 5. 工具与自动化边界

| 工具 | 安装方式 | 用途 | MCP 能否替代 |
|------|----------|------|--------------|
| 现有 `smoke-test.mjs` | 已有 | OCR + /login 冒烟 | 部分（browser MCP） |
| 现有 `health-check.sh` | 已有 | PM2/端口/health | 否 |
| Vitest | `npm i -D vitest` | API/单元 | 否 |
| Playwright | `npm i -D @playwright/test` | E2E | 开发期 browser MCP 可点验 |
| k6 | CI 镜像或 apt | 性能/压力/soak | 否 |
| Lighthouse CI | `npx` | 页面性能 | 否 |
| ZAP | `docker run owasp/zap2docker-stable` | 安全 baseline | 否 |
| gitleaks | `npx gitleaks` | 密钥扫描 | 否 |
| cron + PM2 | 系统级 | 稳定性 | 否 |

---

## 6. 环境与数据

### 6.1 环境矩阵

| 环境 | 用途 | URL 示例 |
|------|------|----------|
| **local** | 开发、单元/API 测试 | `http://127.0.0.1:3000` |
| **test** | CI、压测、E2E | 独立库 + 可选独立主机 |
| **staging** | 发版前人工 + ZAP | 与生产配置一致，非生产数据 |
| **production** | smoke、探针 only | `https://www.zhihongxuan.com` |

### 6.2 测试数据（需新建 `scripts/seed-test-data.mjs`）

- 测试商户 + 2 门店（A/B，用于跨店隔离）
- 每店 SKU ≥ 3（含 1 个低库存用于 checkout 失败用例）
- 测试会员 1 人、店员角色 1 人
- 超管测试账号（非生产超管手机号）
- 吊牌图：根目录 `123456.jpg`

### 6.3 环境变量（测试库 `.env.test`）

```bash
DATABASE_URL=postgresql://...@127.0.0.1:5432/voiceila_test
VOICEILA_ALLOW_DEV_LOGIN=1          # 仅 test 环境，简化登录自动化
VOICEILA_SESSION_SECRET=test-secret # 固定，便于 Cookie 测试
```

生产压测 **禁止** 开启 `VOICEILA_ALLOW_DEV_LOGIN`。

---

## 7. 执行计划（分阶段）

### 阶段 0：基线（3 个工作日）

| 任务 | 产出 | 负责人 |
|------|------|--------|
| 创建 `voiceila_test` 库 + `seed-test-data.mjs` | 可重复测试数据 | 开发 |
| 确认现有脚本可用 | smoke、health-check、verify:admin-session 通过 | 运维 |
| 记录性能基线 | OCR benchmark 结果存档 | 开发 |
| 生产 cron | `health-check.sh` 每 5 分钟 | 运维 |

**验收：** `bash scripts/health-check.sh` exit 0；`npm run release:smoke` 通过。

### 阶段 1：安全与 API 门禁（1 周）

| 任务 | 产出 |
|------|------|
| 引入 Vitest | `tests/api/` 覆盖 A-01～A-10 |
| PR 流水线 | `npm audit` + `gitleaks` |
| 租户隔离用例 | `tenant-scope` 关键表拒绝 |

**验收：** `npm run test:api` 全绿；PR 无 high 漏洞。

### 阶段 2：E2E 黄金路径（1 周）

| 任务 | 产出 |
|------|------|
| 引入 Playwright | `tests/e2e/f01-login.spec.ts` 等 F-01～F-03 |
| 多项目配置 | `desktop` + `mobile-h5` |
| CI 截图/报告 | `playwright-report/` |

**验收：** F-01、F-03 自动化通过；F-06 保留人工。

### 阶段 3：性能与发版门禁（1 周）

| 任务 | 产出 |
|------|------|
| k6 脚本 | `tests/perf/health.js`、`checkout.js` |
| Lighthouse CI | 3 个 URL 基线 |
| ZAP Docker 任务 | 发版 manual job |
| 聚合命令 | `npm run test:gate` |

**验收：** k6 P95 达 §4.1 目标；Lighthouse Performance ≥ 70。

### 阶段 4：稳定性与兼容收尾（1 周）

| 任务 | 产出 |
|------|------|
| k6 soak 8h | 报告无错误率飙升 |
| 故障演练 | PM2 重启恢复记录 |
| 微信 H5 checklist | 文档 §8.2 勾选表 |
| 运维手册补充 | 链接本 TEST-PLAN |

**验收：** soak 错误率 < 1%；cron 一周无漏报。

### 持续：每迭代（与功能地图同步）

1. 读 `changeLogs` 最后一条 → 更新 §3.3 增量 checklist  
2. 涉及 API/路由 → 补 Vitest/Playwright  
3. 发版日跑 `test:gate` + 人工 L3  
4. 版本 +1 时无需改地图（纯测试文档）

---

## 8. 具体执行方案

### 8.1 日常（自动，零人工）

```bash
# 生产服务器 crontab
*/5 * * * * /home/ubuntu/voiceila/scripts/health-check.sh >> /var/log/voiceila-health.log 2>&1
```

PR / 本地开发：

```bash
cd /home/ubuntu/voiceila
npm run lint
npm audit --audit-level=high
npx gitleaks detect --source . --no-git -v
# 阶段 1 完成后：
npm run test:api
```

### 8.2 发版前（L1 自动 + L2 人工）

**自动门禁（约 15–30 分钟，CI 或本机）：**

```bash
cd /home/ubuntu/voiceila

# 1. 构建
npm ci && npm run build

# 2. 单元与 API
npm run test:api

# 3. E2E（需 test 环境已启动）
npx playwright test --project=desktop --project=mobile-h5

# 4. 性能
k6 run tests/perf/health.js -e BASE_URL=http://127.0.0.1:3000
npx @lhci/cli autorun --config=lighthouserc.json

# 5. 安全扫描（对 staging URL）
docker run --rm -t owasp/zap2docker-stable \
  zap-baseline.py -t https://staging.example.com/login -I

# 6. 冒烟（部署后）
SMOKE_WEB_URL=https://www.zhihongxuan.com npm run release:smoke
bash scripts/health-check.sh
```

**人工 L2（15–30 分钟，微信/真机）：**

| # | 检查项 | 通过 |
|---|--------|------|
| 1 | 微信打开 `/login`，无扫码入口，短信可登 | ☐ |
| 2 | H5 `/dashboard` 底栏 + 顶栏不挡内容 | ☐ |
| 3 | H5 开单移动结算条可点 checkout | ☐ |
| 4 | H5 盘点相机扫码有提示 | ☐ |
| 5 | Excel 导出在微信内有提示文案 | ☐ |
| 6 | iOS Safari 登录 + 开单一笔 | ☐ |

**人工 L3 全功能（1–2 天，按业务 checklist + §3.1 八条路径）：**

使用 Excel/表格跟踪：模块、用例、结果、缺陷 ID。

### 8.3 建议 package.json scripts（阶段 1–3 落地时添加）

```json
{
  "scripts": {
    "test:api": "vitest run --config vitest.api.config.ts",
    "test:e2e": "playwright test",
    "test:perf:health": "k6 run tests/perf/health.js",
    "test:gate": "npm run lint && npm run test:api && npm run test:e2e && npm run test:perf:health"
  }
}
```

### 8.4 k6 健康检查示例（`tests/perf/health.js`）

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 20,
  duration: "3m",
  thresholds: {
    http_req_duration: ["p(95)<200"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3000";

export default function () {
  const r = http.get(`${BASE}/api/health`);
  check(r, {
    "status 200": (x) => x.status === 200,
    "ok true": (x) => x.json("ok") === true,
  });
  sleep(0.5);
}
```

### 8.5 缺陷分级与发版准则

| 级别 | 定义 | 发版 |
|------|------|------|
| **P0** | 无法登录、checkout 丢单/负库存、跨租户数据泄露 | **禁止** |
| **P1** | 退货/盘点错误、超管会话失效、性能 P95 超 2 倍基线 | 修复后发 |
| **P2** | UI 错位、非核心模块、兼容性边角 | 可带缺陷发，记 backlog |
| **P3** | 文案、样式 | 可延后 |

---

## 9. 角色与 RACI

| 活动 | 开发 | 测试/产品 | 运维 |
|------|------|-----------|------|
| Vitest/Playwright 用例 | R | C | I |
| k6/Lighthouse/ZAP 脚本 | R | I | C |
| cron / PM2 / 探针 | C | I | R |
| L2 微信/真机 checklist | C | R | I |
| L3 全功能人工 | C | R | I |
| 发版 gate 签字 | A | R | C |

R=执行 A=批准 C=协商 I=知悉

---

## 10. 里程碑时间表（示例）

| 周 | 里程碑 | 交付 |
|----|--------|------|
| W1 | 阶段 0 + 1 | test 库、health cron、Vitest A-01～A-10 |
| W2 | 阶段 2 | Playwright F-01～F-03 |
| W3 | 阶段 3 | k6、Lighthouse、test:gate |
| W4 | 阶段 4 | soak 报告、微信 checklist、首次完整发版 gate |
| 持续 | 每迭代 | changeLogs 驱动增量用例 |

---

## 11. 附录：与现有资产对照

| 已有 | 本方案中的位置 |
|------|----------------|
| `npm run release:smoke` | L1 发版后 smoke |
| `scripts/health-check.sh` | L0 cron + L1 发版 |
| `npm run verify:admin-session` | L1 安全相关 |
| `scripts/benchmark-ocr-llm.mjs` | §4.1 OCR 性能基线 |
| `map/system-function-map.xml` | §3 用例索引 + changeLogs 增量 |
| `PERFORMANCE-AUDIT.md` | 性能优化 backlog，与 §4.1 基线互补 |

---

## 12. 快速开始（当前即可执行，无需新框架）

```bash
cd /home/ubuntu/voiceila

# 稳定性
bash scripts/health-check.sh

# 冒烟（服务已启动时）
npm run release:smoke

# 安全
npm audit --production
npx gitleaks detect --source .

# 超管会话
npm run verify:admin-session

# 性能基线（OCR）
node scripts/benchmark-ocr-llm.mjs

# 构建验证
npm run build
```

完成阶段 1–3 后，将上述命令收敛为 **`npm run test:gate`** 一键执行。
