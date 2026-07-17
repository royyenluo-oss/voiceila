/**
 * 阶梯加压：探测 /api/health 吞吐与延迟拐点（含 DB ping）
 * 用法: k6 run tests/perf/stress-health.js -e BASE_URL=http://127.0.0.1:3000
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

const errorRate = new Rate("errors");
const dbLatency = new Trend("db_latency_ms");
const timeouts = new Counter("timeouts");

export const options = {
  scenarios: {
    ramp_stress: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "20s", target: 20 },
        { duration: "20s", target: 50 },
        { duration: "20s", target: 100 },
        { duration: "20s", target: 150 },
        { duration: "20s", target: 200 },
        { duration: "20s", target: 300 },
        { duration: "20s", target: 400 },
        { duration: "15s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.99", abortOnFail: false }],
  },
};

const base = __ENV.BASE_URL || "http://127.0.0.1:3000";

export default function () {
  const res = http.get(`${base}/api/health`, { timeout: "10s" });
  const ok = check(res, {
    "status 200": (r) => r.status === 200,
    "body ok": (r) => {
      try {
        return r.json("ok") === true;
      } catch {
        return false;
      }
    },
  });
  errorRate.add(!ok);
  if (res.status === 0) timeouts.add(1);
  try {
    const ms = res.json("dbLatencyMs");
    if (typeof ms === "number") dbLatency.add(ms);
  } catch {
    /* ignore */
  }
  sleep(0.05);
}
