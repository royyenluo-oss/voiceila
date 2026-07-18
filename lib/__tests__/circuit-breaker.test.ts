import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { CircuitBreaker, DEFAULT_CIRCUIT_CONFIG } from "@/lib/platform/circuit-breaker";

describe("CircuitBreaker (P4.5)", () => {
  it("starts closed and allows execution", () => {
    const cb = new CircuitBreaker("test");
    expect(cb.getState()).toBe("closed");
    expect(cb.canExecute()).toBe(true);
  });

  it("opens after threshold failures", () => {
    const cb = new CircuitBreaker("test", { ...DEFAULT_CIRCUIT_CONFIG, failureThreshold: 3 });
    cb.recordFailure();
    cb.recordFailure();
    expect(cb.getState()).toBe("closed");
    cb.recordFailure();
    expect(cb.getState()).toBe("open");
    expect(cb.canExecute()).toBe(false);
  });

  it("resets to closed on success in half-open", () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker("test", { ...DEFAULT_CIRCUIT_CONFIG, failureThreshold: 2, resetTimeoutMs: 1000 });
    cb.recordFailure();
    cb.recordFailure();
    expect(cb.getState()).toBe("open");
    vi.advanceTimersByTime(1001);
    expect(cb.canExecute()).toBe(true); // transitions to half-open
    cb.recordSuccess();
    expect(cb.getState()).toBe("closed");
    vi.useRealTimers();
  });

  it("reopens on failure in half-open", () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker("test", { ...DEFAULT_CIRCUIT_CONFIG, failureThreshold: 2, resetTimeoutMs: 1000 });
    cb.recordFailure();
    cb.recordFailure();
    vi.advanceTimersByTime(1001);
    cb.canExecute(); // half-open
    cb.recordFailure();
    expect(cb.getState()).toBe("open");
    vi.useRealTimers();
  });

  it("limits half-open calls", () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker("test", { ...DEFAULT_CIRCUIT_CONFIG, failureThreshold: 1, resetTimeoutMs: 1000, halfOpenMaxCalls: 2 });
    cb.recordFailure();
    expect(cb.getState()).toBe("open");
    vi.advanceTimersByTime(1001);
    expect(cb.canExecute()).toBe(true);
    expect(cb.canExecute()).toBe(true);
    expect(cb.canExecute()).toBe(false); // max 2 half-open calls
    vi.useRealTimers();
  });
});
