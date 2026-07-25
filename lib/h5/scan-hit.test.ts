import { describe, expect, it } from "vitest";
import { noteScanHit, initialScanHitState } from "./scan-hit";

describe("noteScanHit", () => {
  it("accepts after consecutive same codes", () => {
    let state = initialScanHitState();
    let r = noteScanHit(state, "4013V085010230", 2);
    expect(r.accepted).toBe(false);
    state = r.state;
    r = noteScanHit(state, "4013V085010230", 2);
    expect(r.accepted).toBe(true);
    expect(r.state.last).toBe("4013V085010230");
  });

  it("resets when code changes", () => {
    let state = initialScanHitState();
    state = noteScanHit(state, "AAA", 2).state;
    const r = noteScanHit(state, "BBB", 2);
    expect(r.accepted).toBe(false);
    expect(r.state.count).toBe(1);
    expect(r.state.last).toBe("BBB");
  });

  it("ignores blank codes", () => {
    const r = noteScanHit(initialScanHitState(), "  ", 2);
    expect(r.accepted).toBe(false);
    expect(r.state.count).toBe(0);
  });
});
