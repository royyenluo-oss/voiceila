/**
 * 极限 RPS：固定高并发持续打 health（无阶梯，看瞬时上限）
 * 用法: k6 run tests/perf/stress-spike.js -e BASE_URL=http://127.0.0.1:3000
 */
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    spike: {
      executor: "constant-vus",
      vus: 500,
      duration: "30s",
    },
  },
};

const base = __ENV.BASE_URL || "http://127.0.0.1:3000";

export default function () {
  const res = http.get(`${base}/api/health`, { timeout: "15s" });
  check(res, { ok: (r) => r.status === 200 });
}
