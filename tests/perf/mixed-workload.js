/**
 * k6 混合业务工作负载测试（Phase 5 Task P5.6）
 * 按用户行为比例混合读写，模拟真实业务场景。
 * 运行：k6 run tests/perf/mixed-workload.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3000";

export const options = {
  stages: [
    { duration: "30s", target: 50 },  // 预热
    { duration: "2m", target: 200 },   // 正常负载
    { duration: "30s", target: 500 },  // 峰值
    { duration: "1m", target: 200 },   // 回落
    { duration: "30s", target: 0 },    // 停止
  ],
  thresholds: {
    http_req_duration: ["p(95)<500", "p(99)<2000"],
    http_req_failed: ["rate<0.01"],
  },
};

// 混合工作负载比例（模拟真实用户行为）
const WORKLOAD = [
  { path: "/api/health", weight: 10, method: "GET" },          // 健康检查
  { path: "/api/orders/list?storeId=test&limit=20", weight: 25, method: "GET" }, // 订单列表
  { path: "/api/inventory/search?storeId=test&q=shirt", weight: 20, method: "GET" }, // 库存搜索
  { path: "/api/analytics/summary?storeId=test", weight: 10, method: "GET" },   // 分析
  { path: "/api/members/list?storeId=test&limit=20", weight: 15, method: "GET" }, // 会员列表
  { path: "/api/product-images?storeId=test&productCode=TEST001", weight: 10, method: "GET" }, // 商品图
  { path: "/api/health/ready", weight: 10, method: "GET" },     // 就绪检查
];

function pickWorkload() {
  const totalWeight = WORKLOAD.reduce((s, w) => s + w.weight, 0);
  let r = Math.random() * totalWeight;
  for (const w of WORKLOAD) {
    r -= w.weight;
    if (r <= 0) return w;
  }
  return WORKLOAD[0];
}

export default function () {
  const w = pickWorkload();
  const res = http.request(w.method, `${BASE}${w.path}`, null, {
    headers: { "Content-Type": "application/json" },
    timeout: "10s",
  });

  check(res, {
    "status is not 5xx": (r) => r.status < 500,
    "status is not 429": (r) => r.status !== 429,
  });

  sleep(Math.random() * 2 + 0.5); // 0.5-2.5s 思考时间
}
