import { describe, expect, it, vi, beforeEach } from "vitest";
import { structuredLog, logInfo, logError } from "@/lib/platform/logger";

describe("structured logger (P5.1)", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("redacts sensitive keys", () => {
    const entry = structuredLog("info", "test", {
      apiKey: "sk-secret123",
      phone: "13800000000",
      normalField: "visible",
    });
    expect(entry.apiKey).toBe("[REDACTED]");
    expect(entry.phone).toBe("[REDACTED]");
    expect(entry.normalField).toBe("visible");
  });

  it("redacts API keys in string values", () => {
    const entry = structuredLog("info", "test", {
      url: "https://api.example.com?key=sk-abc123def456",
    });
    expect(JSON.stringify(entry)).not.toContain("sk-abc123def456");
  });

  it("includes timestamp and level", () => {
    const entry = logInfo("hello");
    expect(entry.timestamp).toBeTruthy();
    expect(entry.level).toBe("info");
    expect(entry.message).toBe("hello");
  });

  it("logError writes to stderr", () => {
    logError("something failed", { code: "500" });
    expect(console.error).toHaveBeenCalled();
  });
});
