import { describe, expect, it, beforeEach } from "vitest";
import { incrementCounter, setGauge, observeHistogram, getMetricsSnapshot, resetMetrics } from "@/lib/platform/telemetry";

describe("telemetry metrics (P5.2)", () => {
  beforeEach(() => resetMetrics());

  it("increments counter", () => {
    incrementCounter("http_requests_total", 1, { method: "GET" });
    incrementCounter("http_requests_total", 1, { method: "GET" });
    const snapshot = getMetricsSnapshot();
    const req = snapshot.find((s) => s.name === "http_requests_total");
    expect(req?.value).toBe(2);
  });

  it("sets gauge value", () => {
    setGauge("db_pool_active", 5);
    setGauge("db_pool_active", 7);
    const snapshot = getMetricsSnapshot();
    const gauge = snapshot.find((s) => s.name === "db_pool_active");
    expect(gauge?.value).toBe(7);
  });

  it("records histogram observations", () => {
    observeHistogram("http_request_duration_ms", 50);
    observeHistogram("http_request_duration_ms", 150);
    const snapshot = getMetricsSnapshot();
    const hist = snapshot.find((s) => s.name === "http_request_duration_ms");
    expect(hist?.type).toBe("histogram");
  });

  it("separates metrics by labels", () => {
    incrementCounter("requests", 1, { route: "/api/orders" });
    incrementCounter("requests", 1, { route: "/api/members" });
    const snapshot = getMetricsSnapshot();
    expect(snapshot.length).toBe(2);
  });
});
