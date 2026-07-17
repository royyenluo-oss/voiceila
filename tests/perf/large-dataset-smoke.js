import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 10,
  duration: "20s",
  thresholds: {
    http_req_failed: ["rate<0.05"],
  },
};

const base = __ENV.BASE_URL || "http://127.0.0.1:3000";

export default function () {
  const res = http.get(`${base}/api/health`);
  check(res, { "status ok": (r) => r.status === 200 });
  sleep(0.5);
}
