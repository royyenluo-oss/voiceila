/**
 * 共享截止时间：跨多个 provider 故障转移使用一个总时间预算，
 * 而非每个 provider 重新获得完整超时。
 */
export class Deadline {
  private controller: AbortController;
  private readonly start: number;
  private readonly totalMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cleared = false;

  private constructor(totalMs: number) {
    this.start = Date.now();
    this.totalMs = totalMs;
    this.controller = new AbortController();
  }

  static after(ms: number): Deadline {
    const d = new Deadline(ms);
    d.timer = setTimeout(() => {
      if (!d.cleared) d.controller.abort(new Error("DEADLINE_EXPIRED"));
    }, ms);
    // Don't keep the Node.js process alive just for this timer
    if (d.timer && typeof d.timer.unref === "function") d.timer.unref();
    return d;
  }

  remainingMs(): number {
    if (this.cleared || this.controller.signal.aborted) return 0;
    const elapsed = Date.now() - this.start;
    return Math.max(0, this.totalMs - elapsed);
  }

  /** 当前 provider 可用的最大时间（不超过 remainingMs 和 cap） */
  attemptMs(capMs: number): number {
    return Math.min(capMs, this.remainingMs());
  }

  signal(): AbortSignal {
    return this.controller.signal;
  }

  throwIfExpired(): void {
    if (this.controller.signal.aborted) {
      throw new Error("DEADLINE_EXPIRED");
    }
  }

  isExpired(): boolean {
    return this.controller.signal.aborted;
  }

  clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.cleared = true;
  }
}
